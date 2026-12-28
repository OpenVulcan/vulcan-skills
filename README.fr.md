<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**Un moteur d’exécution open source pour réunir instructions et outils d’IA dans un même paquet**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | **Français** | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> La [version en chinois simplifié](README.zh-CN.md) fait référence. Les corrections de traduction sont les bienvenues.

---

## Présentation

VulcanSkills permet aux agents d’IA de trouver les outils dont ils ont besoin au fil d’une tâche. Une compétence peut se limiter à un guide `SKILL.md` ou réunir des outils Node.js et Python dans un même paquet. Chaque outil déclare son point d’entrée, ses paramètres et son mode d’appel.

Avec [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), la première compétence native officielle, un agent peut rechercher du code dans l’arborescence de travail, repérer une fonction, lire son code et proposer une modification. L’application hôte contrôle l’accès à l’espace de travail et autorise les écritures.

## Utilisation avec DeepSeek Harness

1. Activez **VulcanSkills** dans [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). Laissez l’ancien moteur autonome désactivé dans ce profil DSH.
2. Ouvrez **Paramètres → VulcanSkills**. CodeKit figure sur la page d’accueil. Le téléchargement démarre uniquement lorsque vous cliquez sur **Installer**. Vous pouvez conserver le registre de l’hôte ou choisir npm ou npmmirror.
3. Vérifiez que la compétence est active, saisissez `/codekit` dans une session et essayez la demande suivante.

> Trouve la fonction qui lit le fichier de configuration. Montre son code et les endroits où elle est appelée. Ne modifie aucun fichier pour le moment.

## Modes d’appel des outils

| Mode | Fonctionnement | Cas d’usage |
| --- | --- | --- |
| Explicite | L’outil apparaît directement dans la liste du modèle. | Opérations fréquentes comme la recherche de code |
| Implicite | L’agent suit le guide et utilise `list`, `describe` et `call` via `vulcan_skills_call`. | Tâches ponctuelles ou outils aux paramètres nombreux |

Le mode peut être défini pour tout un paquet puis ajusté par outil. Tant qu’un outil est implicite, l’agent peut trouver le guide. Pour les résultats longs, il reçoit un aperçu du début et de la fin. Si un `resultId` est fourni, `vulcan_skills_read` permet de lire le résultat complet page par page dans la même session.

## Exécuter l’exemple à partir des sources

Utilisez **Node.js 24 ou une version ultérieure**. Le premier appel peut entraîner le téléchargement de l’interpréteur et des versions verrouillées des dépendances.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

Les deux appels renvoient `hello`. Le champ `runtime` vaut respectivement `node` et `python`. Dans le [manifeste d’Echo](examples/echo/vulcan-skill.json), le premier outil est explicite et le second implicite. Les deux s’exécutent directement en ligne de commande.

## Créer une compétence

- Placez `vulcan-skill.json` à la racine du paquet. Déclarez les outils selon le [protocole](docs/package-protocol.md) et le [schéma JSON](schemas/1.0.0/vulcan-skill.schema.json). Les outils implicites exigent un guide `SKILL.md`.
- Vous pouvez fournir une icône dans `assets/skill.png`. Nous recommandons un PNG de 192 × 192 pixels, dans la limite de 512 pixels par côté et de 128 Kio. Si l’image est absente ou invalide, l’icône générique s’affiche.
- L’installation accepte un répertoire local, une archive `.tgz` ou `npm:nom@version-exacte`. Pour les compétences natives, le moteur vérifie aussi sa version minimale requise, la révision du protocole, les capacités du pilote et la plateforme cible.

## Intégrer le moteur

```sh
npm install @openvulcan/vulcanskills
```

Importez `@openvulcan/vulcanskills/core` pour gérer le catalogue, l’installation, l’enregistrement et l’exécution. Distribuez `node-worker.mjs` et `python-worker.py` dans le même répertoire que le moteur compilé. L’hôte isole les sessions et les processus, approuve les correctifs et stocke les résultats. Consultez le [guide d’intégration en chinois](docs/usage.md).

## Contribuer

Lancez les tests avec `npm test`. Pour signaler un problème, précisez votre système d’exploitation, la version de l’hôte et les étapes minimales pour le reproduire. Les correctifs, exemples et traductions sont les bienvenus.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
