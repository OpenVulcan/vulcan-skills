import { catalogSnapshot, skillIcon, ManagedSkills, guideNames, legacyGuideName, makeGuide, packageGuideMode, registration, checkCompatibility, host, validateManifest, treeDigest, packageName, legacyProtocol, target, official as entries, SkillStore } from '../src/core.js'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { create } from 'tar'

async function temporary(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'ov-skill-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return home
}

test('guide policy keeps instructions discoverable for documents and implicit tools, without losing explicit preferences', () => {
  const pkg = { guide: '# Help', tools: new Map() }
  assert(registration({}, pkg, false).modelInvocable)
  assert(!registration({ guideMode: 'manual' }, pkg, false).modelInvocable)
  pkg.tools.set('run', {})
  assert(!registration({}, pkg, false).modelInvocable)
  assert(registration({}, pkg, true).modelInvocable)
  pkg.guide = '---\r\nname: demo\r\nvulcan-guide: always\r\n---\r\n# Help'
  assert(registration({}, pkg, false).modelInvocable)
  assert(!registration({ guideMode: 'auto' }, pkg, false).modelInvocable)
  const record = { guideMode: 'manual' }
  const implicit = registration(record, pkg, true)
  assert(implicit.modelInvocable && implicit.required)
  assert(!registration(record, pkg, false).modelInvocable)
  assert.equal(packageGuideMode('# Help\nvulcan-guide: always'), 'auto')
  assert.throws(() => packageGuideMode('---\nvulcan-guide: invalid\n---\n# Help'))
  assert.throws(() => registration({ guideMode: 'bad' }, pkg, false))
})

test('short guide names reserve official and legacy routes and resolve flattened IDs independent of install order', () => {
  const first = 'example.name-one', second = 'example.name.one'
  const long = 'example.' + 'x'.repeat(39) + '-one.' + 'y'.repeat(100)
  const alias = legacyGuideName(first).slice(3).replace('-', '.')
  const ids = ['openvulcan.codekit', 'other.codekit', first, second, long, alias]
  const names = guideNames(ids)
  assert.deepEqual(names, guideNames(ids.toReversed()))
  assert.equal(names.get('openvulcan.codekit'), 'codekit')
  assert.equal(names.get('other.codekit'), 'vs-other-codekit')
  assert.notEqual(names.get(alias), legacyGuideName(first))
  assert.equal(new Set(names.values()).size, ids.length)
  for (const name of names.values()) {
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert(name.length <= 64)
  }
})

test('catalog revisions reflect same-count action switches and omit schemas from guide content', () => {
  const record = { id: 'demo.test', description: 'd'.repeat(800), digest: 'test' }
  const pkg = { root: '/demo', guide: '# Help', tools: new Map(['one', 'two'].map(id => [id, { name: 'tool_' + id }])) }
  const hidden = key => new Map([[key, { description: key, parameters: { properties: { secretSchemaField: {} } } }]])
  const make = (key, previous) => makeGuide('vs-demo-test', record, pkg, hidden(key), true, previous)
  const one = make('one')
  assert.equal(one, make('one', one))
  const two = make('two', one)
  assert.notEqual(one.candidate.locator, two.candidate.locator)
  assert.notEqual(one.candidate.description.slice(0, 500), two.candidate.description.slice(0, 500))
  assert(!two.content.includes('secretSchemaField'))
  assert(two.content.includes('tool_one') && !two.content.includes('tool_two'))
})

test('interleaved implicit actions are grouped without exposing schemas or grouping direct tools', () => {
  const record = { id: 'demo.office', digest: 'local', description: 'Office' }
  const ids = ['pdf_read', 'docx_add', 'pdf_write', 'pdf_direct', 'inspect']
  const tools = new Map(ids.map(id => [id, { name: 'tool_' + id }]))
  const pkg = { root: '/demo', guide: '# Work', tools }
  const hidden = new Map(ids.filter(id => id !== 'pdf_direct').map(id => [id, {
    description: 'Action', parameters: { properties: { privateField: {} } },
  }]))
  const guide = makeGuide('vs-demo-office', record, pkg, hidden, true)
  const lines = guide.content.split('\n')
  const index = id => lines.findIndex(line => line.includes('`' + id + '`'))
  assert(index('pdf_read') >= 0 && index('pdf_write') === index('pdf_read') + 1)
  assert(index('docx_add') >= 0 && index('inspect') >= 0)
  assert(index('tool_pdf_direct') >= 0 && index('pdf_direct') === -1)
  assert(!guide.content.includes('privateField'))
})

