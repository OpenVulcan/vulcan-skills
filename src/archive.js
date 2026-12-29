import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { x as unpack } from 'tar'
import { download, registries, MAX_PACKAGE_BYTES, MAX_PACKAGE_ENTRIES, parseJson, portablePath, SkillError } from './support.js'

// Validate extraction names and aggregate declared output sizes.
// 校验解包路径和归档所声明的总输出大小。
function extractionGuard(root) {
  const entries = new Set()
  let bytes = 0
  return (name, size) => {
    const clean = name.replace(/\/$/, '')
    if (clean === root) return false
    if (!clean.startsWith(`${root}/`)) throw new SkillError('invalid_package', `Archive entry outside ${root}: ${name}`)
    const relative = portablePath(clean.slice(root.length + 1))
    const key = relative.normalize('NFC').toLowerCase()
    bytes += size
    if (entries.has(key) || entries.size === MAX_PACKAGE_ENTRIES || bytes > MAX_PACKAGE_BYTES) {
      throw new SkillError('invalid_package', 'Archive contains a duplicate path or exceeds the extraction budget.')
    }
    entries.add(key)
    return true
  }
}

// Extract a regular-file tarball with a single named root.
// 解包只有普通文件和指定根目录的 tar 归档。
export async function extractTar(buffer, directory, root) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'vulcan-skills-tar-'))
  const file = path.join(scratch, 'package.tgz')
  const admit = extractionGuard(root)
  let invalid
  try {
    await writeFile(file, buffer)
    await unpack({
      file, cwd: directory, strip: 1, strict: true, noChmod: true,
      filter(name, entry) {
        if (invalid) return false
        try {
          if (!['Directory', 'File', 'OldFile'].includes(entry.type)) throw new SkillError('invalid_package', `Unsupported archive entry: ${entry.type}`)
          return admit(name, entry.size)
        } catch (error) {
          invalid = error
          return false
        }
      },
    })
    if (invalid) throw invalid
  } finally {
    await rm(scratch, { force: true, recursive: true })
  }
}

/**
 * Download the exact registry version and verify its published SHA-512 integrity.
 * 下载 Registry 中的精确版本并按发行记录校验 SHA-512。
 * @param {string} name Canonical npm package name.
 * @param {string} version Exact requested npm version.
 * @param {URL} registry Approved registry base.
 * @param {AbortSignal} [signal] Caller cancellation.
 * @param {(progress: object) => void} [progress] Archive download and integrity stages.
 * @returns {Promise<Buffer>} Verified package archive.
 */
export async function registryArchive(name, version, registry, signal, progress, plan, resource = 'skills', expected) {
  // Pin the first valid digest even if the transfer switches mirrors mid-archive.
  // 传输中途切换镜像时也沿用第一次有效的摘要。
  const pin = { integrity: expected }
  const read = source => readArchive(name, version, source, signal, progress, pin)
  return plan ? plan.run(resource, signal, key => read(new URL(registries[key]))) : read(registry ?? new URL(registries.npm))
}

async function readArchive(name, version, registry, signal, progress, pin) {
  const metadataUrl = new URL(`${encodeURIComponent(name)}/${encodeURIComponent(version)}`, registry)
  const metadata = parseJson((await download(metadataUrl, 4 * 1024 * 1024, signal)).toString('utf8'), metadataUrl.pathname)
  if (metadata.name !== name || metadata.version !== version || typeof metadata.dist?.tarball !== 'string' ||
    !/^sha512-[A-Za-z0-9+/]{86}==$/.test(metadata.dist.integrity)) {
    throw new SkillError('invalid_source', 'Registry must publish an exact version with SHA-512 integrity.')
  }
  const url = new URL(metadata.dist.tarball)
  pin.integrity ??= metadata.dist.integrity
  if (pin.integrity !== metadata.dist.integrity) throw new SkillError('integrity_mismatch', 'Package integrity differs between sources.')
  if (url.origin !== registry.origin || !url.pathname.startsWith(registry.pathname) || url.username || url.password) {
    throw new SkillError('invalid_source', 'Registry tarball leaves the configured registry.')
  }
  // npmmirror serves tarballs via one CDN hop. Derive the only acceptable destination locally.
  // 镜像归档只接受按包名与版本推导的一次 CDN 跳转。
  const filename = name.split('/').at(-1) + '-' + version + '.tgz'
  const cdn = registry.href === registries.mirror
    ? new URL('https://cdn.npmmirror.com/packages/' + name.replace('@', '%40') + '/' + version + '/' + filename)
    : undefined
  const buffer = await download(url, MAX_PACKAGE_BYTES, signal, progress === undefined
    ? undefined : bytes => { progress({ phase: 'download', ...bytes }) }, cdn)
  signal?.throwIfAborted()
  progress?.({ phase: 'verify' })
  const integrity = `sha512-${createHash('sha512').update(buffer).digest('base64')}`
  if (integrity !== metadata.dist.integrity) throw new SkillError('integrity_mismatch', 'Registry tarball does not match its SHA-512 integrity.')
  return buffer
}
