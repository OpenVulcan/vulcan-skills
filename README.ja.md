<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**AI 向けの手順書と実行可能なツールをまとめて配布できるオープンソースのスキルランタイム**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | **日本語** | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> [簡体字中国語版](README.zh-CN.md)が原文です。翻訳の修正も歓迎します。

---

## 概要

VulcanSkills を使うと、AI エージェントは必要なときにツールを探して実行できます。`SKILL.md` だけのスキルも、Node.js と Python のツールを組み合わせたスキルも作成できます。エントリーポイント、入力、呼び出し方法はツールごとに定義します。

公式のネイティブスキル [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit) を使えば、作業ツリー内のコードを検索し、関数を特定してソースを読み、変更を提案するよう AI に依頼できます。ワークスペースのアクセス制御と書き込みの承認はホストが担当します。

## DeepSeek Harness で使う

1. [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan) に組み込まれている **VulcanSkills** を有効にします。同じ DSH プロファイルでは、従来の単体版ランナーを無効にしてください。
2. **設定 → VulcanSkills** を開きます。ホームに表示される CodeKit は、**インストール** を選ぶとダウンロードされます。ホストのレジストリを引き継ぐか、npm または npmmirror を選択できます。
3. スキルが有効になっていることを確認し、セッションで `/codekit` と入力して、次の依頼を試してください。

> 設定ファイルを読み込む関数を探し、呼び出し元の一覧と関数のソースを見せてください。ファイルはまだ変更しないでください。

## ツールの呼び出し方

| モード | 動作 | 用途 |
| --- | --- | --- |
| 明示的 | モデルのツール一覧に直接表示されます。 | コード検索など、よく使う操作 |
| 暗黙的 | AI がガイドに従い、`vulcan_skills_call` の `list`、`describe`、`call` でツールを探して実行します。 | 利用頻度が低い操作や入力項目の多いツール |

パッケージ全体のモードを設定し、個々のツールで上書きできます。暗黙的なツールが一つでもあれば、AI はガイドを見つけられます。長い結果は先頭と末尾がプレビューされます。`resultId` が返された場合は、同じセッション内で `vulcan_skills_read` を使って全文をページ単位で取得できます。

## ソースからサンプルを実行する

**Node.js 24 以降**が必要です。初回実行時には、インタープリターやバージョンを固定した依存パッケージのダウンロードが必要になることがあります。

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

どちらも `hello` を返し、`runtime` はそれぞれ `node`、`python` になります。[Echo のマニフェスト](examples/echo/vulcan-skill.json)では前者が明示的、後者が暗黙的です。CLI ではどちらも直接実行できます。

## スキルを作成する

- パッケージのルートに `vulcan-skill.json` を置き、[パッケージ仕様](docs/package-protocol.md)と [JSON Schema](schemas/1.0.0/vulcan-skill.schema.json) に沿ってツールを定義します。暗黙的なツールには `SKILL.md` が必要です。
- 独自のアイコンは `assets/skill.png` に置きます。推奨サイズは 192 × 192 ピクセル、上限は縦横それぞれ 512 ピクセル、128 KiB です。未指定または無効な場合は共通アイコンが表示されます。
- ローカルディレクトリ、`.tgz`、`npm:パッケージ名@固定バージョン` からインストールできます。ネイティブスキルでは、ランタイムの最低バージョン、プロトコルの版、ドライバーの機能、対象プラットフォームも確認します。

## ランタイムを組み込む

```sh
npm install @openvulcan/vulcanskills
```

`@openvulcan/vulcanskills/core` からカタログ、インストール、登録、実行の機能を利用できます。ビルド時に `node-worker.mjs` と `python-worker.py` をコンパイル済みランタイムと同じディレクトリに配置してください。セッションの分離、プロセスのサンドボックス化、パッチの承認、結果の保存はホストが担当します。[統合ガイド（中国語）](docs/usage.md)も参照してください。

## 開発への参加

テストは `npm test` で実行できます。不具合の報告には OS、ホストのバージョン、最小限の再現手順を添えてください。修正やサンプル、翻訳の提供を歓迎します。

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