test('an exact npm guide package is verified before publication, with no runtime tools required', async t => {
  const home = await temporary(t)
  const store = new SkillStore(path.join(home, 'skills'))
  const folder = path.join(home, 'package')
  await mkdir(folder)
  const id = 'example.notes', version = '1.0.0'
  await writeFile(path.join(folder, 'vulcan-skill.json'), JSON.stringify({
    id, version, protocol: '>=1.0.0 <2.0.0', name: 'Notes', description: 'Demo', guide: 'SKILL.md',
  }))
  await writeFile(path.join(folder, 'SKILL.md'), '# Example')
  const archive = path.join(home, 'notes.tgz')
  await create({ gzip: true, file: archive, cwd: home }, ['package'])
  const bytes = await readFile(archive)
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  let valid = false
  const server = createServer((req, res) => {
    if (req.url === '/notes.tgz') return res.end(valid ? bytes : Buffer.from('tampered'))
    if (req.url !== '/example-notes/' + version) return res.writeHead(404).end()
    res.end(JSON.stringify({ name: 'example-notes', version, dist: { integrity, tarball: origin + '/notes.tgz' } }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  await store.setRegistry(origin)
  const install = () => store.install('npm:example-notes@' + version)
  await assert.rejects(install(), { code: 'integrity_mismatch' })
  assert.deepEqual((await store.state()).skills, {})
  valid = true
  const skill = await store.open(await install())
  assert.equal(skill.manifest.id, id)
  assert.equal(skill.tools.size, 0)
  assert.equal(skill.guide, await readFile(path.join(folder, 'SKILL.md'), 'utf8'))
})

const codekit = entries.find(entry => entry.id === 'openvulcan.codekit')
async function nativeFixture(t) {
  const home = await temporary(t)
  const store = new ManagedSkills([], path.join(home, 'skills'), home)
  const root = path.join(home, 'package')
  const archive = path.join(home, codekit.id + '.tgz')
  const pin = path.join(home, codekit.id + '.json')
  await mkdir(root)
  const sha = bytes => createHash('sha256').update(bytes).digest('hex')
  const put = async (base, file, data = 'fixture') => {
    const dest = path.join(base, file)
    await mkdir(path.dirname(dest), { recursive: true })
    await writeFile(dest, data)
  }
  const payload = path.join(home, 'payload')
  const file = { win32: 'vulcan_codekit_ffi.dll', linux: 'libvulcan_codekit_ffi.so', darwin: 'libvulcan_codekit_ffi.dylib' }[process.platform]
  const ripgrep = process.platform === 'win32' ? 'rg.exe' : 'rg'
  for (const name of ['SKILL.md', 'src/worker.mjs', 'src/patch.mjs', 'src/search.mjs', 'src/platform.mjs', 'rules/js.yml']) await put(root, name)
  await put(root, 'languages.json', JSON.stringify({ extensions: { js: 'js.yml' }, languages: ['js.yml'], ignored: [] }))
  const binding = 'bindings/@koromix/koffi-' + process.platform + '-' + process.arch
  for (const name of [file, ripgrep, 'bindings/koffi/src/koffi/index.mjs',
    'bindings/koffi/src/koffi/src/static.js', binding + '/index.js', binding + '/stub/koffi.node']) await put(payload, name)
  const ffiVersion = '0.2.1'
  async function pack(version, overrides = {}, native = {}, name = packageName(codekit)) {
    const vulcanSkills = { id: codekit.id, format: 'openvulcan.native', manifestVersion: '0.1.0',
      protocol: 1, engines: { vulcanSkills: '>=0.1.0' }, driver: codekit.driver, requires: ['workspace'], platforms: [...codekit.targets] }
    const manifest = {
      ...vulcanSkills, version, name: codekit.name, description: 'Fixture',
      registration: { name: codekit.guideName, prefix: codekit.prefix, invocation: 'explicit', guide: 'SKILL.md', guideMode: 'auto' },
      tools: [{ id: 'repo_map', description: 'Map', parameters: { type: 'object', additionalProperties: false } }], ...overrides,
    }
    await put(payload, 'native.json', JSON.stringify({ target, ffiVersion, file, ripgrep,
      sha256: sha('fixture'), rgHash: sha('fixture'), ...native }))
    const bundle = path.join(root, 'native', target + '.tgz')
    await mkdir(path.dirname(bundle), { recursive: true })
    await create({ gzip: true, file: bundle, cwd: home }, ['payload'])
    const platforms = { [target]: sha(await readFile(bundle)) }
    for (const system of vulcanSkills.platforms.filter(key => key !== target)) {
      const bytes = 'foreign ' + system
      await put(root, 'native/' + system + '.tgz', bytes)
      platforms[system] = sha(bytes)
    }
    await put(root, 'native/index.json', JSON.stringify({ ffiVersion, platforms }))
    await put(root, 'package.json', JSON.stringify({ name, version, vulcanSkills }))
    await writeFile(path.join(root, 'vulcan-skill.json'), JSON.stringify(manifest))
    await create({ gzip: true, file: archive, cwd: home }, ['package'])
    const bytes = await readFile(archive)
    const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
    const release = { id: codekit.id, name, vulcanSkills, version, integrity }
    await writeFile(pin, JSON.stringify(release))
    return { bytes, release, manifest }
  }
  return { store, home, pack, archive, pin, root }
}

test('official downloads report package bytes and stages for first install, update and exact npm sources', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { id } = codekit
  let bytes, release
  t.mock.method(globalThis, 'fetch', async url => {
    if (!url.pathname.endsWith('.tgz')) {
      return Response.json({ ...release, dist: { integrity: release.integrity, tarball: url.origin + '/skill.tgz' } })
    }
    const headers = release.version === '1.0.0' ? { 'Content-Length': String(bytes.length) } : {}
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(bytes.subarray(0, 100))
      controller.enqueue(bytes.subarray(100))
      controller.close()
    } }), { headers })
  })
  for (const version of ['1.0.0', '1.1.0', '1.2.0']) {
    ;({ bytes, release } = await pack(version))
    await rm(pin)
    const events = []
    const options = { onProgress: event => events.push(event) }
    let record
    if (version === '1.0.0') record = await store.installLatest(id, options)
    else if (version === '1.1.0') {
      await store.checkRelease(id)
      record = await store.installOfficial(id, version, options)
    } else record = await store.install('npm:' + release.name + '@' + version, undefined, options)
    assert.equal(record.version, version)
    assert(events.every(event => event.packageName === release.name))
    assert.deepEqual(events.filter(event => event.phase !== 'download').map(event => event.phase),
      ['resolve', 'verify', 'extract', 'validate', 'publish'])
    const chunks = events.filter(event => event.phase === 'download')
    assert.deepEqual(chunks.map(event => event.receivedBytes), [0, 100, bytes.length])
    assert(chunks.every(event => event.totalBytes === (version === '1.0.0' ? bytes.length : null)))
  }
})

