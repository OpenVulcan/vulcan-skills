import { createHash } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { checkCompatibility, requireProtocol, validateManifest, validateTools } from './native-manifest.js'
import { nativeResources } from './native-resources.js'
import Ajv from 'ajv/dist/2020.js'
import semver from 'semver'
import { extractTar, registryArchive } from './archive.js'
import { isPackageIdentity, loadPackage } from './manifest.js'
import { NPM_SPEC, SkillStore, toolMode } from './store.js'
import { download, installReporter, registries, MAX_PACKAGE_BYTES, packageFile, parseJson, treeDigest } from './support.js'
import entries from './official.json' with { type: 'json' }
import { packageName, officialNames, legacyProtocol, target } from './platform.mjs'
import { guideModes, packageGuideMode } from './skill-guides.js'

const hash = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64')
const catalog = new Map(entries.map(entry => [entry.id, entry]))
const bundled = path.join(import.meta.dirname, 'official')
const check = (condition, reason) => { if (!condition) throw new Error(reason) }

/** @typedef {AbortSignal | {signal?: AbortSignal, onProgress?: (event: object) => void}} OfficialInstallOptions */

// Official names, privileges and platform bindings come from the host, never from user metadata.
// 官方身份、权限和平台绑定只由宿主清单决定，不能由用户导入的元数据声明。
function offer(entry, value) {
  check(officialNames(entry).includes(value.name) && isPackageIdentity(entry.id, value.version)
    && /^sha512-[a-zA-Z0-9+/]{86}==$/.test(value.integrity), 'Invalid official skill release.')
  checkCompatibility(value.vulcanSkills, entry)
  return { name: value.name, version: value.version, integrity: value.integrity, vulcanSkills: value.vulcanSkills }
}

async function loadOfficial(root, entry, version, { legacy = false, release } = {}) {
  if (entry.host) {
    const metadata = parseJson(await readFile(await packageFile(root, 'package.json'), 'utf8'), 'host package')
    const { manifest, guide, tools } = await loadPackage(root)
    const protocol = checkCompatibility(metadata.vulcanSkills, entry)
    check(metadata.name === entry.package && metadata.version === version && manifest.version === version &&
      manifest.id === entry.id && manifest.name === entry.name && manifest.protocol === protocol &&
      (!release || release.vulcanSkills.protocol === protocol), 'Host skill metadata mismatch.')
    check(guide && tools.size && Object.values(manifest.runtimes).every(runtime =>
      runtime.dependencies === 'host' && runtime.host === entry.host), 'Expected host-only skill tools.')
    return { root, manifest, guide, tools }
  }
  const manifest = parseJson(await readFile(await packageFile(root, 'vulcan-skill.json'), 'utf8'), 'native manifest')
  // Only an already installed platform-specific generation can use the old layout.
  // 旧布局只用于读取已安装的分平台代次，不接受新安装。
  let declaration
  if (legacy) {
    check(manifest.protocol === legacyProtocol && manifest.driver === entry.driver && manifest.target === target
      && manifest.id === entry.id && manifest.version === version && manifest.name === entry.name
      && typeof manifest.description === 'string' && manifest.description.trim(),
    'Invalid legacy native skill.')
    check(manifest.guide === undefined || manifest.guide === 'SKILL.md', 'Unsupported guide location.')
    const { guide } = manifest
    declaration = { selected: requireProtocol(1), guide, tools: validateTools(manifest, { prefix: entry.prefix, guide }) }
  } else {
    declaration = validateManifest(manifest, entry, version)
  }
  const guide = declaration.guide && await readFile(await packageFile(root, declaration.guide), 'utf8')
  check(guide === undefined || guide.trim(), 'Missing native skill guide.')
  const tools = new Map()
  const schemas = new Ajv({ strict: true })
  for (const { id, description, invocation, parameters } of declaration.tools) {
    const name = entry.prefix + id
    const validate = schemas.compile(parameters)
    tools.set(id, { name, tool: { id, description, invocation, runtime: 'native' }, input: { value: parameters, validate } })
  }
  let resources
  if (legacy) {
    await packageFile(root, 'native.json')
    resources = { worker: await packageFile(root, 'worker.mjs'),
      executable: await packageFile(root, process.platform === 'win32' ? 'rg.exe' : 'rg') }
  } else {
    resources = await nativeResources(root, entry, manifest, release)
  }
  return { manifest, guide, root, tools, ...resources, selected: declaration.selected, driver: entry.driver }
}

