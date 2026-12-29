import { createHash } from 'node:crypto'
import { access, chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { extractTar, registryArchive } from './archive.js'
import { childEnvironment, runCommand } from './process.js'
import { download, networkTimeout, SkillError, withLock } from './support.js'
import { mirrors, uvWheel } from './downloads.js'
import lock from './toolchain-lock.json' with { type: 'json' }

// Keep one shared and reproducible toolchain per 0.1.x distribution.
// 为 0.1.x 发行系列提供一套共享且可重现的工具链。
export const TOOLCHAIN = Object.freeze(lock.versions)
const NODE_ORIGIN = 'https://nodejs.org'
const fromSource = (plan, key, signal, task) => plan ? plan.run(key, signal, task) : task('npm')
const MAX_TOOLCHAIN = 160 * 1024 * 1024
const WINDOWS = process.platform === 'win32'

// Return a path only when the published tool exists.
// 仅在已发布工具实际存在时返回对应路径。
async function exists(file) {
  try { await access(file); return true } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

// Compose the asset name from the platform names used by the official Node distribution.
// 以 Node 官方发行包的平台命名组合产物文件名。
function nodeAsset() {
  const platform = { win32: 'win', darwin: 'darwin', linux: 'linux' }[process.platform]
  if (!platform || !['x64', 'arm64'].includes(process.arch)) throw new SkillError('unsupported_platform', 'No managed Node build for this platform.')
  const name = `node-v${TOOLCHAIN.node}-${platform}-${process.arch}`
  return { name, archive: `${name}.${WINDOWS ? 'zip' : 'tar.gz'}` }
}

// Provision versioned toolchain artifacts independently of skill dependency sources.
// 独立于技能依赖源准备固定版本的工具链产物。
export class Toolchain {
  constructor(home) {
    this.root = path.join(home, 'toolchain')
  }

  // Install one verified tool in a temporary slot and publish only a complete generation.
  // 在临时槽中安装并校验工具，只发布完整代次。
  async prepare(name, entry, install, signal) {
    const directory = path.join(this.root, name)
    const executable = path.join(directory, entry)
    if (await exists(executable)) return executable
    return withLock(path.join(this.root, 'locks', name), async () => {
      signal.throwIfAborted()
      if (await exists(executable)) return executable
      const temporary = path.join(this.root, `.${name}.tmp`)
      await rm(temporary, { recursive: true, force: true })
      await mkdir(temporary)
      try {
        await install(temporary)
        if (!(await exists(path.join(temporary, entry)))) throw new SkillError('toolchain_missing', `Missing artifact entry for ${name}.`)
        await rename(temporary, directory)
      } finally {
        await rm(temporary, { recursive: true, force: true })
      }
      return executable
    }, signal)
  }

  // Fetch the official Node archive and verify it against the versioned checksum list.
  // 获取 Node 官方归档并使用对应版本的校验清单验证。
  async node(signal, plan) {
    const { name, archive } = nodeAsset()
    return this.prepare(name, WINDOWS ? 'node.exe' : 'bin/node', async directory => {
      const expected = lock.node[archive]
      const data = await fromSource(plan, 'node', signal, key => {
        const base = key === 'mirror' ? mirrors.node : NODE_ORIGIN + '/dist/'
        return download(new URL('v' + TOOLCHAIN.node + '/' + archive, base), MAX_TOOLCHAIN, signal,
          bytes => plan?.progress?.({ phase: 'download', ...bytes }))
      })
      if (!expected || createHash('sha256').update(data).digest('hex') !== expected) throw new SkillError('integrity_mismatch', 'Node distribution checksum mismatch.')
      if (WINDOWS) {
        const relative = `${name}/node.exe`
        const files = unzipSync(data, { filter: item => item.name === relative && item.originalSize <= MAX_TOOLCHAIN })
        if (!files[relative]) throw new SkillError('toolchain_missing', 'Node distribution has no interpreter.')
        await writeFile(path.join(directory, 'node.exe'), files[relative], { flag: 'wx' })
      } else {
        // Official POSIX Node tarballs link npm and npx; only the interpreter is used.
        // 官方 POSIX 归档含 npm 与 npx 链接，执行器只使用解释器。
        const { x } = await import('tar')
        const file = path.join(directory, 'node.tar.gz')
        await writeFile(file, data)
        await x({ file, cwd: directory, strip: 1, strict: true, filter: (filename, entry) => filename === `${name}/bin/node` && entry.type === 'File' })
        await rm(file)
        await chmod(path.join(directory, 'bin', 'node'), 0o755)
      }
    }, signal)
  }

  // Use the pinned pnpm module with the same Node executable as the skill.
  // 用与技能相同的 Node 执行固定版本的 pnpm 模块。
  async pnpm(signal, plan) {
    return this.prepare(`pnpm-${TOOLCHAIN.pnpm}`, 'bin/pnpm.mjs', async directory => {
      await extractTar(await registryArchive('pnpm', TOOLCHAIN.pnpm, null, signal, plan?.progress, plan, 'pnpm', lock.pnpm), directory, 'package')
    }, signal)
  }

  // Obtain the executable from a hash-verified, platform-specific uv wheel.
  // 从摘要已校验的平台专用 uv Wheel 提取可执行文件。
  async uv(signal, plan) {
    const binary = WINDOWS ? 'uv.exe' : 'uv'
    return this.prepare(`uv-${TOOLCHAIN.uv}`, binary, async directory => {
      const wheel = uvWheel()
      const bytes = await fromSource(plan, 'uv', signal, key => {
        const base = key === 'mirror' ? mirrors.pypi : 'https://files.pythonhosted.org'
        return download(new URL(base + wheel.path), MAX_TOOLCHAIN, signal,
          bytes => plan?.progress?.({ phase: 'download', ...bytes }))
      })
      if (createHash('sha256').update(bytes).digest('hex') !== wheel.sha256) throw new SkillError('integrity_mismatch', 'uv wheel checksum mismatch.')
      const extracted = unzipSync(bytes, { filter: item => item.name.endsWith(`.data/scripts/${binary}`) && item.originalSize <= MAX_TOOLCHAIN })
      const values = Object.values(extracted)
      if (values.length !== 1) throw new SkillError('toolchain_missing', 'uv wheel has no unique executable.')
      await writeFile(path.join(directory, binary), values[0], { mode: 0o755 })
    }, signal)
  }

  // Provision one CPython build through uv's managed Python catalog.
  // 通过 uv 托管目录准备一套 CPython。
  async python(signal, plan) {
    const uv = await this.uv(signal, plan)
    const directory = path.join(this.root, 'python')
    await mkdir(directory, { recursive: true })
    const environment = childEnvironment({
      HOME: this.root, USERPROFILE: this.root, UV_CACHE_DIR: path.join(this.root, 'uv-cache'),
      UV_PYTHON_INSTALL_DIR: directory, UV_NO_PROGRESS: '1',
    }, signal)
    return withLock(directory, async () => {
      const options = { cwd: directory, env: environment, signal }
      const request = `cpython@${TOOLCHAIN.python}`
      await fromSource(plan, 'python', signal, source => runCommand([uv, '--no-config', 'python', 'install', '--no-bin', request], {
        ...options, env: { ...environment, UV_HTTP_TIMEOUT: String(networkTimeout / 1000), UV_HTTP_RETRIES: '0',
          ...(source === 'mirror' ? { UV_PYTHON_INSTALL_MIRROR: mirrors.python } : {}) },
      }))
      const executable = await runCommand([uv, '--no-config', 'python', 'find', '--managed-python', request], options)
      if (!path.isAbsolute(executable) || !await exists(executable)) throw new SkillError('toolchain_missing', 'uv did not return a managed Python executable.')
      return executable
    })
  }
}