test('offline native progress covers the real stages and aborting an update preserves the current install', async t => {
  const { store, pack, archive } = await nativeFixture(t)
  const { id } = codekit
  await pack('1.0.0')
  await assert.rejects(store.installLatest(id, AbortSignal.abort()), { name: 'AbortError' })
  const phases = []
  const options = { onProgress: event => phases.push(event.phase) }
  const before = await store.installLatest(id, options)
  assert.deepEqual(phases, ['resolve', 'copy', 'verify', 'extract', 'validate', 'publish'])
  await pack('1.1.0')
  await assert.rejects(store.installOfficial(id, '1.1.0', AbortSignal.abort()), { name: 'AbortError' })
  const controller = new AbortController()
  await assert.rejects(store.installOfficial(id, '1.1.0', {
    signal: controller.signal,
    onProgress(event) { if (event.phase === 'publish') controller.abort() },
  }), { name: 'AbortError' })
  assert.deepEqual((await store.state()).skills[id], before)
  phases.length = 0
  await store.install(archive, undefined, options)
  assert.deepEqual(phases, ['resolve', 'verify', 'extract', 'validate', 'publish'])
})

test('official native skills are pinned to the platform, driver, identity and exact archive', async t => {
  const { store, home, pack, archive, root } = await nativeFixture(t)
  const { id, legacy } = codekit
  const version = '1.0.0'
  const install = () => store.installOfficial(id, version)
  await assert.rejects(store.installOfficial('unlisted', version))
  for (const override of [{ id: 'external.skill' }, { target: 'other' }, { driver: 'process-v1' }]) {
    await pack(version, override)
    await assert.rejects(install())
    assert.deepEqual((await store.state()).skills, {})
  }
  await pack(version)
  const old = new ManagedSkills([legacy], store.home, home)
  assert.equal((await old.official()).find(item => item.id === id).legacy, legacy)
  await assert.rejects(old.installOfficial(id, version))
  await assert.rejects(store.installOfficial(id, '2.0.0'))
  await writeFile(archive, 'bad')
  await assert.rejects(install())
  await writeFile(path.join(root, 'vulcan-skill.json'), JSON.stringify({
    id, version, name: codekit.name, description: 'Spoof', protocol: '>=1.0.0 <2.0.0', guide: 'SKILL.md',
  }))
  await assert.rejects(store.install(root))
  assert.deepEqual((await store.state()).skills, {})
})

