<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**Un entorno de ejecución de código abierto para distribuir instrucciones y herramientas de IA en un solo paquete**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | **Español** | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | [Português](README.pt-BR.md)

</div>

> La [versión en chino simplificado](README.zh-CN.md) es la referencia. Agradecemos las correcciones de traducción.

---

## Acerca del proyecto

VulcanSkills permite que un agente de IA encuentre las herramientas que necesita en cada momento. Un paquete puede contener solo una guía `SKILL.md` o combinar herramientas de Node.js y Python. Cada herramienta declara su punto de entrada, sus parámetros y su modo de invocación.

Con [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), la primera habilidad nativa oficial, el agente puede buscar código en el árbol de trabajo, localizar una función, leer su código y proponer cambios. La aplicación anfitriona controla el acceso al espacio de trabajo y autoriza las escrituras.

## Uso con DeepSeek Harness

1. Activa **VulcanSkills** en [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). Mantén desactivado el antiguo ejecutor independiente en ese perfil de DSH.
2. Abre **Ajustes → VulcanSkills**. CodeKit aparece en la página principal y solo se descarga al pulsar **Instalar**. Puedes usar el registro del anfitrión o elegir npm o npmmirror.
3. Comprueba que la habilidad esté activa, escribe `/codekit` en una sesión y prueba esta petición.

> Busca la función que lee el archivo de configuración. Muéstrame su código y dónde se llama. Deja los archivos intactos.

## Cómo se invocan las herramientas

| Modo | Funcionamiento | Cuándo usarlo |
| --- | --- | --- |
| Explícito | La herramienta aparece en la lista del modelo. | Operaciones frecuentes como buscar código |
| Implícito | El agente sigue la guía y usa `list`, `describe` y `call` a través de `vulcan_skills_call`. | Tareas ocasionales o herramientas con muchos parámetros |

Puedes definir el modo para todo el paquete y ajustarlo por herramienta. La guía sigue disponible para el agente mientras haya alguna herramienta implícita. Los resultados largos muestran el principio y el final. Si recibes un `resultId`, usa `vulcan_skills_read` para consultar el contenido completo por páginas en la misma sesión.

## Ejecutar el ejemplo desde el código fuente

Necesitas **Node.js 24 o posterior**. La primera llamada puede descargar el intérprete y las versiones fijadas de las dependencias.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

Ambas llamadas devuelven `hello`. El valor de `runtime` es `node` en la primera y `python` en la segunda. En el [manifiesto de Echo](examples/echo/vulcan-skill.json) la primera herramienta es explícita y la segunda implícita. Puedes ejecutar ambas directamente desde la CLI.

## Crear una habilidad

- Coloca `vulcan-skill.json` en la raíz del paquete. Declara las herramientas según el [protocolo](docs/package-protocol.md) y el [esquema JSON](schemas/1.0.0/vulcan-skill.schema.json). Las herramientas implícitas requieren una guía `SKILL.md`.
- Puedes incluir un icono en `assets/skill.png`. Recomendamos un PNG de 192 × 192 píxeles, con un máximo de 512 píxeles por lado y 128 KiB. Si falta o no es válido, se muestra el icono genérico.
- Instala desde un directorio local, un archivo `.tgz` o `npm:nombre@versión-exacta`. Para las habilidades nativas también se comprueban la versión mínima del entorno, la revisión del protocolo, las capacidades del controlador y la plataforma de destino.

## Integrar el entorno de ejecución

```sh
npm install @openvulcan/vulcanskills
```

Importa `@openvulcan/vulcanskills/core` para gestionar el catálogo, la instalación, el registro y la ejecución. Distribuye `node-worker.mjs` y `python-worker.py` junto al entorno compilado. El anfitrión aísla las sesiones y los procesos, autoriza los parches y almacena los resultados. Consulta la [guía de integración en chino](docs/usage.md).

## Contribuir

Ejecuta `npm test` para comprobar los cambios. Al informar de un problema, incluye el sistema operativo, la versión del anfitrión y los pasos mínimos para reproducirlo. Agradecemos las correcciones, los ejemplos y las traducciones.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
