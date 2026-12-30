import { registries, SkillError } from './support.js'
import lock from './toolchain-lock.json' with { type: 'json' }

export const resources = Object.freeze(['skills', 'node', 'pnpm', 'npm', 'uv', 'python', 'pypi'])
export const mirrors = Object.freeze({
  node: 'https://cdn.npmmirror.com/binaries/node/',
  python: 'https://cdn.npmmirror.com/binaries/python-build-standalone',
  pypi: 'https://mirrors.aliyun.com/pypi',
})
const origins = ['npm', 'mirror']

// Only named, host-approved sources may be saved. Never accept repository URLs from a skill.
// 仅保存宿主认可的源名称，不从技能接收仓库地址。
export function downloadSettings(input = { preset: 'host', overrides: {}, automatic: true }) {
  const invalid = () => { throw new SkillError('invalid_source', 'Invalid download settings.') }
  if (!input || !['host', ...origins].includes(input.preset) || typeof input.automatic !== 'boolean'
    || !input.overrides || typeof input.overrides !== 'object' || Array.isArray(input.overrides)
    || Object.keys(input).some(k => !['preset','overrides','automatic'].includes(k))) invalid()
  const overrides = {}
  for (const [key, source] of Object.entries(input.overrides)) {
    if (!resources.includes(key) || !origins.includes(source)) invalid()
    overrides[key] = source
  }
  return { preset: input.preset, automatic: input.automatic, overrides }
}

// Retry only transport failures. A cancelled, invalid or tampered package must never change source.
// 只有传输失败才换源。取消操作、格式错误或校验失败都直接终止。
export function downloadPlan(settings, host, notify) {
  const { preset, automatic, overrides } = downloadSettings(settings)
  const base = preset === 'host' ? host : preset
  const current = new Map()
  function preferred(key) {
    const source = current.get(key) ?? overrides[key] ?? base
    if (!resources.includes(key) || !origins.includes(source)) {
      throw new SkillError('invalid_source', 'Select an approved download source for ' + key + '.')
    }
    return source
  }
  return {
    preferred,
    // Temporary failover does not change the package's configured origin.
    // 本次切源不改变技能归属的逻辑来源。
    origin: key => overrides[key] ?? base,
    progress: notify,
    async run(resource, signal, task) {
      const source = preferred(resource)
      signal?.throwIfAborted()
      if (resource !== 'skills') notify?.({ phase: 'prepare', resource, source })
      try {
        return await task(source)
      } catch (error) {
        signal?.throwIfAborted()
        if (!automatic || current.has(resource) || error.code !== 'network_unavailable') throw error
        const next = source === 'npm' ? 'mirror' : 'npm'
        current.set(resource, next)
        notify?.({ phase: 'switch', resource, from: source, to: next })
        signal?.throwIfAborted()
        return task(next)
      }
    },
  }
}

// Resolve the pinned uv wheel for the current platform.
// 解析当前平台所对应的固定版本 uv Wheel。
export function uvWheel() {
  const platform = process.platform
  const arch = process.arch
  const suffix = platform === 'win32'
    ? { x64: 'win_amd64', arm64: 'win_arm64' }[arch]
    : platform === 'darwin' ? arch === 'x64' ? 'x86_64' : arch === 'arm64' ? 'arm64' : undefined
    : platform === 'linux' ? { x64: 'x86_64', arm64: 'aarch64' }[arch] : undefined
  const found = suffix && lock.uv.find(item => {
    const name = item.path
    if (platform === 'win32') return name.endsWith(`-${suffix}.whl`)
    if (platform === 'darwin') return name.includes('macosx_') && name.endsWith(`_${suffix}.whl`)
    return name.includes('manylinux') && name.endsWith(`_${suffix}.whl`)
  })
  if (!found) throw new SkillError('unsupported_platform', 'No managed uv wheel for this platform.')
  return found
}

// Probe only on an explicit user request, with public, fixed paths and no skill or account identifiers.
// 只在用户主动测速时访问固定公开路径，不发送用户的技能名与账号信息。
export async function measureSources(signal) {
  const { node, pnpm, python } = lock.versions
  const host = { win32: 'pc-windows-msvc', darwin: 'apple-darwin', linux: 'unknown-linux-gnu' }[process.platform]
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64'
  const build = lock.pythonBuild
  const wheel = uvWheel()
  const targets = {
    skills: origins.map(key => registries[key] + 'vulcanskills-codekit/latest'),
    node: ['https://nodejs.org/dist/', mirrors.node].map(url => url + 'v' + node + '/SHASUMS256.txt'),
    pnpm: origins.map(key => registries[key] + 'pnpm/' + pnpm),
    npm: origins.map(key => registries[key] + 'semver/latest'),
    uv: ['https://files.pythonhosted.org', mirrors.pypi].map(url => url + wheel.path),
    python: ['https://releases.astral.sh/github/python-build-standalone/releases/download', mirrors.python]
      .map(url => `${url}/${build}/cpython-${python}%2B${build}-${arch}-${host}-install_only_stripped.tar.gz`),
    pypi: ['https://pypi.org/simple/pip/', mirrors.pypi + '/simple/pip/'],
  }
  async function measure(url) {
    const start = performance.now()
    try {
      const response = await fetch(url, { headers: { Range:'bytes=0-1023' }, redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) })
      const reader = response.body?.getReader()
      try {
        if (!response.ok || !(await reader?.read())?.value?.length) return null
        return Math.max(1, Math.round(performance.now() - start))
      } finally { await reader?.cancel().catch(() => {}) }
    } catch { signal.throwIfAborted(); return null }
  }
  return Object.fromEntries(await Promise.all(resources.map(async key =>
    [key, Object.fromEntries(await Promise.all(origins.map(async (source, i) => [source, await measure(targets[key][i])])))])))
}