test('native execution rechecks selection, arguments, tool mode and extracted bytes', async t => {
  const { store, pack, archive } = await nativeFixture(t)
  const { id } = codekit
  await pack('1.0.0')
  await assert.rejects(store.install(archive, undefined, { expected: { id: 'another.skill', version: '1.0.0' } }))
  const record = await store.install(archive)
  const pkg = await store.open(record)
  const tool = pkg.tools.get('repo_map')
  assert.equal(tool.name, codekit.prefix + tool.tool.id)
  const call = (args = {}, mode = 'explicit') => store.nativeCall(record, tool, mode, args, p => p.root)
  assert.equal(await call(), pkg.root)
  await assert.rejects(call({ extra: true }))
  await store.setMode(id, 'repo_map', 'implicit')
  await assert.rejects(call())
  assert.equal(await call({}, 'implicit'), pkg.root)
  await store.setEnabled(id, false)
  await assert.rejects(call({}, 'implicit'))
  await store.setEnabled(id, true)
  await writeFile(pkg.worker, 'tampered')
  await assert.rejects(call({}, 'implicit'))
  await store.uninstall(id)
  await assert.rejects(call({}, 'implicit'))
})

test('native dispatch checks the persisted registration after opening the generation', async t => {
  for (const operation of ['disable', 'mode', 'remove', 'upgrade']) await t.test(operation, async t => {
    const { store, pack, archive } = await nativeFixture(t)
    await pack('1.0.0')
    const record = await store.install(archive)
    const binding = (await store.open(record)).tools.get('repo_map')
    const editor = store.forRegistry('npm')
    const open = store.open.bind(store)
    t.mock.method(store, 'open', async selected => {
      if (operation === 'disable') await editor.setEnabled(record.id, false)
      if (operation === 'mode') await editor.setMode(record.id, 'repo_map', 'implicit')
      if (operation === 'remove') await editor.uninstall(record.id)
      if (operation === 'upgrade') {
        await pack('1.0.1')
        await editor.installOfficial(record.id, '1.0.1')
      }
      return open(selected)
    })
    let called = false
    await assert.rejects(store.nativeCall(record, binding, 'explicit', {}, () => { called = true }),
      e => e.code === 'skill_not_found' || /registration changed/.test(e.message))
    assert.equal(called, false)
  })
})

