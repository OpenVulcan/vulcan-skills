<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**Eine quelloffene Laufzeitumgebung für KI-Anleitungen und ausführbare Werkzeuge in einem Paket**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | **Deutsch** | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> Maßgeblich ist die [Fassung auf vereinfachtem Chinesisch](README.zh-CN.md). Korrekturen der Übersetzung sind willkommen.

---

## Über das Projekt

Mit VulcanSkills finden KI-Agenten bei Bedarf passende Werkzeuge. Ein Skill kann nur eine Anleitung in `SKILL.md` enthalten oder Werkzeuge für Node.js und Python kombinieren. Jedes Werkzeug legt seinen Einstiegspunkt, seine Eingaben und die Art des Aufrufs fest.

Mit [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), dem ersten offiziellen nativen Skill, durchsucht ein Agent das Arbeitsverzeichnis, findet eine Funktion, liest ihren Quelltext und schlägt Änderungen vor. Die Hostanwendung regelt den Zugriff auf den Arbeitsbereich und gibt Schreibvorgänge frei.

## Mit DeepSeek Harness verwenden

1. Aktiviere das integrierte Plugin **VulcanSkills** in [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). Lass den bisherigen eigenständigen Runner in diesem DSH-Profil deaktiviert.
2. Öffne **Einstellungen → VulcanSkills**. CodeKit wird auf der Startseite angezeigt und erst nach einem Klick auf **Installieren** heruntergeladen. Du kannst die Registry des Hosts übernehmen oder npm bzw. npmmirror auswählen.
3. Prüfe, ob der Skill aktiviert ist. Gib in einer Sitzung `/codekit` ein und probiere diese Aufgabe aus.

> Finde die Funktion, die die Konfigurationsdatei liest. Zeige mir ihren Quelltext und alle Aufrufstellen. Lass die Dateien vorerst unverändert.

## Aufrufarten

| Modus | Funktionsweise | Geeignet für |
| --- | --- | --- |
| Explizit | Das Werkzeug erscheint direkt in der Werkzeugliste des Modells. | Häufige Vorgänge wie die Codesuche |
| Implizit | Der Agent folgt der Anleitung und verwendet `list`, `describe` und `call` über `vulcan_skills_call`. | Seltene Aufgaben oder Werkzeuge mit vielen Parametern |

Du kannst den Modus für das gesamte Paket festlegen und für einzelne Werkzeuge überschreiben. Solange ein Werkzeug implizit ist, bleibt die Anleitung für den Agenten auffindbar. Lange Ergebnisse zeigen zunächst Anfang und Ende. Liegt eine `resultId` vor, lässt sich der vollständige Inhalt in derselben Sitzung mit `vulcan_skills_read` seitenweise abrufen.

## Beispiel aus dem Quellcode ausführen

Du benötigst **Node.js 24 oder neuer**. Beim ersten Aufruf werden gegebenenfalls der Interpreter und die festgelegten Versionen der Abhängigkeiten heruntergeladen.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

Beide Aufrufe liefern `hello`. Das Feld `runtime` enthält zuerst `node` und dann `python`. Im [Echo-Manifest](examples/echo/vulcan-skill.json) ist das erste Werkzeug explizit und das zweite implizit. Über die CLI kannst du beide direkt aufrufen.

## Einen Skill erstellen

- Lege `vulcan-skill.json` im Stammverzeichnis des Pakets ab. Deklariere Werkzeuge gemäß [Paketprotokoll](docs/package-protocol.md) und [JSON-Schema](schemas/1.0.0/vulcan-skill.schema.json). Implizite Werkzeuge benötigen eine `SKILL.md`.
- Ein eigenes Symbol kannst du unter `assets/skill.png` ablegen. Empfohlen wird eine PNG-Datei mit 192 × 192 Pixeln, maximal 512 Pixeln pro Seite und 128 KiB. Fehlt die Datei oder ist sie ungültig, erscheint das Standardsymbol.
- Als Quelle dienen ein lokales Verzeichnis, ein `.tgz`-Archiv oder `npm:name@exakte-version`. Bei nativen Skills werden zusätzlich die Mindestversion der Laufzeitumgebung, die Protokollversion, die Treiberfunktionen und die Zielplattform geprüft.

## Laufzeitumgebung einbetten

```sh
npm install @openvulcan/vulcanskills
```

Importiere `@openvulcan/vulcanskills/core` für Katalog, Installation, Registrierung und Ausführung. Lege `node-worker.mjs` und `python-worker.py` neben der kompilierten Laufzeitumgebung ab. Der Host isoliert Sitzungen und Prozesse, genehmigt Patches und speichert Ergebnisse. Weitere Details findest du im [Integrationsleitfaden auf Chinesisch](docs/usage.md).

## Mitwirken

Starte die Tests mit `npm test`. Gib bei Fehlermeldungen das Betriebssystem, die Hostversion und die nötigen Schritte zur Reproduktion an. Korrekturen, Beispiele und Übersetzungen sind willkommen.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
