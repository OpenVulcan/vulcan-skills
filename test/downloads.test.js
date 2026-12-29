import assert from 'node:assert/strict'
import { test } from 'node:test'
import { downloadPlan, downloadSettings, measureSources, resources, uvWheel } from '../src/downloads.js'
import { download, registries, SkillError } from '../src/support.js'
import { registryArchive } from '../src/archive.js'
import { runCommand, childEnvironment } from '../src/process.js'

test('package manager timeouts trigger failover on either output channel', async () => {
  for (const [output, text, code] of [
    ['stdout', '[23] The operation was aborted due to timeout', 'network_unavailable'],
    ['stderr', 'Caused by: operation timed out', 'network_unavailable'],
    ['stdout', '[ERR_PNPM_TARBALL_INTEGRITY] checksum mismatch', 'process_failed'],
  ]) {
    await assert.rejects(runCommand([process.execPath, '-e', `process.${output}.write(${JSON.stringify(text)});process.exitCode=1`],
      { cwd: process.cwd(), env: childEnvironment() }), { code })
  }
})

test('a failed resource switches once per operation without changing the stored profile', async () => {
  const settings = { ...downloadSettings(), overrides: { python: 'npm' } }
  const events = []
  const plan = downloadPlan(settings, 'mirror', event => events.push(event))
  const fail = () => { throw new SkillError('network_unavailable', 'socket') }
  assert.equal(await plan.run('python', undefined, source => source === 'npm' ? fail() : source), 'mirror')
  await assert.rejects(plan.run('python', undefined, fail), { code: 'network_unavailable' })
  assert.deepEqual(events.filter(e => e.phase === 'switch'), [{ phase:'switch', resource:'python', from:'npm', to:'mirror' }])
  assert.equal(downloadPlan(settings, 'mirror').preferred('python'), 'npm')
  for (const resource of resources) assert.equal(plan.preferred(resource), 'mirror')
  assert.throws(() => downloadSettings({ ...settings, overrides: { pnpm: 'https://invalid.example' } }), { code:'invalid_source' })
  assert.throws(() => downloadPlan(settings).preferred('skills'), { code: 'invalid_source' })
})

test('transport failures after a partial download start a new transfer without mixing bytes', async t => {
  const received = []
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.href === registries.npm) return new Response(Uint8Array.of(7, 8))
    return new Response(new ReadableStream({
      start(controller) { controller.enqueue(Uint8Array.of(1)) },
      pull(controller) { controller.error(Object.assign(new Error('stalled'), { code: 'ETIMEDOUT' })) },
    }))
  })
  const plan = downloadPlan(undefined, 'mirror')
  const data = await plan.run('node', undefined, key =>
    download(new URL(registries[key]), 20, undefined, event => received.push(event.receivedBytes)))
  assert.deepEqual([...data], [7, 8])
  assert.deepEqual(received.filter(Boolean), [1, 2])
})

test('cancellation, integrity failures, missing versions and disabled failover never retry', async () => {
  for (const reason of ['cancel', 'integrity_mismatch', 'download_failed', 'disabled']) {
    const token = new AbortController()
    const plan = downloadPlan({ ...downloadSettings(), automatic: reason !== 'disabled' }, 'npm')
    let calls = 0
    await assert.rejects(plan.run('skills', token.signal, () => {
      calls++
      if (reason === 'cancel') token.abort()
      throw new SkillError(['disabled','cancel'].includes(reason) ? 'network_unavailable' : reason, reason)
    }), reason === 'cancel' ? { name: 'AbortError' } : { code: reason === 'disabled' ? 'network_unavailable' : reason })
    assert.equal(calls, 1)
  }
})

test('retry keeps the first checksum even for an ordinary npm skill', async t => {
  const plan = downloadPlan(undefined, 'npm')
  const requests = []
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url.href)
    if (url.pathname.endsWith('.tgz')) return new Response(null, { status: 503 })
    const integrity = 'sha512-' + Buffer.alloc(64, url.origin + '/' === registries.npm ? 1 : 2).toString('base64')
    return Response.json({ name: 'example', version: '1.0.0', dist: { integrity, tarball: url.origin + '/example.tgz' } })
  })
  await assert.rejects(registryArchive('example', '1.0.0', null, undefined, undefined, plan), { code:'integrity_mismatch' })
  assert.equal(requests.length, 3)
  assert.equal(requests.at(-1), registries.mirror + 'example/1.0.0')
})

test('latency checks probe both sources for each category with a bounded read', async t => {
  const probes = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    probes.push({ url, options })
    return url.startsWith(registries.npm) ? new Response(null, { status: 503 }) : new Response('bytes')
  })
  const results = await measureSources(new AbortController().signal)
  assert.equal(probes.length, resources.length * 2)
  assert.ok(probes.every(p => p.options.headers.Range && p.options.signal))
  assert.equal(probes.filter(p => p.url.endsWith(uvWheel().path)).length, 2)
  assert.equal(results.skills.npm, null)
  for (const key of resources) assert.ok(results[key].mirror > 0)
})