test('scoped CodeKit stays readable, deduplicates aliases and switches only on upgrade', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { id, compatibilityPackage: name } = codekit
  const version = '1.0.0'
  const { bytes, release } = await pack(version, {}, {}, name)
  await rm(pin)
  const tarball = 'https://registry.npmjs.org/compat.tgz'
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.href === tarball) return new Response(bytes)
    return Response.json({ ...release, dist: { integrity: release.integrity, tarball } })
  })
  await assert.rejects(store.checkRelease(id))
  const installed = await store.install('npm:' + name + '@' + version)
  assert.equal(installed.source.name, name)
  await store.setEnabled(id, false)
  await store.setGuideMode(id, 'manual')
  await store.setMode(id, 'repo_map', 'implicit')
  const restarted = store.forRegistry('npm')
  assert.equal((await restarted.open(installed)).manifest.version, version)
  await assert.rejects(restarted.open({ ...installed, source: { ...installed.source, name: codekit.package } }))
  await pack(version)
  const same = await restarted.installOfficial(id, version)
  assert.equal(same.digest, installed.digest)
  assert.equal(same.source.name, name)
  await pack('1.0.1')
  const updated = await restarted.installOfficial(id, '1.0.1')
  assert.equal(updated.source.name, codekit.package)
  assert.equal(updated.enabled, false)
  assert.equal(updated.guideMode, 'manual')
  assert.deepEqual(updated.modes, { repo_map: 'implicit' })
  assert.deepEqual(Object.keys((await restarted.state()).skills), [id])
})

test('manual official checks use the curated registry and upgrades retain disabled state and overrides', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { id } = codekit
  await pack('1.0.0')
  await store.installOfficial(id, '1.0.0')
  await store.setEnabled(id, false)
  await store.setMode(id, 'repo_map', 'implicit')
  await store.setGuideMode(id, 'always')
  await store.setRegistry('http://127.0.0.1:1/')
  const { bytes, release } = await pack('1.1.0')
  await rm(pin)
  const requests = []
  const origin = 'https://registry.npmjs.org'
  const tarball = origin + '/fixture.tgz'
  const metadata = { ...release, dist: { integrity: release.integrity, tarball } }
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url.href)
    assert.equal(url.origin, origin)
    return url.href === tarball ? new Response(bytes) : Response.json(metadata)
  })
  const item = async () => (await store.official()).find(item => item.id === id)
  assert.equal((await item()).update, false)
  assert.equal(requests.length, 0)
  await store.checkRelease(id)
  assert.equal((await item()).update, true)
  assert.deepEqual(requests, [origin + '/' + encodeURIComponent(release.name) + '/latest'])
  const updated = await store.installOfficial(id, release.version)
  assert.equal(updated.enabled, false)
  assert.equal(updated.version, '1.1.0')
  assert.deepEqual(updated.modes, { repo_map: 'implicit' })
  assert.equal(updated.guideMode, 'always')
  assert.equal((await item()).update, false)
  metadata.dist.integrity = 'sha512-' + Buffer.alloc(64).toString('base64')
  await assert.rejects(store.checkRelease(id))
  await pack('1.0.0')
  const restarted = new ManagedSkills([], store.home, store.directory)
  await assert.rejects(restarted.installOfficial(id, '1.0.0'))
  assert.equal((await restarted.state()).skills[id].version, updated.version)
})

test('native compatibility checks the reader, declared protocol, driver capabilities and platform', async t => {
  const { pack } = await nativeFixture(t)
  const { manifest } = await pack('0.1.0')
  const check = (change, runtime = host) => checkCompatibility({ ...manifest, ...change }, codekit, runtime)
  for (const protocol of [null, 0, -1, 1.5, '1', '>=1', '1.0.0']) {
    assert.throws(() => check({ protocol }), { code: 'invalid_manifest' })
  }
  for (const vulcanSkills of [undefined, null, '0.1.0', '>=0.1.0 <0.2.0', '*', '>=v0.1.0', '>=01.0.0']) {
    assert.throws(() => check({ engines: { vulcanSkills } }), { code: 'invalid_manifest' })
  }
  assert.throws(() => check({ manifestVersion: '9.0.0' }), { code: 'unsupported_manifest' })
  assert.throws(() => check({ requires: ['unknown'] }), { code: 'unsupported_capability' })
  assert.throws(() => check({}, { ...host, drivers: new Map() }))
  assert.throws(() => checkCompatibility(manifest, codekit, host, 'other'), { code: 'unsupported_platform' })
  const validate = change => validateManifest({ ...manifest, ...change }, codekit, manifest.version)
  const registration = { ...manifest.registration, invocation: 'implicit' }
  assert.equal(validate({ registration }).tools.find(tool => tool.id === 'repo_map').invocation, 'implicit')
  assert.throws(() => validate({ registration: { ...registration, guide: undefined, guideMode: undefined } }))
  assert.throws(() => validate({ registration: { ...registration, prefix: 'unapproved_' } }))
  assert.throws(() => validate({ tools: [...manifest.tools, ...manifest.tools] }))
  assert.throws(() => validate({ entrypoint: 'arbitrary' }))
})

