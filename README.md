# VulcanSkills

[简体中文](README.zh-CN.md)

VulcanSkills is a language-independent skill package project for Vulcan Code and [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness). A skill package can provide instructions for an agent, callable tools, or both. Tool entry points are declared individually, so one package can mix languages.

## Try the first version

From the checkout, with Node.js 24 or later:

```sh
npm ci
node src/cli.js install ./examples/echo
node src/cli.js list
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

The CLI installs, upgrades, inspects, enables, disables, and uninstalls skills, and changes each tool's invocation mode. Install from a prepared directory, an npm `.tgz`, or a configured npm registry. The first call prepares the shared interpreter and the skill's locked dependencies.

## Runtime and DSH

Use `@openvulcan/vulcan-skills/core` to embed the runtime. It owns package validation, the official catalog, installation, tool modes, guides, native execution and result paging. The host supplies session isolation, process confinement, patch approval and result storage. Bundle the two worker entries next to the compiled runtime.

OpenVulcan for DSH includes the runtime. Open **Settings → VulcanSkills** to install CodeKit on demand. Do not install the standalone DSH runner in the same profile. The original CLI and plugin entry points remain available for older integrations.

For a custom icon include `assets/skill.png` in the package. Use a square PNG (192 px recommended, up to 512 px on either axis and 128 KiB). An absent or invalid icon uses the generic package symbol. No new manifest field is required.

See the [integration guide in Chinese](docs/usage.md), the [package protocol](docs/package-protocol.md), and the [manifest schema](schemas/1.0.0/vulcan-skill.schema.json).

## License

[MIT](LICENSE)
