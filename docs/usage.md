# VulcanSkills 0.1.3 使用与接入

## 管理技能

使用 Node.js 24 或更高版本。可以从 npm 安装独立命令行工具。

```sh
npm install -g vulcanskills@0.1.3
vulcan-skills --help
```

以下示例使用源码入口，需要先在项目目录运行 `npm ci`。已全局安装时，直接将 `node src/cli.js` 换成 `vulcan-skills`。

```sh
node src/cli.js install ./examples/echo
node src/cli.js list
node src/cli.js show openvulcan.echo
node src/cli.js mode openvulcan.echo node_echo implicit
node src/cli.js mode openvulcan.echo node_echo default
node src/cli.js disable openvulcan.echo
node src/cli.js enable openvulcan.echo
node src/cli.js uninstall openvulcan.echo
```

`show` 返回技能的版本、安装来源、指引内容、工具名和生效模式。再次安装同 ID 的更高版本时保留启停和仍有效的模式设置。卸载会移除注册，已安装的不可变包和依赖缓存保留在数据目录中。

CLI 和 DSH 共用 `VULCANSKILLS_HOME`。未设置时使用 `$DSH_HOME/vulcan-skills`，DSH home 未设置时使用 `~/.dsh/vulcan-skills`。`--home` 可为单次 CLI 命令指定其他目录。

## 从 npm 源安装技能

Registry 中的技能包须在 tarball 根目录包含 `vulcan-skill.json`，清单的技能包版本须等于 npm 包版本。下面的名字和版本是命令示例，可替换为实际发布的技能包。

```sh
node src/cli.js registry https://registry.npmjs.org/
node src/cli.js install npm:@example/my-skill@1.2.3
node src/cli.js install ./my-skill-1.2.3.tgz
```

`registry` 管理默认 npm 源。`install --registry <url>` 只覆盖本次技能包下载，生产依赖继续使用默认源。安装器要求精确版本并校验 Registry 公布的 SHA-512。Node 生产依赖由 pnpm 读取锁文件，Python 生产依赖由 uv 从 PyPI 锁定的 Wheel 安装。

宿主可用同一组选项订阅普通技能和官方技能的进度。以下调用分别用于手动安装、首次安装官方技能，以及更新到已检查的版本。

```js
const options = { signal, onProgress }
await store.install(source, registry, options)
await store.installLatest(id, options)
await store.installOfficial(id, version, options)
```

后两个方法由 `ManagedSkills` 提供，仍支持直接传入 `AbortSignal`。更新前通过 `checkRelease(id, signal)` 查询可用版本，让用户确认后再调用 `installOfficial`。每次安装单独接收同步回调，事件包含 `packageName` 和 `phase`。按实际执行过程报告 `resolve`、`download` 或 `copy`、`verify`、`extract`、`validate`、`publish`。

`download` 事件返回已下载的归档字节数 `receivedBytes` 和总大小 `totalBytes`。总大小未知或响应编码使长度不可比较时，`totalBytes` 为 `null`，此时只显示已下载量。`publish` 表示开始写入，收到安装回执后再标记完成。取消未完成的下载不会注册技能。

宿主可从 `vulcanskills/core` 引入 `downloadSettings`、`downloadPlan` 与 `measureSources`。每次操作新建一个 `plan` 并传入安装选项。给 `SkillRuntime` 的 `downloads(state)` 和 `createSystemSkillStartup` 的第四个参数提供同一个工厂，即可让运行时、系统技能和手动安装遵循相同偏好。

```js
const settings = downloadSettings({ preset: 'host', overrides: { python: 'mirror' }, automatic: true })
const plan = downloadPlan(settings, 'npm', onProgress)
await store.install(source, registry, { signal, onProgress, plan })
```

`preset` 支持 `host`、`npm`、`mirror`。第二个参数为宿主解析出的公共源 `npm` 或 `mirror`。可单独覆盖 `skills`、`node`、`pnpm`、`npm`、`uv`、`python` 和 `pypi`。网络中断或超时允许同一资源在本次操作中切换一次，`switch` 事件提供 `resource`、`from` 和 `to`。取消与摘要校验失败不会换源。仅在用户请求测速时调用 `measureSources(signal)`，返回各类资源首批数据耗时（毫秒）或 `null`。

## 接入兼容的 DSH profile

已启用 OpenVulcan 内置 VulcanSkills 的 profile 无需再安装独立运行器，避免重复注册工具。单独接入时可以直接安装 npm 包。

```sh
dsh plugin --profile web add vulcanskills@0.1.3
```

新安装使用 `vulcanskills`。原有 `@openvulcan/vulcanskills` 用户可在同名包升级，两者只选一个。官方 CodeKit 默认使用 `vulcanskills-codekit`，已有组织包会在用户确认更新时切换，保留开关、指引和工具偏好。

本地开发也可以在源码目录打包，把生成的 `.tgz` 安装到实际使用的 profile。

```sh
npm run pack:both
dsh plugin --profile web add ./dist/vulcanskills-0.1.3.tgz
dsh --profile web
```

也可以在自建的 profile 中加入同一个 DSH bundle。开发时可用 `--patch` 加载源码，将绝对路径写入 `name`。

```yaml
- insert:
    - id: vulcan-skills
      name: /absolute/path/to/vulcan-skills/src/dsh.js
```

也可以在该宿主插件条目的 `config.systemSkills` 声明系统技能。每项需提供技能 `id`、精确 `version`，以及与该版本匹配的 `npm:<名称>@<版本>` 来源或绝对本地包路径。已安装的相同或更高版本会保留。缺少或低于声明版本时后台补齐，保留既有的启停与生效工具模式。每项独立校验内容的技能 ID、精确版本和协议范围。未声明系统技能时不会自动下载。

宿主通过 Cordis 的 `vulcanSkillsStartup` 服务读取 `getSnapshot()`，通过 `subscribe(listener)` 订阅进度。每一项报告等待、安装中、已安装或失败。安装中的阶段及下载字节来自真实安装任务，快照不携带配置的本地来源路径或 Registry URL。启动任务不阻塞宿主加载。

同一个目录下的管理变更会更新 DSH 技能和工具目录。显式动作使用 `show` 返回的工具名。隐式动作须有 `SKILL.md`，模型可从 DSH 的技能列表加载其指引，再传入指引标出的技能名、动作 ID 和参数。隐式动作从当前 profile 所属的 DSH 安装解析工具执行管线，并沿用宿主的作用域、权限和取消信号。`run` 命令用于本机用户直接测试，与 DSH 中的工具调用入口独立。

## 运行时

0.1.3 统一使用 Node.js `24.18.0`、CPython `3.14.6`、pnpm `11.11.0` 和 uv `0.12.10`。解释器首次按需下载，同一份发行版中的技能共享解释器，每个技能使用自己的锁定依赖环境。TypeScript 入口须构建成 ESM 后打包。

Worker 按技能版本、语言、依赖环境、工作目录与宿主会话策略隔离，空闲时回收。取消会终止当前 Worker，后续调用重新分配。第一版的管理入口是 CLI，源码提供可加载的 DSH bundle。
