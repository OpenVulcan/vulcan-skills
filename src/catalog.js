import { guideNames, makeGuide, registration } from './skill-guides.js'
import { toolMode } from './store.js'
import { SkillError } from './support.js'
import { skillIcon } from './icons.js'

// Compute one consistent view for management, guides and callable tools before changing the host.
// 在变更宿主注册前，为管理页、指引和可调用工具计算同一份快照。
export async function catalogSnapshot(store, { define, occupied, guides = new Map() }) {
  const nextGuides = new Map()
  const nextTools = new Map()
  const rows = []
  const pending = []
  const state = await store.state()
  for (const record of Object.values(state.skills)) {
    const { id, version, description, enabled, source } = record
    const row = { id, name: record.name, version, description, enabled, tools: [], official: source.kind === 'official',
      source: source.kind === 'local' ? source.path : source.kind === 'official' ? source.target : 'npm:' + source.name + '@' + source.version }
    rows.push(row)
    let pkg
    try {
      pkg = await store.open(record)
      row.icon = await skillIcon(pkg.root)
    } catch (error) {
      row.error = error.message
      continue
    }
    const hidden = new Map()
    const modes = [...pkg.tools.values()].map(binding => ({ binding, mode: toolMode(record, binding.tool) }))
    if (pkg.guide !== undefined) {
      try {
        row.registration = registration(record, pkg, modes.some(({ mode }) => mode === 'implicit'))
      } catch (error) {
        row.error = error.message
        continue
      }
      pending.push({ row, record, pkg, hidden })
    }
    for (const { binding, mode } of modes) {
      const { id, runtime: language, description } = binding.tool
      row.tools.push({ id, name: binding.name, description, runtime: language,
        host: pkg.manifest.runtimes?.[language]?.host,
        mode: Object.hasOwn(record.modes, id) ? record.modes[id] : 'default', effective: mode })
      if (!enabled) continue
      const tool = define(record, binding, mode)
      if (mode === 'implicit') hidden.set(id, tool)
      else {
        if (nextTools.has(tool.name) || occupied(tool.name)) {
          throw new SkillError('duplicate_tool', 'Tool name already owned: ' + tool.name)
        }
        nextTools.set(tool.name, { digest: record.digest, tool })
      }
    }
  }
  const names = guideNames(pending.map(({ record }) => record.id))
  for (const { row, record, pkg, hidden } of pending) {
    row.guide = names.get(record.id)
    if (record.enabled) nextGuides.set(row.guide,
      makeGuide(row.guide, record, pkg, hidden, row.registration.modelInvocable, guides.get(row.guide)))
  }
  return { rows, nextGuides, nextTools }
}
