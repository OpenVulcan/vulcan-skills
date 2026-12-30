import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { c as pack } from 'tar'
import { downloadPlan } from '../src/downloads.js'
import { SkillRuntime } from '../src/runtime.js'
import { createSystemSkillStartup } from '../src/startup.js'
import { SkillStore, toolMode } from '../src/store.js'

// Construct a real mixed-language package in an isolated test directory.
// 在隔离测试目录内创建真实的多语言技能包。
async function fixture(t, beforeCleanup = async () => {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'vulcan-skills-v1-'))
  t.after(async () => {
    await beforeCleanup()
    await rm(root, { recursive: true, force: true })
  })
  const source = path.join(root, 'package')
  await Promise.all(['node/dist', 'python', 'schemas'].map(directory => mkdir(path.join(source, directory), { recursive: true })))
  const manifest = {
    id: 'test.echo', version: '1.0.0', protocol: '>=1.0.0 <2.0.0', name: 'Echo', description: 'Test worker routing.',
    guide: 'SKILL.md', runtimes: { node: { dependencies: 'none' }, python: { dependencies: 'none' } },
    tools: [
      { id: 'echo', description: 'Echo from Node.', runtime: 'node', entry: 'node/dist/echo.mjs', export: 'run',
        invocation: 'explicit', inputSchema: 'schemas/input.json', outputSchema: 'schemas/output.json' },
      { id: 'echo_python', description: 'Echo from Python.', runtime: 'python', entry: 'python/echo.py', export: 'run',
        invocation: 'implicit', inputSchema: 'schemas/input.json', outputSchema: 'schemas/output.json' },
    ],
  }
  await Promise.all(Object.entries({
    'vulcan-skill.json': JSON.stringify(manifest),
    'SKILL.md': '# Echo\n\nReturns the supplied value.',
    'schemas/input.json': JSON.stringify({ type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false }),
    'schemas/output.json': JSON.stringify({ type: 'object', properties: { text: { type: 'string' }, calls: { type: 'integer' } }, required: ['text', 'calls'] }),
    'node/dist/echo.mjs': 'import { writeSync } from "node:fs"; let calls = 0; export function run(args) { writeSync(1, "\\r\\nlauncher log\\n"); return { text: args.text, calls: ++calls }; }',
    'python/echo.py': 'calls = 0\ndef run(args, context):\n    global calls\n    calls += 1\n    print("skill log")\n    return {"text": args["text"], "calls": calls}\n',
  }).map(([file, body]) => writeFile(path.join(source, file), body)))
  return { manifest, source, root, store: new SkillStore(path.join(root, 'home')) }
}

test('management keeps invocation settings and rejects off-protocol or rewritten packages', async t => {
  const { source, manifest, store } = await fixture(t)
  const installed = await store.install(source)
  assert.equal(installed.enabled, true)
  assert.equal(toolMode(installed, manifest.tools[1]), 'implicit')
  assert.equal(toolMode(await store.setMode(manifest.id, 'echo', 'implicit'), manifest.tools[0]), 'implicit')
  assert.equal((await store.setEnabled(manifest.id, false)).enabled, false)
  assert.equal((await store.setEnabled(manifest.id, true)).enabled, true)
  await writeFile(path.join(source, 'SKILL.md'), 'A rewritten version.')
  await assert.rejects(store.install(source), { code: 'version_conflict' })
  await writeFile(path.join(source, 'vulcan-skill.json'), JSON.stringify({ ...manifest, protocol: '>=2.0.0 <3.0.0' }))
  await assert.rejects(store.install(source), { code: 'protocol_unsupported' })
  await store.uninstall(manifest.id)
  assert.deepEqual((await store.state()).skills, {})
})

test('failover keeps the configured registry and permits recovery of identical legacy installs', async t => {
  const { source, root, store } = await fixture(t)
  const archive = path.join(root, 'sample.tgz')
  await pack({ cwd: root, file: archive, gzip: true }, [path.basename(source)])
  const bytes = await readFile(archive)
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  let offline = true
  t.mock.method(globalThis, 'fetch', async url => {
    if (offline && url.hostname === 'registry.npmjs.org') return new Response(null, { status: 503 })
    return url.pathname.endsWith('.tgz') ? new Response(bytes) : Response.json({
      name: '@test/echo', version: '1.0.0', dist: { integrity, tarball: url.origin + '/echo.tgz' },
    })
  })
  const install = () => store.install('npm:@test/echo@1.0.0', undefined, { plan: downloadPlan(undefined, 'npm') })
  const item = await install()
  assert.equal(item.source.registry, 'https://registry.npmjs.org/')
  offline = false
  assert.equal((await install()).digest, item.digest)
  await store.mutate(state => { state.skills[item.id].source.registry = 'https://registry.npmmirror.com/' })
  assert.deepEqual((await install()).source, item.source)
  await store.mutate(state => { state.skills[item.id].source.registry = 'https://custom.invalid/' })
  await assert.rejects(install(), { code: 'source_mismatch' })
})