test('incompatible releases, changed headers and bad platform payloads leave the active generation intact', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { id } = codekit
  await pack('0.1.0')
  const before = await store.installOfficial(id, '0.1.0')
  for (const fields of [{ ffiVersion: '0.3.0' }, { sha256: 'bad' }, { target: 'other' }]) {
    await pack('0.1.1', {}, fields)
    await assert.rejects(store.installOfficial(id, '0.1.1'))
  }
  const { release } = await pack('0.1.1')
  release.vulcanSkills.requires = []
  await writeFile(pin, JSON.stringify(release))
  await assert.rejects(store.installOfficial(id, '0.1.1'))
  await rm(pin)
  let downloads = 0
  t.mock.method(globalThis, 'fetch', async () => {
    downloads++
    return Response.json({ ...release, vulcanSkills: { ...release.vulcanSkills, protocol: 2 },
      dist: { integrity: release.integrity } })
  })
  await assert.rejects(store.checkRelease(id), { code: 'incompatible_protocol' })
  assert.equal(downloads, 1)
  assert.deepEqual((await store.state()).skills[id], before)
  await store.open(before)
  await assert.rejects(store.open({ ...before, protocol: 2 }))
})

test('legacy platform generations remain readable and migrate only on explicit upgrade', async t => {
  const { store, pack } = await nativeFixture(t)
  const { id, name, driver, legacyPackage } = codekit
  const version = '0.0.0-local'
  const root = store.generation(id, version)
  await mkdir(root, { recursive: true })
  for (const file of ['SKILL.md', 'worker.mjs', 'native.json', process.platform === 'win32' ? 'rg.exe' : 'rg']) {
    await writeFile(path.join(root, file), 'fixture')
  }
  const manifest = { id, name, version, driver, target, description: 'Fixture', protocol: legacyProtocol, guide: 'SKILL.md',
    tools: [{ id: 'repo_map', description: 'Map', invocation: 'explicit', parameters: { type: 'object' } }] }
  await writeFile(path.join(root, 'vulcan-skill.json'), JSON.stringify(manifest))
  const record = { id, name, version, protocol: legacyProtocol, enabled: false, digest: await treeDigest(root),
    modes: { repo_map: 'implicit' }, source: { kind: 'official', target, name: legacyPackage + '-' + target } }
  await store.mutate(state => { state.skills[id] = record })
  assert.equal(path.basename((await store.open(record)).worker), 'worker.mjs')
  await assert.rejects(store.open({ ...record, source: { ...record.source, name: codekit.package } }))
  await pack('0.1.0')
  assert.equal((await store.state()).skills[id].version, version)
  const upgraded = await store.installOfficial(id, '0.1.0')
  assert.equal(upgraded.source.name, codekit.package)
  assert.equal(upgraded.enabled, false)
  assert.deepEqual(upgraded.modes, record.modes)
  const pkg = await store.open(upgraded)
  assert.equal(pkg.ffiVersion, '0.2.1')
  assert.equal(pkg.worker, path.join(pkg.root, 'src', 'worker.mjs'))
})

test('official npm locator resolves the displayed pin and only retains the host payload', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { release } = await pack('0.1.0')
  const locator = 'npm:' + codekit.package + '@' + release.version
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected download') })
  await assert.rejects(store.install(locator, undefined, { expected: { id: 'other', version: '0.1.0' } }))
  const record = await store.install(locator)
  const pkg = await store.open(record)
  assert.deepEqual((await readdir(path.join(pkg.root, 'native'))).sort(), ['index.json', target].sort())
  release.vulcanSkills.manifestVersion = '2.0.0'
  await writeFile(pin, JSON.stringify(release))
  const item = (await store.official()).find(item => item.id === codekit.id)
  assert(item.error)
  assert.equal(item.installed, record.version)
  assert.equal(item.version, undefined)
  await assert.rejects(store.installOfficial(codekit.id, release.version), { code: 'unsupported_manifest' })
  await store.open(record)
})

