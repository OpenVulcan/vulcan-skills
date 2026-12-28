import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'
import { packageFile, parseJson } from './support.js'
import { extractTar } from './archive.js'
import { compatibilityHeader } from './native-manifest.js'
import { target } from './platform.mjs'

const check = (ok, message) => { if (!ok) throw new Error(message) }
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const json = async (root, file) => parseJson(await readFile(await packageFile(root, file), 'utf8'), file)

// Only unpack the active platform. Both archives pass the same path, type and size checks.
// 仅释放本平台，内外两层均使用相同的路径、文件类型和大小校验。
export async function nativeResources(root, entry, manifest, release) {
  const metadata = await json(root, 'package.json')
  const index = await json(root, 'native/index.json')
  const summary = compatibilityHeader(manifest)
  const { platforms } = summary
  check(metadata.name === entry.package && metadata.version === manifest.version &&
    isDeepStrictEqual(metadata.vulcanSkills, summary), 'Native npm metadata does not match the skill manifest.')
  check(index?.platforms && Object.keys(index.platforms).length === platforms.length &&
    platforms.every(key => /^[0-9a-f]{64}$/.test(index.platforms[key])), 'Native resource index does not match platforms.')
  const base = 'native/' + target + '/'
  if (release) {
    check(isDeepStrictEqual(release.vulcanSkills, summary), 'Native compatibility metadata changed after approval.')
    const expected = ['index.json', ...platforms.map(key => key + '.tgz')].sort()
    check(isDeepStrictEqual((await readdir(path.join(root, 'native'))).sort(), expected), 'Unexpected platform resources.')
    const directory = path.join(root, 'native', target)
    await mkdir(directory)
    for (const system of platforms) {
      const file = await packageFile(root, 'native/' + system + '.tgz')
      const bytes = await readFile(file)
      check(digest(bytes) === index.platforms[system], 'Native platform checksum mismatch: ' + system)
      if (system === target) await extractTar(bytes, directory, 'payload')
      await unlink(file)
    }
  }
  const native = await json(root, base + 'native.json')
  check(native.target === target, 'Native payload target mismatch.')
  const suffix = process.platform === 'win32' ? '.exe' : ''
  if (entry.driver === 'process-v1') return { executable: await packageFile(root, base + 'skill' + suffix) }
  const file = { win32: 'vulcan_codekit_ffi.dll', darwin: 'libvulcan_codekit_ffi.dylib', linux: 'libvulcan_codekit_ffi.so' }[process.platform]
  check(typeof index.ffiVersion === 'string' && semver.valid(index.ffiVersion) === index.ffiVersion &&
    native.ffiVersion === index.ffiVersion && native.file === file && native.ripgrep === 'rg' + suffix,
  'Native library metadata mismatch.')
  const library = await packageFile(root, base + file)
  const executable = await packageFile(root, base + native.ripgrep)
  check(digest(await readFile(library)) === native.sha256 && digest(await readFile(executable)) === native.rgHash,
    'Native binary checksum mismatch.')
  await packageFile(root, base + 'bindings/koffi/src/koffi/index.mjs')
  await packageFile(root, base + 'bindings/koffi/src/koffi/src/static.js')
  const binding = base + 'bindings/@koromix/koffi-' + process.platform + '-' + process.arch
  await packageFile(root, binding + '/index.js')
  const files = await readdir(path.join(root, binding), { recursive: true })
  check(files.some(file => path.basename(file) === 'koffi.node'), 'Missing platform-specific Koffi binding.')
  for (const file of ['src/patch.mjs', 'src/search.mjs', 'src/platform.mjs']) await packageFile(root, file)
  const { extensions, languages, ignored } = await json(root, 'languages.json')
  check(extensions && Object.keys(extensions).length && Array.isArray(languages) && Array.isArray(ignored),
    'Invalid CodeKit language configuration.')
  for (const rule of new Set([...Object.values(extensions), ...languages])) {
    check(typeof rule === 'string' && /^[a-z0-9_-]+\.yml$/.test(rule), 'Invalid CodeKit rule name.')
    await packageFile(root, 'rules/' + rule)
  }
  return { executable, worker: await packageFile(root, 'src/worker.mjs'), ffiVersion: native.ffiVersion }
}
