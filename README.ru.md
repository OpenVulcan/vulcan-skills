<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**Открытая среда выполнения для распространения инструкций и инструментов ИИ в одном пакете**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | **Русский** | [Português](README.pt-BR.md)

</div>

> Основная версия документа написана [на упрощённом китайском](README.zh-CN.md). Будем рады исправлениям перевода.

---

## О проекте

VulcanSkills помогает ИИ-агенту находить инструменты по мере необходимости. Пакет навыка может содержать только руководство `SKILL.md` или объединять инструменты на Node.js и Python. Для каждого инструмента отдельно задаются точка входа, параметры и способ вызова.

С помощью [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), первого официального нативного навыка, агент может найти функцию в рабочем дереве проекта, прочитать её код и предложить изменения. Доступ к рабочей области и разрешение на запись контролирует хост-приложение.

## Работа с DeepSeek Harness

1. Включите встроенный модуль **VulcanSkills** в [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). В этом же профиле DSH оставьте прежний отдельный модуль запуска отключённым.
2. Откройте **Настройки → VulcanSkills**. CodeKit виден на главной странице, но загрузка начнётся только после нажатия **Установить**. Можно использовать реестр хоста либо выбрать npm или npmmirror.
3. Убедитесь, что навык включён, введите `/codekit` в сеансе и попробуйте такой запрос.

> Найди функцию, которая читает файл конфигурации. Покажи её код и все места вызова. Пока ничего не меняй в файлах.

## Вызов инструментов

| Режим | Как работает | Когда применять |
| --- | --- | --- |
| Явный | Инструмент сразу доступен в списке инструментов модели. | Для частых операций, например поиска по коду |
| Неявный | Агент следует руководству и использует операции `list`, `describe` и `call` через `vulcan_skills_call`. | Для редких задач или инструментов с большим числом параметров |

Режим можно задать для всего пакета и переопределить для отдельных инструментов. Пока хотя бы один инструмент неявный, агент может найти руководство. Для длинных результатов показываются начало и конец. Если возвращён `resultId`, полный текст можно прочитать постранично в том же сеансе через `vulcan_skills_read`.

## Запуск примера из исходного кода

Нужен **Node.js 24 или новее**. При первом вызове могут загрузиться интерпретатор и зафиксированные версии зависимостей.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

Оба вызова возвращают `hello`. Поле `runtime` равно `node` в первом случае и `python` во втором. В [манифесте Echo](examples/echo/vulcan-skill.json) первый инструмент объявлен явным, второй — неявным. Оба можно запускать напрямую из командной строки.

## Создание навыка

- Поместите `vulcan-skill.json` в корень пакета. Опишите инструменты согласно [протоколу пакетов](docs/package-protocol.md) и [схеме JSON](schemas/1.0.0/vulcan-skill.schema.json). Для неявных инструментов нужен файл `SKILL.md`.
- По желанию добавьте значок `assets/skill.png`. Рекомендуемый размер PNG — 192 × 192 пикселя, предельный — 512 пикселей по каждой стороне и 128 КиБ. Если изображение отсутствует или некорректно, используется стандартный значок.
- Установить навык можно из локального каталога, архива `.tgz` или по ссылке `npm:имя@точная-версия`. Для нативных навыков также проверяются минимальная версия среды выполнения, версия протокола, возможности драйвера и целевая платформа.

## Встраивание среды выполнения

```sh
npm install @openvulcan/vulcanskills
```

Импортируйте `@openvulcan/vulcanskills/core` для работы с каталогом, установки, регистрации и запуска навыков. При сборке разместите `node-worker.mjs` и `python-worker.py` рядом со скомпилированным модулем среды выполнения. Хост изолирует сеансы и процессы, подтверждает изменения и сохраняет результаты. См. [руководство по интеграции на китайском языке](docs/usage.md).

## Участие в проекте

Запустите тесты командой `npm test`. В сообщении об ошибке укажите ОС, версию хоста и минимальные шаги для воспроизведения. Приветствуются исправления, примеры и переводы.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
