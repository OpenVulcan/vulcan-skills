import { readFile } from 'node:fs/promises'
import Ajv2020 from 'ajv/dist/2020.js'
import semver from 'semver'
import { createHash } from 'node:crypto'
import { packageFile, parseJson, SkillError } from './support.js'
import legacySchema from '../schemas/1.0.0/vulcan-skill.schema.json' with { type: 'json' }
import schema from '../schemas/1.1.0/vulcan-skill.schema.json' with { type: 'json' }

const ajv = new Ajv2020({ strict: true, allErrors: true })
const hostProtocol = '1.1.0'
const validators = new Map([[hostProtocol, ajv.compile(schema)], ['1.0.0', ajv.compile(legacySchema)]])
const packageId = new RegExp(schema.properties.id.pattern, 'u')
const packageVersion = new RegExp(schema.properties.version.pattern, 'u')

/**
 * Test an exact system package identity against the package protocol's schema.
 * 按技能包协议 Schema 校验精确的系统技能标识和版本。
 * @param {unknown} id Package identifier.
 * @param {unknown} version Exact package version.
 * @returns {boolean} Whether both fields use their canonical wire forms.
 */
export function isPackageIdentity(id, version) {
  return typeof id === 'string' && packageId.test(id)
    && typeof version === 'string' && packageVersion.test(version) && semver.valid(version) !== null
}
// Keep projected model tool names stable even when a tool is renamed for presentation.
// 在界面显示名称变化时保持模型接收的工具名稳定。
export function publicToolName(skillId, toolId) {
  const slug = `vs_${skillId.replaceAll(/[^a-z0-9]/g, '_')}_${toolId}`
  const suffix = createHash('sha256').update(JSON.stringify([skillId, toolId])).digest('hex').slice(0, 12)
  return `${slug.slice(0, 51)}_${suffix}`
}

// Check protocol admission before reading tool entries or preparing dependencies.
// 在读取工具入口或准备依赖之前检查协议兼容性。
export function checkProtocol(protocol, hosted = false) {
  if (typeof protocol !== 'string') throw new SkillError('invalid_manifest', 'Expected a package protocol range.')
  const ranges = protocol.split(' || ')
  for (const range of ranges) {
    const endpoints = /^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/.exec(range)
    if (!endpoints || endpoints[0] !== range || !semver.valid(endpoints[1]) || !semver.valid(endpoints[2]) ||
      !semver.lt(endpoints[1], endpoints[2]) || semver.gt(endpoints[2], `${semver.major(endpoints[1]) + 1}.0.0`)) {
      throw new SkillError('invalid_manifest', 'Protocol ranges must be bounded intervals within one major version.')
    }
    if (hosted && semver.lt(endpoints[1], hostProtocol)) {
      throw new SkillError('invalid_manifest', 'Host runtimes require package protocol ' + hostProtocol + ' or later.')
    }
  }
  for (const version of validators.keys()) {
    if (ranges.some(range => semver.satisfies(version, range))) return version
  }
  throw new SkillError('protocol_unsupported', 'Unsupported package protocol: ' + protocol)
}

// Read, compile and validate one tool schema independently of all other tools.
// 独立读取、编译并校验一个工具的 Schema。
async function loadSchema(root, relative, input) {
  const value = parseJson(await readFile(await packageFile(root, relative), 'utf8'), relative)
  if (input && value?.type !== 'object') throw new SkillError('invalid_schema', `Input schema ${relative} must have an object root.`)
  try {
    return { value, validate: new Ajv2020({ strict: false, allErrors: true }).compile(value) }
  } catch (error) {
    throw new SkillError('invalid_schema', `Cannot compile ${relative}: ${error.message}`, { cause: error })
  }
}

// Resolve one immutable package and validate all declared files before registration.
// 解析不可变技能包并在注册前校验全部声明文件。
export async function loadPackage(root) {
  const manifest = parseJson(await readFile(await packageFile(root, 'vulcan-skill.json'), 'utf8'), 'vulcan-skill.json')
  if (!manifest || !isPackageIdentity(manifest.id, manifest.version)) {
    throw new SkillError('invalid_manifest', 'Expected a package id and version.')
  }
  const hosted = Object.values(manifest.runtimes ?? {}).some(runtime => runtime?.dependencies === 'host')
  const protocol = checkProtocol(manifest.protocol, hosted)
  const schemaValidator = validators.get(protocol)
  if (!schemaValidator(manifest)) {
    throw new SkillError('invalid_manifest', schemaValidator.errors.map(item => `${item.instancePath || '/'} ${item.message}`).join('; '))
  }
  const guide = manifest.guide ? await readFile(await packageFile(root, manifest.guide), 'utf8') : undefined
  if (guide !== undefined && !guide.trim()) throw new SkillError('invalid_manifest', 'SKILL.md is empty.')
  const tools = new Map()
  const languages = new Set()
  for (const tool of manifest.tools ?? []) {
    if (tools.has(tool.id)) throw new SkillError('duplicate_tool', `Duplicate tool id: ${tool.id}`)
    await packageFile(root, tool.entry)
    const input = await loadSchema(root, tool.inputSchema, true)
    const output = tool.outputSchema ? await loadSchema(root, tool.outputSchema, false) : undefined
    tools.set(tool.id, { tool, input, output, name: publicToolName(manifest.id, tool.id) })
    languages.add(tool.runtime)
  }
  for (const [language, declaration] of Object.entries(manifest.runtimes ?? {})) {
    if (!languages.has(language)) throw new SkillError('invalid_manifest', `Runtime ${language} has no tools.`)
    if (declaration.dependencies === 'host') {
      for (const [name, range] of Object.entries(declaration.packages ?? {})) {
        if (!range.trim() || !semver.validRange(range)) throw new SkillError('invalid_manifest', 'Invalid host package range: ' + name)
      }
    }
    if (declaration.dependencies === 'locked') {
      const filenames = language === 'node' ? ['node/package.json', 'node/pnpm-lock.yaml'] : ['python/pyproject.toml', 'python/uv.lock']
      for (const file of filenames) await packageFile(root, file)
    }
  }
  return { manifest, guide, tools, protocol }
}
