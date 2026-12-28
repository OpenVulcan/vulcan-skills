<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**An open-source runtime for packaging AI instructions and executable tools together**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

**English** | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> The [Simplified Chinese README](README.zh-CN.md) is the reference version. Translation fixes are welcome.

---

## About

VulcanSkills lets AI agents discover tools when they need them. A skill can contain just a `SKILL.md` guide or combine Node.js and Python tools in one package. Each tool declares its own entry point, inputs and invocation mode.

[CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), the first official native skill, lets an agent search the working tree, find a function, read its source and propose an edit. The host controls workspace access and approves writes.

## Use with DeepSeek Harness

1. Enable the built-in **VulcanSkills** plugin in [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). Keep the legacy standalone runner disabled in the same DSH profile.
2. Open **Settings → VulcanSkills**. CodeKit appears on the home page and downloads only when you select **Install**. Use the host’s registry or choose npm or npmmirror.
3. Check that the skill is enabled, type `/codekit` in a session and try this request.

> Find the function that reads the configuration file. List its callers and show its source. Leave the files unchanged.

## How agents call tools

| Mode | How it works | Best for |
| --- | --- | --- |
| Explicit | The tool appears directly in the model’s tool list. | Frequent operations such as code search |
| Implicit | The agent follows the guide and uses `list`, `describe` and `call` through `vulcan_skills_call`. | Occasional tasks or tools with large input schemas |

Set a mode for a package or override individual tools. The guide stays discoverable while any tool is implicit. Long results include a preview of the beginning and end. When a `resultId` is available, `vulcan_skills_read` retrieves the full result one page at a time in the same session.

## Run the example from source

Use **Node.js 24 or later**. The first call may download a managed interpreter and locked dependencies.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

Both calls return `hello` with `runtime` set to `node` and `python` respectively. The [Echo manifest](examples/echo/vulcan-skill.json) makes the first tool explicit and the second implicit. You can run both directly from the CLI.

## Build a skill

- Put `vulcan-skill.json` at the package root. Declare tools using the [package protocol](docs/package-protocol.md) and [JSON Schema](schemas/1.0.0/vulcan-skill.schema.json). Implicit tools require a `SKILL.md` guide.
- Optionally include `assets/skill.png`. We recommend a 192 × 192 PNG, up to 512 pixels per side and 128 KiB. Missing or invalid images use the generic skill icon.
- Install from a local directory, a `.tgz` archive or `npm:name@exact-version`. Native packages also undergo checks for the minimum runtime version, protocol revision, driver capabilities and target platform.

## Embed the runtime

```sh
npm install @openvulcan/vulcanskills
```

Import `@openvulcan/vulcanskills/core` for the catalog, installation, registration and execution. Bundle `node-worker.mjs` and `python-worker.py` beside the compiled runtime. The host provides session isolation, process sandboxing, patch approval and result storage. See the [integration guide in Chinese](docs/usage.md).

## Contributing

Run `npm test` to check your changes. When reporting a problem, include your OS, host version and a minimal reproduction. Fixes, examples and translations are welcome.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
