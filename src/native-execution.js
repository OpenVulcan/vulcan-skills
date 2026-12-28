// A fresh confined process owns the native library and all of its allocations.
// 每次调用由独立的受限进程加载原生库，退出时一并回收内存。
async function run(host, pkg, request, searchArgs) {
  const signal = AbortSignal.any([host.signal, AbortSignal.timeout(30_000)])
  const { cwd, confine, spawn } = await host.prepare(signal)
  const argv = pkg.driver === 'process-v1' ? await confine([pkg.executable])
    : await confine([process.execPath, pkg.worker, ...(searchArgs ? [request.action, String(request.args.offset ?? 0)] : [])])
  const searchCommand = searchArgs && await confine([pkg.executable, ...searchArgs])
  signal.throwIfAborted()
  const env = Object.fromEntries(Object.entries(process.env).map(([key, value]) =>
    [key, /^(systemroot|windir|temp|tmp|tmpdir|lang|lc_all)$/i.test(key) ? value : undefined]))
  if (process.versions.electron && pkg.driver === 'codekit-v1') env.ELECTRON_RUN_AS_NODE = '1'
  const child = spawn({
    argv, cwd, signal, env, graceMs: 1000,
    stdio: { stdin: 'pipe', stdout: { maxBytes: 4 * 1024 * 1024 }, stderr: { maxBytes: 2048 } },
  })
  let producer
  try {
    if (!child.stdin) throw new Error('Native skill input stream unavailable.')
    // Early exit is reported by done. Never log the worker environment or source.
    // 子进程提前退出由 done 报告，避免记录环境或源码。
    child.stdin.on('error', () => {})
    if (searchCommand) {
      // Some DSH sandboxes restrict descendants. Confine both peers separately.
      // 部分宿主沙箱禁止派生进程，将检索与解析分别交给宿主隔离。
      producer = spawn({
        argv: searchCommand, cwd, signal, env, graceMs: 1000,
        stdio: { stdin: 'ignore', stdout: 'pipe', stderr: { maxBytes: 2048 } },
      })
      producer.stdout.pipe(child.stdin)
    } else child.stdin.end(JSON.stringify(request))
    const result = await child.done
    signal.throwIfAborted()
    if (result.exitCode !== 0) throw new Error('Native skill process failed. Check the local package and sandbox.')
    const output = child.collected.stdout?.readFrom(0)
    if (!output || output.lossy) throw new Error('Native skill result too large. Narrow the selection.')
    const response = JSON.parse(output.text)
    if (!response || typeof response !== 'object' || Object.hasOwn(response, 'error') === Object.hasOwn(response, 'value')) {
      throw new Error('Invalid native skill response.')
    }
    if (Object.hasOwn(response, 'error')) throw new Error(String(response.error))
    if (producer && response.value.next === undefined) {
      const status = await producer.done
      signal.throwIfAborted()
      if (![0, 1].includes(status.exitCode)) {
        const detail = producer.collected.stderr?.readFrom(0)?.text.trim().slice(0, 800)
        throw new Error('ripgrep failed: ' + (detail || 'Check the expression and path.'))
      }
    }
    return response.value
  } finally {
    if (producer) {
      producer.terminate()
      await producer.waitForExit()
    }
    child.terminate()
    await child.waitForExit()
  }
}

export async function invokeNative(host, pkg, action, args) {
  if (pkg.driver === 'process-v1') return run(host, pkg, { action, args })
  if (pkg.driver !== 'codekit-v1') throw new Error('Unsupported native skill driver.')
  if (action === 'patch') return patch(host, pkg, args)
  const value = await run(host, pkg, { action, args })
  return ['rg', 'ast_tree', 'markdown_menu'].includes(action) ? run(host, pkg, { action, args }, value) : value
}

async function patch(host, pkg, args) {
  const { input, checks } = await run(host, pkg, { action: 'patch', args })
  const call = await host.patchTools()
  for (const check of checks) await call('read', { file_path: './' + check.path, limit: 1 })
  await run(host, pkg, { action: 'verify_patch', args: { checks, before: true } })
  await call('apply_patch', { input })
  return run(host, pkg, { action: 'verify_patch', args: { checks } })
}
