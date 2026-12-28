# VulcanSkills

[English](README.md)

VulcanSkills 面向 Vulcan Code 和 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness)，提供语言无关的技能包。技能包可以为 AI 提供使用说明、可调用工具，或同时提供两者。每个工具分别声明入口，同一个包可以混用不同语言。

## 本地试用

在源码目录用 Node.js 24 或更新版本运行：

```sh
npm ci
node src/cli.js install ./examples/echo
node src/cli.js list
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

CLI 支持安装、升级、查看、启停、卸载及切换单个工具的调用模式。技能可以从发布目录、npm `.tgz` 或配置的 npm Registry 安装。安装时校验协议和包内容，第一次调用时准备共享解释器和该技能的锁定依赖。

## 运行时与 DSH

通过 `@openvulcan/vulcan-skills/core` 引入运行时。技能清单校验、官方目录、安装、工具模式、指引、原生执行和结果分页由本库统一维护。宿主提供会话隔离、进程沙箱、补丁审批和结果存储。构建时将两个 worker 入口放在编译后的运行时旁边。

OpenVulcan 的 DSH 主包已内置运行时。在「设置 → VulcanSkills」按需安装 CodeKit 即可。同一配置中请勿同时安装旧版独立运行器。保留原 CLI 和 DSH 入口供旧集成使用。

技能包可提供 `assets/skill.png`，建议使用 192 像素的正方形 PNG，宽高分别不超过 512 像素，文件最大 128 KiB。缺图或无效图标使用通用图标，无需修改清单或原生协议。

详见[使用与接入](docs/usage.md)、[技能包协议](docs/package-protocol.md)和[清单 Schema](schemas/1.0.0/vulcan-skill.schema.json)。

## 许可证

[MIT](LICENSE)
