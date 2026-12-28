<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**開源 AI 技能執行環境，讓使用指南和可執行工具隨同一個技能套件發佈**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> 本文以[簡體中文版](README.zh-CN.md)為準，歡迎協助修正翻譯。

---

## 關於專案

VulcanSkills 讓 AI 代理程式按需尋找工具。一個技能套件可以只包含 `SKILL.md` 指南，也可以同時提供 Node.js 和 Python 工具。每個工具都能獨立宣告進入點、輸入參數與呼叫方式。

以官方原生技能 [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit) 為例，你可以請 AI 搜尋工作目錄中的程式碼、找出函式、檢視原始碼，再提出修改。宿主應用程式負責控管工作區權限與核准寫入。

## 在 DeepSeek Harness 中使用

1. 在 [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan) 啟用內建的 **VulcanSkills**。請勿在同一份 DSH 設定檔中同時啟用舊版獨立執行器。
2. 開啟 **設定 → VulcanSkills**。首頁會列出 CodeKit，點選 **安裝** 才會下載。可沿用宿主的套件來源，也可選擇 npm 或 npmmirror。
3. 確認技能已啟用，在對話中輸入 `/codekit`，試試下列任務。

> 找出讀取設定檔的函式，列出呼叫它的位置，並顯示原始碼。請先不要修改檔案。

## 工具的呼叫方式

| 模式 | AI 如何使用 | 適用情境 |
| --- | --- | --- |
| 顯式 | 工具直接出現在模型的工具清單中 | 搜尋程式碼等常用操作 |
| 隱式 | AI 依照指南，透過 `vulcan_skills_call` 的 `list`、`describe`、`call` 查詢及執行工具 | 較少使用或輸入參數較多的工具 |

可以為整個套件設定模式，也能個別調整工具。只要仍有隱式工具，AI 就找得到對應的指南。結果過長時會先顯示開頭與結尾。若有傳回 `resultId`，即可在原對話中用 `vulcan_skills_read` 分頁讀取完整內容。

## 從原始碼執行範例

請使用 **Node.js 24 或更新版本**。第一次呼叫時可能需要連網下載直譯器和鎖定版本的相依套件。

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

兩次呼叫都會傳回 `hello`，`runtime` 欄位分別為 `node` 和 `python`。[Echo 資訊清單](examples/echo/vulcan-skill.json) 將前者設為顯式、後者設為隱式。兩者都可直接從命令列執行。

## 製作技能套件

- 將 `vulcan-skill.json` 放在套件根目錄。依照[套件協定](docs/package-protocol.md)和 [JSON Schema](schemas/1.0.0/vulcan-skill.schema.json) 宣告工具。有隱式工具時需提供 `SKILL.md`。
- 可選用 `assets/skill.png` 作為圖示。建議使用 192 × 192 像素的 PNG，寬高皆不可超過 512 像素，檔案上限為 128 KiB。未提供或圖示無效時會顯示通用圖示。
- 可從本機目錄、`.tgz` 或 `npm:套件名稱@確切版本` 安裝。原生技能另會檢查最低執行環境版本、協定版本、驅動程式功能與目標平台。

## 嵌入執行環境

```sh
npm install @openvulcan/vulcanskills
```

透過 `@openvulcan/vulcanskills/core` 取得技能目錄、安裝、註冊與執行功能。建置時，將 `node-worker.mjs` 和 `python-worker.py` 放在編譯後的執行環境旁。宿主負責隔離工作階段、提供行程沙箱、審核修補程式及儲存結果。詳見[整合指南](docs/usage.md)。

## 參與貢獻

使用 `npm test` 執行測試。回報問題時請附上作業系統、宿主版本與最簡重現步驟。歡迎提供修正、範例與翻譯。

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