test('minimum runtime and supported native protocols evolve independently', async t => {
  const { pack } = await nativeFixture(t)
  const { manifest } = await pack('0.1.0')
  const check = (version, protocols, protocol = 1, minimum = '0.1.0') =>
    checkCompatibility({ ...manifest, protocol, engines: { vulcanSkills: '>=' + minimum } },
      codekit, { ...host, version, protocols })
  assert.equal(check('0.1.0', [1]), 1)
  assert.equal(check('0.2.0', [1, 2]), 1)
  assert.equal(check('2.0.0', [1, 3]), 1)
  assert.throws(() => check('0.0.9', [1]), { code: 'incompatible_runtime' })
  assert.throws(() => check('2.0.0', [2, 3]), { code: 'incompatible_protocol' })
  assert.throws(() => check('2.0.0', [1, 3], 2), { code: 'incompatible_protocol' })
  for (const [lower, minimum] of [['0.1.9', '0.1.10'], ['0.99.0', '1.0.0'], ['1.99.0', '2.0.0']]) {
    assert.equal(check(minimum, [1, 2], 2, minimum), 2)
    assert.equal(check('3.0.0', [2], 2, minimum), 2)
    assert.throws(() => check(lower, [1, 2], 2, minimum), { code: 'incompatible_runtime' })
    assert.throws(() => check(minimum, [1], 2, minimum), { code: 'incompatible_protocol' })
  }
})

test('first install fetches on demand and binds pins and downloads to one registry', async t => {
  const { store, pack, pin } = await nativeFixture(t)
  const { bytes, release } = await pack('1.0.0')
  await rm(pin)
  const mirror = store.forRegistry('mirror')
  assert.throws(() => store.forRegistry('https://example.org/'))
  const requests = []
  let redirect = 'https://example.org/other.tgz'
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url.href)
    if (url.hostname === 'cdn.npmmirror.com') return new Response(bytes)
    assert.equal(url.origin, 'https://registry.npmmirror.com')
    if (url.pathname.endsWith('.tgz')) return Response.redirect(redirect)
    return Response.json({ ...release, dist: { integrity: release.integrity, tarball: url.origin + '/fixture.tgz' } })
  })
  assert.equal((await mirror.official()).find(item => item.id === codekit.id).installed, undefined)
  assert.equal(requests.length, 0)
  await assert.rejects(mirror.installLatest(codekit.id), { code: 'invalid_source' })
  assert.deepEqual((await store.state()).skills, {})
  assert.equal((await store.official()).find(item => item.id === codekit.id).version, undefined)
  redirect = 'https://cdn.npmmirror.com/packages/vulcanskills-codekit/1.0.0/vulcanskills-codekit-1.0.0.tgz'
  const installed = await mirror.installLatest(codekit.id)
  assert.equal(installed.version, release.version)
  assert.equal(installed.enabled, true)
  assert.equal(requests.at(-1), redirect)
  await assert.rejects(mirror.installLatest(codekit.id))
  const snapshot = () => catalogSnapshot(store, { occupied: () => false, define: (_, tool) => tool })
  assert.equal((await snapshot()).nextTools.size, 1)
  await store.setEnabled(codekit.id, false)
  const disabled = await snapshot()
  assert.equal(disabled.nextTools.size, 0)
  assert.equal(disabled.nextGuides.size, 0)
  assert.equal(disabled.rows.find(row => row.id === codekit.id).enabled, false)
})

test('optional package icons accept a small local PNG and ignore missing, oversized or unsafe content', async t => {
  const home = await temporary(t)
  const icon = path.join(home, 'assets/skill.png')
  assert.equal(await skillIcon(home), undefined)
  await mkdir(path.dirname(icon))
  const png = await readFile(new URL('../assets/default.png', import.meta.url))
  await writeFile(icon, png)
  assert.equal(await skillIcon(home), 'data:image/png;base64,' + png.toString('base64'))
  for (const invalid of ['<svg/>', Buffer.concat([png, Buffer.alloc(150000)])]) {
    await writeFile(icon, invalid)
    assert.equal(await skillIcon(home), undefined)
  }
  png.writeUInt32BE(65535, 16)
  await writeFile(icon, png)
  assert.equal(await skillIcon(home), undefined)
})