export class ManagedSkills extends SkillStore {
  constructor(bundles = [], home, directory = bundled, source = 'npm') {
    super(home)
    check(typeof source === 'string' && Object.hasOwn(registries, source), 'Unknown skill registry.')
    this.source = source
    this.registry = new URL(registries[source])
    this.bundles = bundles
    this.directory = directory
    this.offers = new Map()
    this.validated = new Map()
  }

  // Keep release pins isolated when multiple clients select different registries.
  // 多端选择不同源时，隔离各自检查到的版本和摘要。
  forRegistry(source) {
    return new ManagedSkills(this.bundles, this.home, this.directory, source)
  }

  async available(entry) {
    const remote = this.offers.get(entry.id)
    if (remote) return remote
    let value
    try {
      value = parseJson(await readFile(path.join(this.directory, entry.id + '.json'), 'utf8'), 'official skill release')
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    check(value.id === entry.id, 'Incorrect offline skill identity.')
    return { ...offer(entry, value), file: path.join(this.directory, entry.id + '.tgz') }
  }

  async official() {
    const { skills } = await this.state()
    return Promise.all(entries.map(async entry => {
      const installed = skills[entry.id]
      const supported = entry.targets.includes(target)
      let release, error
      if (supported) {
        try {
          release = await this.available(entry)
        } catch (reason) {
          // A broken offline pin should not block management of other installed skills.
          // 单个离线包不兼容时，其他已安装技能仍能管理。
          error = reason.message
        }
      }
      const version = release?.version
      return {
        id: entry.id, name: entry.name, host: entry.host, target, supported, version, offline: !!release?.file, error,
        legacy: this.bundles.includes(entry.legacy) ? entry.legacy : undefined,
        installed: installed?.version, update: !!(version && installed && semver.gt(version, installed.version)),
      }
    }))
  }

  // Only an explicit check may look up a release. Install pins the displayed version and integrity.
  // 仅用户点击检查时查询官方源，安装固定到已展示的版本和摘要。
  async checkRelease(id, signal, version = 'latest', requestedName, plan) {
    const entry = catalog.get(id)
    check(entry?.targets.includes(target), 'Unknown official skill or unsupported platform.')
    check(version === 'latest' || isPackageIdentity(id, version), 'Use an exact official skill version.')
    const name = requestedName ?? packageName(entry)
    check(officialNames(entry).includes(name), 'Unsupported official package name.')
    const read = base => download(new URL(encodeURIComponent(name) + '/' + encodeURIComponent(version), base), 1024 * 1024, signal)
    const bytes = plan ? await plan.run('skills', signal, key => read(registries[key])) : await read(this.registry)
    const metadata = parseJson(bytes.toString(), 'npm release')
    const release = offer(entry, {
      name: metadata.name, version: metadata.version, integrity: metadata.dist?.integrity, vulcanSkills: metadata.vulcanSkills,
    })
    check(release.name === name, 'Registry returned a different package.')
    check(version === 'latest' || release.version === version, 'Registry returned a different version.')
    const previous = await this.available(entry)
    if (previous && previous.version === release.version && previous.name === release.name) {
      check(previous.integrity === release.integrity, 'Official version changed contents.')
    } else if (!previous || semver.gte(release.version, previous.version)) {
      this.offers.set(id, release)
    }
  }

  #beginOfficial(id, options, requestedName) {
    const entry = catalog.get(id)
    check(entry?.targets.includes(target), 'Unknown official skill or unsupported platform.')
    check(!this.bundles.includes(entry.legacy), 'Remove the legacy DSH plugin and restart first.')
    // Version 0.1.0 accepted a bare AbortSignal in place of install options.
    // 兼容 0.1.0 直接传入 AbortSignal 的调用方式。
    const { signal, onProgress } = options instanceof AbortSignal ? { signal: options } : options ?? {}
    return { entry, signal, plan: options?.plan, report: installReporter(requestedName ?? packageName(entry), signal, onProgress) }
  }

