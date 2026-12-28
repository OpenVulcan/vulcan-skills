<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**开源 AI 技能运行时，把使用指引和可执行工具打包分发**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | **简体中文** | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

---

## 关于项目

VulcanSkills 让 AI 智能体按需使用工具。一个技能包可以只包含 `SKILL.md` 指引，也可以同时提供 Node.js 和 Python 工具。每个工具独立声明入口、参数和调用方式。

安装官方原生技能 [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit) 后，你可以让 AI 搜索当前工作区的代码、定位函数、查看源码并提出修改。宿主负责工作区权限和写入审批。

## 在 DeepSeek Harness 中使用

1. 在 [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan) 中启用内置的 **VulcanSkills**。同一份 DSH 配置中请勿同时启用旧版独立运行器。
2. 打开 **设置 → VulcanSkills**。首页会列出 CodeKit，点击 **安装** 才会下载。安装源可跟随 DSH，也可手动选择 npm 或 npmmirror。
3. 确认技能已启用，在会话中输入 `/codekit`，试试下面的任务。

> 找到读取配置文件的函数，列出它的调用位置，展示源码。先不要修改文件。

## 工具如何被调用

| 模式 | AI 如何使用 | 适合场景 |
| --- | --- | --- |
| 显式 | 工具直接出现在模型的工具列表中 | 经常使用的搜索、定位等操作 |
| 隐式 | AI 根据指引，通过 `vulcan_skills_call` 的 `list`、`describe`、`call` 按需查询并执行 | 偶尔使用或参数较多的操作 |

可以为整个技能包设置模式，也可以单独调整一个工具。只要还有隐式工具，AI 就能找到对应指引。结果过长时先展示开头和结尾。如果返回了 `resultId`，可在原会话中用 `vulcan_skills_read` 分页读取全文。

## 从源码运行示例

准备 **Node.js 24 或更高版本**。首次运行工具时可能需要联网下载对应的解释器和锁定的依赖。

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

两次调用都返回 `hello`，`runtime` 字段分别为 `node` 和 `python`。[Echo 清单](examples/echo/vulcan-skill.json) 把前者设为显式，后者设为隐式。两者都可以从命令行直接运行。

## 编写技能包

- 在包根目录放置 `vulcan-skill.json`。参照[技能包协议](docs/package-protocol.md)和 [JSON Schema](schemas/1.0.0/vulcan-skill.schema.json) 声明工具。包含隐式工具时需提供 `SKILL.md`。
- 可选的 `assets/skill.png` 建议使用 192 × 192 像素的 PNG，宽高均不超过 512 像素，文件不超过 128 KiB。图标缺失或无效时使用通用图标。
- 可从本地目录、`.tgz` 或 `npm:包名@精确版本` 安装。原生技能还会校验运行时最低版本、协议版本、驱动能力和目标平台。

## 嵌入运行时

```sh
npm install @openvulcan/vulcanskills
```

通过 `@openvulcan/vulcanskills/core` 接入技能目录、安装、注册和执行。构建时将 `node-worker.mjs` 和 `python-worker.py` 放在编译后的运行时旁。宿主负责会话隔离、进程沙箱、补丁审批和结果存储。详见[使用与接入](docs/usage.md)。

## 参与贡献

运行 `npm test` 执行测试。反馈问题时请附上操作系统、宿主版本和最小复现步骤。欢迎提交修复、示例和翻译。

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
