import semver from 'semver'
import runtimePackage from '../package.json' with { type: 'json' }
import { checkProtocol, isPackageIdentity } from './manifest.js'
import { SkillError } from './support.js'
import { guideModes } from './skill-guides.js'
import { target } from './platform.mjs'

// Manifest readers and runtime implementations evolve independently. Only advertise shipped versions.
// 清单解析与运行协议独立演进。只列出宿主已实现的具体版本。
export const host = {
  readers: ['0.1.0'],
  version: runtimePackage.version,
  protocols: [1],
  drivers: new Map([['codekit-v1', ['workspace', 'search', 'guarded-patch']], ['process-v1', ['workspace']]]),
}

const requireValue = (ok, reason) => { if (!ok) throw new SkillError('invalid_manifest', reason) }
const unique = list => Array.isArray(list) && new Set(list).size === list.length
// Each skill speaks one wire revision. A later host may retire any revision, including a middle one.
// 每个技能声明实际使用的协议。宿主可停止支持任意一个版本，包括中间版本。
export function requireProtocol(protocol, runtime = host) {
  requireValue(Number.isSafeInteger(protocol) && protocol > 0, 'Expected a positive native protocol revision.')
  if (!runtime.protocols.includes(protocol)) throw new SkillError('incompatible_protocol',
    'Skill uses native protocol ' + protocol + '. VulcanSkills ' + runtime.version +
    ' supports ' + runtime.protocols.join(', ') + '.')
  return protocol
}

function checkEngine(engines, runtime) {
  fields(engines, ['vulcanSkills'], 'native engine')
  const rule = engines.vulcanSkills
  const minimum = typeof rule === 'string' && rule.startsWith('>=') ? rule.slice(2) : ''
  requireValue(/^\d+\.\d+\.\d+$/.test(minimum) && semver.valid(minimum) === minimum,
    'Expected a minimum VulcanSkills version of the form >=X.Y.Z.')
  if (!semver.valid(runtime.version) || semver.lt(runtime.version, minimum)) {
    throw new SkillError('incompatible_runtime',
      'Skill requires VulcanSkills ' + rule + '. Installed runtime: ' + runtime.version + '.')
  }
}

function fields(value, allowed, label) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key)), 'Invalid or unknown ' + label + ' field.')
}

const header = ['id', 'format', 'manifestVersion', 'protocol', 'engines', 'driver', 'requires', 'platforms']
export function compatibilityHeader(manifest) {
  return Object.fromEntries(header.map(key => [key, manifest[key]]))
}

export function checkCompatibility(meta, entry, runtime = host, system = target) {
  if (entry.host) {
    fields(meta, ['format', 'id', 'host', 'protocol'], 'host package')
    requireValue(meta.format === 'openvulcan.script' && meta.id === entry.id && meta.host === entry.host,
      'Wrong host package identity.')
    checkProtocol(meta.protocol, true)
    if (!entry.targets.includes(system)) throw new SkillError('unsupported_platform', 'Skill is unavailable for ' + system + '.')
    return meta.protocol
  }
  requireValue(meta?.format === 'openvulcan.native' && meta.id === entry.id, 'Wrong native package identity.')
  if (!runtime.readers.includes(meta.manifestVersion)) throw new SkillError('unsupported_manifest',
    'Unsupported native manifest ' + meta.manifestVersion + '. Host reads ' + runtime.readers.join(', ') + '.')
  checkEngine(meta.engines, runtime)
  const selected = requireProtocol(meta.protocol, runtime)
  const offered = runtime.drivers.get(meta.driver)
  requireValue(offered && meta.driver === entry.driver, 'Unsupported native driver.')
  requireValue(unique(meta.requires) && meta.requires.every(key => typeof key === 'string'), 'Invalid capability list.')
  const missing = meta.requires.filter(key => !offered.includes(key))
  if (missing.length) throw new SkillError('unsupported_capability', 'Unavailable native capabilities: ' + missing.join(', '))
  requireValue(unique(meta.platforms) && meta.platforms.every(key => entry.targets.includes(key)), 'Invalid native platforms.')
  if (!entry.targets.includes(system) || !meta.platforms.includes(system)) {
    throw new SkillError('unsupported_platform', 'Skill is unavailable for ' + system + '.')
  }
  return selected
}

export function validateManifest(manifest, entry, version) {
  const selected = checkCompatibility(manifest, entry)
  fields(manifest, [...header, 'name', 'description', 'version', 'registration', 'tools'], 'native manifest')
  requireValue(isPackageIdentity(entry.id, version) && manifest.version === version && manifest.name === entry.name
    && typeof manifest.description === 'string' && manifest.description.trim(), 'Native package metadata mismatch.')
  const reg = manifest.registration
  fields(reg, ['name', 'prefix', 'guide', 'guideMode', 'invocation'], 'registration')
  requireValue(reg.prefix === entry.prefix && reg.name === entry.guideName, 'Unapproved native registration name.')
  requireValue((reg.guide === undefined && reg.guideMode === undefined) ||
    (reg.guide === 'SKILL.md' && guideModes.includes(reg.guideMode)), 'Invalid native guide registration.')
  requireValue(validMode(reg.invocation, reg.guide), 'Invalid default invocation mode.')
  return { selected, tools: validateTools(manifest, reg), guide: reg.guide }
}

const validMode = (mode, guide) => mode === 'explicit' || (mode === 'implicit' && guide === 'SKILL.md')

export function validateTools(manifest, reg) {
  requireValue(Array.isArray(manifest.tools) && manifest.tools.length > 0 && manifest.tools.length <= 128,
    'Invalid native tool count.')
  const names = new Set()
  return manifest.tools.map(tool => {
    fields(tool, ['id', 'description', 'parameters', 'invocation'], 'tool')
    const invocation = Object.hasOwn(tool, 'invocation') ? tool.invocation : reg.invocation
    requireValue(typeof tool.id === 'string' && /^[a-z][a-z0-9_]*$/.test(tool.id)
      && (reg.prefix + tool.id).length <= 64 && !names.has(tool.id) && validMode(invocation, reg.guide)
      && typeof tool.description === 'string' && tool.description.trim() && tool.parameters?.type === 'object',
    'Invalid native tool declaration.')
    names.add(tool.id)
    return { ...tool, invocation }
  })
}
