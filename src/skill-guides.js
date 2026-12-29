import { createHash } from 'node:crypto'
import path from 'node:path'
import { parse } from 'yaml'
import entries from './official.json' with { type: 'json' }

export const dispatcherName = 'vulcan_skills_call'
export const providerName = 'vulcan-skills'
export const guideModes = ['auto', 'always', 'manual']
// DSH gives packaged providers lower precedence than project and runtime guides.
// 遵循 DSH 的内置包顺序，优先使用项目和运行时的同名指引。
const bundledSkillRank = 600
const officialNames = new Map(entries.map(entry => [entry.id, entry.guideName]))
const hash = text => createHash('sha256').update(text).digest('hex')

// Keep the package protocol unchanged. Only opt-in guides have their front matter parsed.
// 不改技能包协议，仅解析主动声明注册策略的指引头部。
export function packageGuideMode(guide) {
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(guide)?.[1]
  if (!header || !/^vulcan-guide:/m.test(header)) return 'auto'
  const mode = parse(header, { maxAliasCount: 0 })?.['vulcan-guide']
  if (!guideModes.includes(mode)) throw new Error('Invalid vulcan-guide in SKILL.md.')
  return mode
}

export function registration(record, pkg, implicit) {
  const packageMode = pkg.manifest?.registration?.guideMode ?? packageGuideMode(pkg.guide)
  const mode = record.guideMode ?? 'default'
  if (mode !== 'default' && !guideModes.includes(mode)) throw new Error('Invalid guide preference.')
  const policy = mode === 'default' ? packageMode : mode
  // Never strand an implicit action. The stored preference resumes when the last one is explicit.
  // 隐式动作必须可发现。切回全部显式后恢复已保存的指引偏好。
  const modelInvocable = implicit || policy === 'always' || (policy === 'auto' && pkg.tools.size === 0)
  return { mode, packageMode, modelInvocable, required: implicit && policy === 'manual' }
}

export function legacyGuideName(id) {
  return 'vs-' + id.replaceAll('.', '-').slice(0, 48) + '-' + hash(id).slice(0, 10)
}

// Reserve legacy dispatcher aliases too, so another package cannot take over a saved call.
// 旧调用名也参与冲突检查，防止其他技能接管历史调用。
export function guideNames(ids) {
  const names = new Map()
  const aliases = new Map(ids.map(id => [id, legacyGuideName(id)]))
  const reserved = new Set([...aliases.values()].map(name => name.replace('--', '-')))
  const seen = new Set()
  for (const id of ids) {
    const name = officialNames.get(id) ?? 'vs-' + id.replaceAll('.', '-')
    if (seen.has(name)) reserved.add(name)
    seen.add(name)
    names.set(id, name)
  }
  for (const [id, name] of names) {
    if (name.length > 64 || reserved.has(name)) names.set(id, aliases.get(id).replace('--', '-'))
  }
  if (new Set(names.values()).size !== names.size) throw new Error('Duplicate skill guide name.')
  return names
}

export function makeGuide(name, record, pkg, hidden, modelInvocable, previous) {
  const actions = [...hidden.keys()].sort()
  const locator = hash(JSON.stringify([record.digest, name, modelInvocable, actions]))
  if (previous?.candidate.locator === locator) return previous
  // DSH compares only the name and normalized description. Keep the revision before truncation.
  // DSH 只比较名称与归一化摘要。版本放在前面，避免长描述截掉模式变化。
  const prefix = actions.length ? actions.length + ' implicit via ' + dispatcherName : 'guide'
  const description = modelInvocable ? '[' + locator.slice(0, 8) + ' · ' + prefix + '] ' + record.description : record.description
  const lines = [pkg.guide.trim()]
  if (hidden.size) {
    lines.push('Use ' + dispatcherName + ' with skill "' + name +
      '". For unknown parameters use operation "describe" once with actions (an array of needed IDs), a single action, or group (prefix before the first underscore). Reuse known schemas. Run one action at a time with operation "call", action and arguments. Use "list" alone only to refresh.')
    const groups = new Map()
    for (const [id, tool] of hidden) {
      const prefix = id.includes('_') ? id.split('_', 1)[0] : ''
      if (!groups.has(prefix)) groups.set(prefix, [])
      groups.get(prefix).push('- `' + id + '`: ' + tool.description)
    }
    for (const [prefix, items] of groups) {
      const heading = prefix && items.length > 1 ? '### ' + prefix + '\n' : ''
      lines.push(heading + items.join('\n'))
    }
  }
  const direct = [...pkg.tools].filter(([id]) => !hidden.has(id)).map(([, binding]) => '`' + binding.name + '`')
  if (direct.length) lines.push('Direct tools: ' + direct.join(', '))
  return {
    hidden, alias: legacyGuideName(record.id), description: record.description, content: lines.join('\n\n'),
    candidate: {
      name, description, path: path.join(pkg.root, 'SKILL.md'), locator, provider: providerName,
      source: providerName, rank: bundledSkillRank, invocation: { modelInvocable, userInvocable: true },
      resourceBase: { kind: 'directory', path: pkg.root },
    },
  }
}
