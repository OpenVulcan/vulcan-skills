<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**AI용 안내서와 실행 도구를 하나의 패키지로 배포하는 오픈 소스 스킬 런타임**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | **한국어** | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> [중국어 간체판](README.zh-CN.md)이 기준 문서입니다. 번역 수정도 환영합니다.

---

## 소개

VulcanSkills를 사용하면 AI 에이전트가 필요할 때 도구를 찾아 실행할 수 있습니다. 스킬 패키지에 `SKILL.md` 안내서만 넣거나 Node.js와 Python 도구를 함께 담을 수 있습니다. 도구마다 진입점, 입력 매개변수, 호출 방식을 따로 선언합니다.

공식 네이티브 스킬인 [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit)으로 AI가 현재 작업 트리에서 코드를 검색하고 함수의 소스를 읽은 뒤 변경 사항을 제안하도록 할 수 있습니다. 작업 공간 접근 권한과 쓰기 승인은 호스트가 관리합니다.

## DeepSeek Harness에서 사용하기

1. [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan)에 내장된 **VulcanSkills**를 활성화합니다. 같은 DSH 프로필에서는 기존 독립 실행기를 비활성화하세요.
2. **설정 → VulcanSkills**로 이동합니다. 홈 화면에 표시된 CodeKit은 **설치**를 선택할 때 다운로드됩니다. 호스트의 레지스트리를 따르거나 npm 또는 npmmirror를 선택할 수 있습니다.
3. 스킬이 활성화되어 있는지 확인한 후 세션에서 `/codekit`을 입력하고 다음과 같이 요청해 보세요.

> 설정 파일을 읽는 함수를 찾아서 호출 위치와 함수 소스를 보여 줘. 파일은 아직 수정하지 마.

## 도구 호출 방식

| 모드 | 동작 | 적합한 용도 |
| --- | --- | --- |
| 명시적 | 모델의 도구 목록에 직접 표시됩니다. | 코드 검색처럼 자주 쓰는 작업 |
| 암시적 | AI가 안내서에 따라 `vulcan_skills_call`의 `list`, `describe`, `call`로 도구를 조회하고 실행합니다. | 가끔 쓰는 기능이나 입력 항목이 많은 도구 |

패키지 전체에 모드를 적용하고 도구별로 변경할 수 있습니다. 암시적 도구가 하나라도 있으면 AI가 안내서를 찾을 수 있습니다. 긴 결과는 앞뒤 일부를 먼저 보여 줍니다. `resultId`가 반환되면 같은 세션에서 `vulcan_skills_read`로 전체 내용을 페이지 단위로 읽을 수 있습니다.

## 소스에서 예제 실행하기

**Node.js 24 이상**이 필요합니다. 처음 호출할 때 인터프리터와 버전이 고정된 의존 패키지를 다운로드할 수 있습니다.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

두 호출 모두 `hello`를 반환하며 `runtime`은 각각 `node`와 `python` 입니다. [Echo 매니페스트](examples/echo/vulcan-skill.json)에서 첫 번째 도구는 명시적이고 두 번째는 암시적입니다. CLI에서는 둘 다 직접 실행할 수 있습니다.

## 스킬 만들기

- 패키지 루트에 `vulcan-skill.json`을 두고 [패키지 프로토콜](docs/package-protocol.md)과 [JSON Schema](schemas/1.0.0/vulcan-skill.schema.json)에 맞춰 도구를 선언하세요. 암시적 도구에는 `SKILL.md`가 필요합니다.
- 아이콘은 선택 사항입니다. `assets/skill.png`에 192 × 192 픽셀 PNG를 권장합니다. 가로와 세로는 각각 최대 512픽셀, 파일 크기는 최대 128 KiB입니다. 파일이 없거나 유효하지 않으면 기본 아이콘을 표시합니다.
- 로컬 디렉터리, `.tgz` 파일 또는 `npm:패키지명@정확한버전` 으로 설치할 수 있습니다. 네이티브 스킬은 최소 런타임 버전, 프로토콜 버전, 드라이버 기능, 대상 플랫폼도 확인합니다.

## 런타임 통합하기

```sh
npm install @openvulcan/vulcanskills
```

`@openvulcan/vulcanskills/core`에서 카탈로그, 설치, 등록, 실행 기능을 가져옵니다. 빌드할 때 `node-worker.mjs`와 `python-worker.py`를 컴파일된 런타임과 같은 디렉터리에 배치하세요. 호스트는 세션 격리, 프로세스 샌드박스, 패치 승인과 결과 저장을 담당합니다. [통합 안내서(중국어)](docs/usage.md)를 참고하세요.

## 기여하기

`npm test`로 테스트를 실행하세요. 문제를 보고할 때는 운영체제, 호스트 버전과 최소 재현 절차를 알려 주세요. 수정, 예제 및 번역 기여를 환영합니다.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
