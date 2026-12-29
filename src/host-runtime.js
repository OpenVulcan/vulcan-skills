import path from 'node:path'
import semver from 'semver'
import { SkillError } from './support.js'

// Only the embedding application may choose an executable. A host requirement
// must never trigger a managed installation or use the system PATH.
// 解释器只能由宿主指定。要求宿主环境时不得触发托管安装或搜索系统 PATH。
export async function resolveHostEnvironment(pkg, language, resolve, signal) {
  const { host, packages = {} } = pkg.manifest.runtimes[language]
  const fail = reason => { throw new SkillError('host_runtime_unavailable', host + ' ' + language + ': ' + reason) }
  if (!resolve) fail('this skill requires an attached host runtime')
  const result = await resolve({ host, language, signal })
  signal.throwIfAborted()
  if (result?.host !== host || typeof result.interpreter !== 'string' || !path.isAbsolute(result.interpreter)) {
    fail('missing or invalid host executable')
  }
  for (const [name, range] of Object.entries(packages)) {
    const version = result.packages?.[name]
    if (!semver.valid(version) || !semver.satisfies(version, range)) fail('requires ' + name + ' ' + range)
  }
  return { interpreter: result.interpreter, root: pkg.root, revision: result.revision ?? result.packages }
}