  /** @param {OfficialInstallOptions} [options] */
  async installLatest(id, options) {
    const operation = this.#beginOfficial(id, options)
    const { entry, signal } = operation
    check(!(await this.state()).skills[id], 'Already installed. Check for updates instead.')
    const pin = await this.available(entry)
    if (!pin) await this.checkRelease(id, signal, 'latest', undefined, operation.plan)
    return this.#installRelease(operation, (await this.available(entry)).version)
  }

  /** @param {OfficialInstallOptions} [options] */
  async installOfficial(id, version, options, supplied) {
    return this.#installRelease(this.#beginOfficial(id, options), version, supplied)
  }

  async #installRelease({ entry, signal, report, plan }, version, supplied) {
    const { id } = entry
    const release = await this.available(entry)
    check(release && release.version === version, 'Refresh the official skill list before installation.')
    signal?.throwIfAborted()
    if (supplied == null && release.file) report?.({ phase: 'copy' })
    const archive = supplied ?? (release.file ? await readFile(release.file, { signal }) :
      await registryArchive(release.name, version, this.registry, signal, report, plan, 'skills', release.integrity))
    if (supplied != null || release.file) report?.({ phase: 'verify' })
    check(archive.length <= MAX_PACKAGE_BYTES && hash(archive) === release.integrity, 'Official archive integrity mismatch.')
    await mkdir(this.home, { recursive: true })
    const stage = await mkdtemp(path.join(this.home, '.native-'))
    try {
      report?.({ phase: 'extract' })
      await extractTar(archive, stage, 'package')
      report?.({ phase: 'validate' })
      const pkg = await loadOfficial(await realpath(stage), { ...entry, package: release.name }, version, { release })
      if (pkg.executable && process.platform !== 'win32') await chmod(pkg.executable, 0o755)
      const digest = await treeDigest(stage)
      const root = this.generation(id, version)
      return await this.mutate(async (state, publish) => {
        const old = state.skills[id]
        if (old?.source.kind === 'official' && old.version === version && old.source.integrity) {
          // Alias archives have different hashes. Keep the validated generation for the same version.
          // 同版本的长短包摘要不同。校验并保留已装代次，不替换现有内容。
          if (old.source.name !== release.name && officialNames(entry).includes(old.source.name)) {
            await this.open(old)
            return old
          }
          check(old.source.integrity === release.integrity, 'Official version changed contents.')
        }
        check(!old || (old.source.kind === 'official' && !semver.lt(version, old.version)), 'Skill conflict or downgrade.')
        signal?.throwIfAborted()
        report?.({ phase: 'publish' })
        await mkdir(path.dirname(root), { recursive: true })
        try {
          check(await treeDigest(root) === digest, 'Installed generation differs from this package.')
        } catch (error) {
          if (error.code !== 'ENOENT') throw error
          await publish(stage, root, old?.version === version)
        }
        const modes = {}
        for (const key of pkg.tools.keys()) {
          const mode = old?.modes[key]
          if (mode === 'explicit' || (mode === 'implicit' && pkg.guide)) modes[key] = mode
        }
        signal?.throwIfAborted()
        const record = { id, name: entry.name, description: pkg.manifest.description, version, protocol: pkg.manifest.protocol,
          enabled: old?.enabled ?? true, modes, digest,
          source: { kind: 'official', name: release.name, integrity: release.integrity, target } }
        if (pkg.guide !== undefined && old?.guideMode !== undefined) record.guideMode = old.guideMode
        state.skills[id] = record
        return record
      }, signal)
    } finally {
      await rm(stage, { recursive: true, force: true })
    }
  }

  generation(id, version) {
    check(isPackageIdentity(id, version), 'Invalid native package identity.')
    return path.join(this.home, 'native', target, id, version)
  }

  async install(source, registryOverride, options = {}) {
    if (source.startsWith('npm:')) {
      const spec = NPM_SPEC.exec(source)
      const name = spec?.[1]
      const entry = entries.find(item => officialNames(item).includes(name))
      if (entry) {
        const version = spec[2]
        check(spec[0] === source && isPackageIdentity(entry.id, version), 'Use an exact official skill version.')
        const { expected, signal } = options
        check(!expected || (expected.id === entry.id && expected.version === version), 'Unexpected skill identity.')
        const operation = this.#beginOfficial(entry.id, options, name)
        const current = await this.available(entry)
        if (current?.name === name && current.version === version) return this.#installRelease(operation, version)
        // An exact locator must not replace the release shown to other callers.
        // 精确版本的手工安装不改写其他调用方看到的更新版本。
        const exact = this.forRegistry(this.source)
        await exact.checkRelease(entry.id, signal, version, name, operation.plan)
        return exact.#installRelease(operation, version)
      }
    }
    if (source.endsWith('.tgz') && !source.startsWith('npm:')) {
      const info = await stat(source)
      check(info.isFile() && info.size <= MAX_PACKAGE_BYTES, 'Expected a bounded package archive.')
      const bytes = await readFile(source, { signal: options.signal })
      const integrity = hash(bytes)
      for (const entry of entries) {
        const release = entry.targets.includes(target) && await this.available(entry)
        if (release?.integrity !== integrity) continue
        const { expected } = options
        check(!expected || (expected.id === entry.id && expected.version === release.version), 'Unexpected skill identity.')
        return this.installOfficial(entry.id, release.version, options, bytes)
      }
    }
    return super.install(source, registryOverride, options)
  }

  async setGuideMode(id, mode) {
    check(mode === 'default' || guideModes.includes(mode), 'Invalid guide mode.')
    return this.mutate(async state => {
      const record = this.find(state, id)
      check((await this.open(record)).guide !== undefined, 'Guide registration requires SKILL.md.')
      if (mode === 'default') delete record.guideMode
      else record.guideMode = mode
    })
  }

  async mutate(change, signal) {
    return super.mutate(async (state, publish) => {
      const previous = new Map(Object.entries(state.skills))
      const value = await change(state, publish)
      for (const [id, record] of Object.entries(state.skills)) {
        const old = previous.get(id)
        if (record === old || record.source.kind === 'official') continue
        check(!catalog.has(id), 'This skill ID is reserved for an official package.')
        // The standard installer replaces the record. Preserve the DSH preference under the same lock.
        // 普通安装器会替换原记录，在同一把锁内继承升级前的 DSH 偏好。
        const { guide } = await this.open(record)
        if (guide !== undefined) {
          packageGuideMode(guide)
          if (old?.guideMode !== undefined) record.guideMode = old.guideMode
        }
      }
      return value
    }, signal)
  }

  async open(record) {
    if (record.source.kind !== 'official') {
      check(!catalog.has(record.id), 'This skill ID is reserved for an official package.')
      return super.open(record)
    }
    const entry = catalog.get(record.id)
    const legacy = !!entry?.legacyPackage && record.source.name === entry.legacyPackage + '-' + target
      && record.protocol === legacyProtocol
    check(entry?.targets.includes(target) && record.source.target === target
      && (legacy || officialNames(entry).includes(record.source.name)), 'Unsupported installed official package.')
    check(!this.bundles.includes(entry.legacy), 'Remove the legacy DSH plugin and restart first.')
    const root = await realpath(this.generation(record.id, record.version))
    // Always recheck disk bytes. Only reuse the compiled schemas of that exact generation.
    // 每次核对落盘内容，只复用同一代次已编译的参数校验器。
    check(await treeDigest(root) === record.digest, 'Official package contents changed.')
    const cache = this.validated.get(record.id)
    const pkg = cache?.digest === record.digest && cache.pkg.root === root && cache.name === record.source.name
      ? cache.pkg : await loadOfficial(root, { ...entry, package: record.source.name }, record.version, { legacy })
    check(record.protocol === pkg.manifest.protocol, 'Installed official protocol changed.')
    this.validated.set(record.id, { digest: record.digest, pkg, name: record.source.name })
    return pkg
  }

  async nativeCall(record, binding, mode, args, invoke) {
    const selected = this.find(await this.state(), record.id)
    const pkg = await this.open(selected)
    // Verifying a generation can outlive a mode change, removal or upgrade.
    // 核验整个目录期间可能发生模式切换、卸载或升级，分派前重读状态。
    const current = this.find(await this.state(), record.id)
    const actual = pkg.tools.get(binding.tool.id)
    check(current.source.kind === 'official' && current.enabled && current.digest === record.digest
      && current.digest === selected.digest && current.version === selected.version
      && current.source.name === selected.source.name && current.protocol === selected.protocol
      && actual?.tool.runtime === 'native' && actual.name === binding.name && toolMode(current, actual.tool) === mode, 'Native tool registration changed.')
    check(actual.input.validate(args), 'Invalid native tool arguments.')
    return invoke(pkg)
  }
}
