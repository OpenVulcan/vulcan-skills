import path from 'node:path'
import semver from 'semver'
import { isPackageIdentity } from './manifest.js'
import { SkillError } from './support.js'

/**
 * Validate exact Host-owned package declarations before scheduling any installs.
 * 在安排安装前校验宿主配置中的精确技能声明。
 * @param {unknown} input Configured system skill list.
 * @returns {{id: string, version: string, source: string}[]} Detached, validated declarations.
 */
function declarations(input) {
  if (!Array.isArray(input)) throw new SkillError('invalid_system_skills', 'systemSkills must be an array.')
  const ids = new Set()
  return input.map(entry => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).length !== 3
      || !Object.hasOwn(entry, 'id') || !Object.hasOwn(entry, 'version') || !Object.hasOwn(entry, 'source')
      || !isPackageIdentity(entry.id, entry.version)
      || typeof entry.source !== 'string'
      || (!path.isAbsolute(entry.source) && (!entry.source.startsWith('npm:') || !entry.source.endsWith(`@${entry.version}`)))
      || ids.has(entry.id)) {
      throw new SkillError('invalid_system_skills', 'Each system skill needs a unique ID, exact version, and matching npm locator or absolute package path.')
    }
    ids.add(entry.id)
    return { id: entry.id, version: entry.version, source: entry.source }
  })
}

/**
 * Build an observable reconciliation that can run after the Host has started.
 * 构建可在宿主启动后执行、可订阅的技能补齐任务。
 * @param {import('./store.js').SkillStore} store Installed package authority.
 * @param {unknown} input Optional configuration list of pinned packages.
 * @param {(error: unknown) => void} [onObserverError] Reports a broken subscription without interrupting installation.
 * @returns The state source and controls for this one Host lifetime.
 */
export function createSystemSkillStartup(store, input = [], onObserverError, downloads) {
  const configured = declarations(input)
  const lifetime = new AbortController()
  const signal = lifetime.signal
  const readers = new Set()
  const rows = configured.map(({ id, version }) => Object.freeze({ id, version, status: 'pending' }))
  let snapshot = Object.freeze({ revision: 0, skills: Object.freeze([...rows]) })
  let run

  /**
   * Publish a detached view containing only display information.
   * 发布仅含显示信息的独立快照。
   * @param {number} index Configured row position resolved at construction.
   * @param {object} state New status and stage facts.
   */
  function publish(index, state) {
    const { id, version } = configured[index]
    rows[index] = Object.freeze({ id, version, ...state })
    snapshot = Object.freeze({ revision: snapshot.revision + 1, skills: Object.freeze([...rows]) })
    for (const notify of readers) {
      try {
        notify()
      } catch (error) {
        readers.delete(notify)
        onObserverError?.(error)
      }
    }
  }

  /**
   * Verify a current installation without reinstalling same or newer packages.
   * 校验已有安装并复用相同或更高版本的技能。
   * @param {{id: string, version: string}} skill Configured minimum package identity.
   * @returns Committed installed record, or undefined when reconciliation is needed.
   */
  async function current(skill) {
    const { skills } = await store.state()
    const installed = Object.hasOwn(skills, skill.id) ? skills[skill.id] : undefined
    if (installed === undefined || semver.lt(installed.version, skill.version)) return undefined
    await store.open(installed)
    return installed
  }

  /**
   * Run each reconciliation once and leave other packages available when one fails.
   * 每个技能补齐一次，单项失败时继续处理其他技能。
   */
  async function reconcile() {
    for (const [index, skill] of configured.entries()) {
      if (signal.aborted) return
      try {
        let installed = await current(skill)
        if (installed === undefined) {
          try {
            const plan = skill.source.startsWith('npm:') ? await downloads?.(await store.state()) : undefined
            const selected = plan ? store.forRegistry(plan.preferred('skills')) : store
            installed = await selected.install(skill.source, plan ? selected.registry.href : undefined, {
              plan,
              expected: skill,
              signal,
              onProgress({ packageName, ...progress }) { publish(index, { status: 'installing', packageName, ...progress }) },
            })
          } catch (error) {
            // Another process may finish a newer installation while this process waits for the catalog lock.
            // 当前进程等待目录锁期间，其他进程可能已安装了更高版本。
            if (signal.aborted || !(error instanceof SkillError) || error.code !== 'version_mismatch') throw error
            installed = await current(skill)
            if (installed === undefined) throw error
          }
        }
        if (!signal.aborted) publish(index, { status: 'ready', installedVersion: installed.version, enabled: installed.enabled })
      } catch (error) {
        if (!signal.aborted) publish(index, { status: 'failed', errorCode: error instanceof SkillError ? error.code : 'install_failed' })
      }
    }
  }

  return {
    /** Latest immutable settings-safe snapshot.
     * 最新的不可变设置快照。
     */
    getSnapshot: () => snapshot,
    /** Subscribe until the returned disposer is called.
     * 订阅更新，直到调用返回的注销函数。
     * @param {() => void} notify Listener for revision changes.
     * @returns {() => void} Disposer for this registration.
     */
    subscribe(notify) {
      readers.add(notify)
      return () => { readers.delete(notify) }
    },
    /** Start the work once for this Host lifetime.
     * 在本次宿主生命周期内只启动一次任务。
     * @returns {Promise<void>} Reconciliation completion.
     */
    start() { return run ??= reconcile() },
    /** Stop further publication and await the active download's cleanup.
     * 停止后续发布，并等待活动下载完成清理。
     * @returns {Promise<void>} Completion of active cleanup.
     */
    async close() {
      lifetime.abort(new SkillError('cancelled', 'System skill startup cancelled.'))
      readers.clear()
      await run
    },
  }
}
