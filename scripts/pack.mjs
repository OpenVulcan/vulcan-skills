import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import pkg from '../package.json' with { type: 'json' }

const output = resolve('dist')
mkdirSync(output, { recursive: true })
const stage = mkdtempSync(join(output, '.package-'))
try {
  const patch = parse(readFileSync('cordis.patch.yml', 'utf8'))
  const [plugin] = patch[0].insert
  assert.equal(plugin.name, pkg.name)
  for (const path of [...globSync(pkg.files), 'LICENSE']) {
    cpSync(path, join(stage, path), { recursive: true })
  }
  // Keep a single root README so npm always selects the English homepage.
  // npm 可能选中任意语言的 README，包根目录只保留英文首页。
  const repository = pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
  const raw = repository.replace('github.com', 'raw.githubusercontent.com')
  const translations = globSync('README.*.md')
  const readmes = join(stage, 'docs/readme')
  mkdirSync(readmes, { recursive: true })
  for (const file of ['README.md', ...translations]) {
    const text = readFileSync(file, 'utf8')
      .replace(/\]\((?![a-z]+:|#)([^)]+)\)/gi, '](' + repository + '/blob/main/$1)')
      .replaceAll('src="assets/', 'src="' + raw + '/main/assets/')
    writeFileSync(join(file === 'README.md' ? stage : readmes, file), text)
  }
  // Keep the plugin ID stable across both npm names.
  // 两个 npm 包共用插件 ID，避免重复注册。
  for (const name of [pkg.name, '@openvulcan/' + pkg.name]) {
    plugin.name = name
    writeFileSync(join(stage, 'cordis.patch.yml'), stringify(patch))
    const { scripts, ...manifest } = pkg
    writeFileSync(join(stage, 'package.json'), JSON.stringify({ ...manifest, name }, null, 2) + '\n')
    const [archive] = JSON.parse(execFileSync(process.execPath, [process.env.npm_execpath, 'pack',
      '--pack-destination', output, '--ignore-scripts', '--json'], { cwd: stage, encoding: 'utf8' }))
    assert.equal(archive.name, name)
    assert.equal(archive.version, pkg.version)
    const files = new Set(archive.files.map(file => file.path))
    assert.deepEqual([...files].filter(file => /^readme(?:\.[^/]+)?$/i.test(file)), ['README.md'])
    for (const path of ['src/cli.js', 'src/dsh.js', 'src/core.js', 'src/official.json', 'cordis.patch.yml',
      ...translations.map(file => 'docs/readme/' + file)]) {
      assert(files.has(path), 'Missing file: ' + path)
    }
    console.log(archive.filename, archive.integrity)
  }
} finally {
  rmSync(stage, { recursive: true, force: true })
}