test('a cancelled commit removes only a newly staged generation', async t => {
  const { store, root } = await fixture(t)
  const dest = path.join(root, 'published')
  for (const referenced of [false, true]) {
    const stage = path.join(root, 'stage-' + referenced)
    await mkdir(stage)
    const controller = new AbortController()
    await assert.rejects(store.mutate(async (_, publish) => {
      await publish(stage, dest, referenced)
      controller.abort()
    }, controller.signal), { name: 'AbortError' })
    if (referenced) await rm(dest, { recursive: true })
    else await rm(stage, { recursive: true })
  }
  assert.deepEqual((await store.state()).skills, {})
})

test('npm registry installs a pinned SHA-512 package from a configured source', async t => {
  const { source, root, store } = await fixture(t)
  const archive = path.join(root, 'sample.tgz')
  await pack({ cwd: root, file: archive, gzip: true }, [path.basename(source)])
  const bytes = await readFile(archive)
  let corrupt = false
  const server = createServer((request, response) => {
    if (request.url === '/%40test%2Fecho/1.0.0') {
      response.end(JSON.stringify({ name: '@test/echo', version: '1.0.0', dist: {
        integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'),
        tarball: `http://127.0.0.1:${server.address().port}/test-echo.tgz`,
      } }))
    } else {
      response.end(corrupt ? Buffer.concat([bytes, Buffer.from('bad')]) : bytes)
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const registry = `http://127.0.0.1:${server.address().port}`
  await store.setRegistry(registry)
  assert.equal((await store.install('npm:@test/echo@1.0.0')).id, 'test.echo')
  corrupt = true
  await assert.rejects(store.install('npm:@test/echo@1.0.0'), { code: 'integrity_mismatch' })
  await assert.rejects(store.install('npm:@test/echo@latest'), { code: 'invalid_source' })
})

test('installation reports real bytes, unknown totals, and cancellation without publication', async t => {
  const { source, root, store } = await fixture(t)
  const archive = path.join(root, 'progress.tgz')
  await pack({ cwd: root, file: archive, gzip: true }, [path.basename(source)])
  const bytes = await readFile(archive)
  const encoded = gzipSync(bytes)
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  let responseKind = 'fixed'
  const server = createServer((request, response) => {
    if (request.url === '/%40test%2Fecho/1.0.0') {
      response.end(JSON.stringify({ name: '@test/echo', version: '1.0.0', dist: { integrity, tarball: new URL('progress.tgz', registry) } }))
      return
    }
    if (responseKind === 'encoded') {
      response.writeHead(200, { 'content-encoding': 'gzip', 'content-length': encoded.byteLength })
      response.end(encoded)
      return
    }
    if (responseKind === 'fixed') response.setHeader('content-length', bytes.byteLength)
    const part = Math.floor(bytes.byteLength / 2)
    response.write(bytes.subarray(0, part))
    // Keep the archive incomplete long enough to observe real mid-transfer progress.
    // 短暂保持归档未传完，以便观察到实际的中途下载进度。
    if (responseKind !== 'cancel') setTimeout(() => { response.end(bytes.subarray(part)) }, 40)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const registry = `http://127.0.0.1:${server.address().port}/`
  const locator = 'npm:@test/echo@1.0.0'
  for (const kind of ['fixed', 'chunked', 'encoded']) {
    responseKind = kind
    const events = []
    const receipt = await store.install(locator, registry, { onProgress: event => { events.push(event) } })
    assert.equal(receipt.id, 'test.echo')
    assert.ok(events.every(event => event.packageName === '@test/echo'))
    assert.deepEqual([...new Set(events.map(event => event.phase))], ['resolve', 'download', 'verify', 'extract', 'validate', 'publish'])
    const download = events.filter(event => event.phase === 'download')
    assert.equal(download[0].receivedBytes, 0)
    assert.equal(download.at(-1).receivedBytes, bytes.byteLength)
    assert.ok(download.every(event => event.totalBytes === (kind === 'fixed' ? bytes.byteLength : null)))
    if (kind !== 'encoded') assert.ok(download.some(event => event.receivedBytes > 0 && event.receivedBytes < bytes.byteLength))
  }

  const emptyStore = new SkillStore(path.join(root, 'cancelled-home'))
  const controller = new AbortController()
  const cancelled = new Error('Cancel the archive download')
  responseKind = 'cancel'
  await assert.rejects(emptyStore.install(locator, registry, {
    signal: controller.signal,
    onProgress(event) {
      if (event.phase === 'download' && event.receivedBytes > 0) controller.abort(cancelled)
    },
  }), cancelled)
  assert.deepEqual((await emptyStore.state()).skills, {})
})

test('startup upgrades only the pinned identity and keeps local enablement and modes', async t => {
  const { source, manifest, root, store } = await fixture(t)
  await store.install(source)
  await store.setEnabled(manifest.id, false)
  await store.setMode(manifest.id, 'echo', 'implicit')
  await writeFile(path.join(source, 'vulcan-skill.json'), JSON.stringify({ ...manifest, version: '1.1.0' }))
  const failures = []
  const startup = createSystemSkillStartup(store, [
    { id: 'test.unrelated', version: '1.1.0', source },
    { id: manifest.id, version: '1.1.0', source },
  ], error => { failures.push(error) })
  const stages = []
  startup.subscribe(() => { throw new Error('A stopped subscriber failed.') })
  const unsubscribe = startup.subscribe(() => { stages.push(startup.getSnapshot()) })
  assert.deepEqual(startup.getSnapshot().skills.map(row => row.status), ['pending', 'pending'])
  const running = startup.start()
  assert.equal(startup.start(), running)
  await running
  unsubscribe()
  const final = startup.getSnapshot()
  assert.deepEqual(final.skills, [
    { id: 'test.unrelated', version: '1.1.0', status: 'failed', errorCode: 'package_identity_mismatch' },
    { id: manifest.id, version: '1.1.0', status: 'ready', installedVersion: '1.1.0', enabled: false },
  ])
  assert.ok(stages.some(view => view.skills.some(row => row.status === 'installing' && row.phase === 'copy')))
  assert.equal(failures.length, 1)
  assert.equal(JSON.stringify(final).includes(source), false)
  assert.deepEqual(Object.keys((await store.state()).skills), [manifest.id])
  assert.equal(toolMode((await store.state()).skills[manifest.id], manifest.tools[0]), 'implicit')
  await startup.close()

  const warm = createSystemSkillStartup(store, [{ id: manifest.id, version: '1.0.0', source: path.join(root, 'unavailable') }])
  await warm.start()
  assert.deepEqual(warm.getSnapshot().skills, [
    { id: manifest.id, version: '1.0.0', status: 'ready', installedVersion: '1.1.0', enabled: false },
  ])
  await warm.close()
  assert.throws(() => createSystemSkillStartup(store, [{ id: manifest.id, version: 'latest', source }]), { code: 'invalid_system_skills' })
})

test('workers validate input and reuse the same process for the same workspace', async t => {
  let runtime
  const { source, root, manifest, store } = await fixture(t, async () => runtime?.close())
  await store.install(source)
  // Inject the test runner's interpreter without downloading a release toolchain.
  // 复用测试执行器的解释器，避免测试下载正式工具链。
  runtime = new SkillRuntime(store, { environments: {
    async resolve(pkg) { return { interpreter: process.execPath, root: pkg.root } },
  } })
  await assert.rejects(runtime.call(manifest.id, 'echo', {}, { cwd: root }), { code: 'invalid_arguments' })
  const one = await runtime.call(manifest.id, 'echo', { text: '你好' }, { cwd: root })
  const two = await runtime.call(manifest.id, 'echo', { text: '两次' }, { cwd: root })
  assert.deepEqual(one, { text: '你好', calls: 1 })
  assert.deepEqual(two, { text: '两次', calls: 2 })
  await store.setEnabled(manifest.id, false)
  await assert.rejects(runtime.call(manifest.id, 'echo', { text: 'off' }, { cwd: root }), { code: 'skill_disabled' })
})

test('host execution checks packages before dispatch and isolates per-call context without downloads', async t => {
  let runtime
  const { source, manifest, store } = await fixture(t, () => runtime?.close())
  manifest.protocol = '>=1.1.0 <2.0.0'
  manifest.runtimes.node = { dependencies: 'host', host: 'fixture', packages: { sample: '^2.0.0' } }
  await writeFile(path.join(source, 'vulcan-skill.json'), JSON.stringify(manifest))
  await writeFile(path.join(source, 'node/dist/echo.mjs'),
    'let calls = 0; export function run(args, context) { return { text: context.host?.text ?? args.text, calls: ++calls } }')
  const { id, protocol } = await store.install(source)
  assert.equal(protocol, '1.1.0')
  const forbidden = () => assert.fail('A hosted action must not prepare a managed environment.')
  runtime = new SkillRuntime(store, { downloads: forbidden, environments: { resolve: forbidden } })
  const action = opts => runtime.call(id, 'echo', { text: 'input' }, opts)
  const unavailable = { code: 'host_runtime_unavailable' }
  await assert.rejects(action({}), unavailable)
  const ready = { host: 'fixture', interpreter: process.execPath, packages: { sample: '2.1.0' } }
  for (const changes of [{ host: 'wrong' }, { interpreter: 'node' }, { packages: {} }, { packages: { sample: '1.9.0' } }]) {
    await assert.rejects(action({ resolveHostRuntime: () => ({ ...ready, ...changes }), hostContext: forbidden }), unavailable)
  }
  const resolveHostRuntime = ({ language, host }) => {
    assert.equal(language, 'node')
    assert.equal(host, 'fixture')
    return ready
  }
  const hostContext = ({ tool }) => ({ text: tool.id })
  assert.deepEqual(await action({ resolveHostRuntime, hostContext }), { text: 'echo', calls: 1 })
  assert.deepEqual(await action({ resolveHostRuntime }), { text: 'input', calls: 2 })
  assert.deepEqual(await action({ resolveHostRuntime: () => ({ ...ready, revision: 'new' }) }), { text: 'input', calls: 1 })
  await store.setEnabled(id, false)
  await assert.rejects(action({ resolveHostRuntime: forbidden }), { code: 'skill_disabled' })
})

test('host actions are admitted again after asynchronous environment resolution', async t => {
  let runtime
  const { source, manifest, store } = await fixture(t, () => runtime?.close())
  manifest.protocol = '>=1.1.0 <2.0.0'
  manifest.runtimes.node = { dependencies: 'host', host: 'fixture' }
  const install = async () => {
    await writeFile(path.join(source, 'vulcan-skill.json'), JSON.stringify(manifest))
    return store.install(source)
  }
  const { id } = await install()
  runtime = new SkillRuntime(store)
  const ready = { host: 'fixture', interpreter: process.execPath }
  const changed = { code: 'skill_changed' }
  const call = (change, hostContext = () => assert.fail('Stale host action ran')) =>
    runtime.call(id, 'echo', { text: 'input' }, {
      resolveHostRuntime: async () => { await change(); return ready },
      hostContext,
      spawnProcess: () => assert.fail('Stale worker started'),
    })
  await assert.rejects(call(() => store.setEnabled(id, false)), changed)
  await store.setEnabled(id, true)
  await assert.rejects(call(() => store.setMode(id, 'echo', 'implicit')), changed)
  await store.setMode(id, 'echo', 'default')
  await assert.rejects(call(() => { manifest.version = '1.0.1'; return install() }), changed)
  // A change during the host call must still prevent worker dispatch.
  // 宿主操作期间发生的变更仍需阻止后续工作进程执行。
  await assert.rejects(call(() => {}, () => store.setEnabled(id, false)), changed)
})

test('host requirements are opt-in to script protocol 1.1 and cannot declare an executable', async t => {
  const { source, manifest, store } = await fixture(t)
  const save = async (node, protocol) => {
    manifest.runtimes.node = node
    manifest.protocol = protocol
    await writeFile(path.join(source, 'vulcan-skill.json'), JSON.stringify(manifest))
    return store.install(source)
  }
  const base = { dependencies: 'host', host: 'fixture' }
  const current = '>=1.1.0 <2.0.0'
  for (const decl of [{ ...base, interpreter: process.execPath }, { dependencies: 'host' },
    { ...base, packages: { bad: 'invalid' } }, { ...base, dependencies: 'none' }]) {
    await assert.rejects(save(decl, current), { code: 'invalid_manifest' })
  }
  await assert.rejects(save(base, '>=1.0.0 <2.0.0'), { code: 'invalid_manifest' })
  await assert.rejects(save(base, '>=1.2.0 <2.0.0'), { code: 'protocol_unsupported' })
  assert.equal((await save({ dependencies: 'none' }, '>=1.0.0 <1.1.0')).protocol, '1.0.0')
})
