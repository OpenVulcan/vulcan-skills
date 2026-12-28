import { lstat, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

export async function sourceOf(source, home) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('Missing skill source.')
  if (source.startsWith('npm:')) return source
  if (!path.isAbsolute(source)) throw new Error('Expected an absolute host path or npm:<name>@<version>.')
  const file = await realpath(source)
  if ((await stat(file)).isDirectory()) {
    // Never copy a parent containing the destination, or an arbitrary folder without a manifest.
    // 拒绝包含安装目标的上级目录，复制前先确认目录存在技能清单。
    const relative = path.relative(file, await realpath(home))
    if ((!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)) ||
        !(await lstat(path.join(file, 'vulcan-skill.json'))).isFile()) throw new Error('Expected a prepared VulcanSkills directory.')
  }
  return file
}

// Commit a package-wide choice in one catalog write. Preserve the per-tool storage format.
// 一次发布整包设置，沿用原有的逐工具存储格式。
export function setPackageMode(store, id, mode) {
  if (!['default', 'explicit', 'implicit'].includes(mode)) throw new Error('Invalid tool mode.')
  return store.mutate(async state => {
    const record = store.find(state, id)
    const { guide, tools } = await store.open(record)
    if (mode === 'implicit' && guide === undefined) throw new Error('Implicit tools require SKILL.md.')
    record.modes = mode === 'default' ? {} : Object.fromEntries([...tools.keys()].map(key => [key, mode]))
  })
}
