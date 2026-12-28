<div align="center">

<img src="assets/vulcanskills.png" alt="VulcanSkills" width="120" />

# VulcanSkills

**Um ambiente de execução de código aberto para distribuir instruções e ferramentas de IA em um único pacote**

Node.js · Python · CodeKit · DeepSeek Harness

[![npm](https://img.shields.io/npm/v/%40openvulcan%2Fvulcanskills)](https://www.npmjs.com/package/@openvulcan/vulcanskills)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Issues](https://img.shields.io/github/issues/OpenVulcan/vulcan-skills)](https://github.com/OpenVulcan/vulcan-skills/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/OpenVulcan/vulcan-skills/pulls)

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md) | [Русский](README.ru.md) | **Português**

</div>

> A [versão em chinês simplificado](README.zh-CN.md) é a referência. Correções de tradução são bem-vindas.

---

## Sobre o projeto

O VulcanSkills permite que agentes de IA encontrem ferramentas conforme a necessidade. Um pacote de habilidades pode conter apenas um guia `SKILL.md` ou combinar ferramentas de Node.js e Python. Cada ferramenta define seu ponto de entrada, seus parâmetros e seu modo de chamada.

Com o [CodeKit](https://github.com/OpenVulcan/vulcanskills-codekit), a primeira habilidade nativa oficial, o agente pode pesquisar o código na árvore de trabalho, localizar uma função, ler seu código e propor alterações. O aplicativo hospedeiro controla o acesso ao espaço de trabalho e autoriza a gravação de arquivos.

## Como usar com o DeepSeek Harness

1. Ative o **VulcanSkills** integrado ao [OpenVulcan](https://github.com/OpenVulcan/dsh-openvulcan). Mantenha o executor independente antigo desativado nesse perfil do DSH.
2. Abra **Configurações → VulcanSkills**. O CodeKit aparece na página inicial e só é baixado quando você seleciona **Instalar**. Você pode usar o registro do hospedeiro ou escolher npm ou npmmirror.
3. Verifique se a habilidade está ativa, digite `/codekit` em uma sessão e experimente o pedido a seguir.

> Encontre a função que lê o arquivo de configuração. Mostre o código da função e onde ela é chamada. Por enquanto, não altere os arquivos.

## Como os agentes chamam as ferramentas

| Modo | Funcionamento | Quando usar |
| --- | --- | --- |
| Explícito | A ferramenta aparece diretamente na lista do modelo. | Operações frequentes, como pesquisar código |
| Implícito | O agente segue o guia e usa `list`, `describe` e `call` por meio de `vulcan_skills_call`. | Tarefas ocasionais ou ferramentas com muitos parâmetros |

Você pode definir o modo para todo o pacote e ajustá-lo por ferramenta. Enquanto houver uma ferramenta implícita, o agente poderá encontrar o guia. Resultados longos exibem uma prévia do início e do fim. Quando houver um `resultId`, use `vulcan_skills_read` na mesma sessão para ler o resultado completo em páginas.

## Executar o exemplo a partir do código-fonte

Use **Node.js 24 ou posterior**. A primeira chamada pode baixar o interpretador e as versões fixadas das dependências.

```sh
git clone https://github.com/OpenVulcan/vulcan-skills.git
cd vulcan-skills
npm ci
node src/cli.js install ./examples/echo
node src/cli.js show openvulcan.echo
node src/cli.js run openvulcan.echo node_echo --args '{"text":"hello"}'
node src/cli.js run openvulcan.echo python_echo --args '{"text":"hello"}'
```

As duas chamadas retornam `hello`, com `runtime` igual a `node` e `python`, respectivamente. No [manifesto do Echo](examples/echo/vulcan-skill.json), a primeira ferramenta é explícita e a segunda é implícita. Ambas podem ser executadas diretamente pela linha de comando.

## Criar uma habilidade

- Coloque `vulcan-skill.json` na raiz do pacote. Declare as ferramentas conforme o [protocolo de pacotes](docs/package-protocol.md) e o [esquema JSON](schemas/1.0.0/vulcan-skill.schema.json). Ferramentas implícitas exigem um guia `SKILL.md`.
- Se quiser um ícone próprio, inclua `assets/skill.png`. Recomendamos um PNG de 192 × 192 pixels, com limite de 512 pixels por lado e 128 KiB. Se a imagem estiver ausente ou for inválida, será exibido o ícone padrão.
- Instale a partir de um diretório local, um arquivo `.tgz` ou `npm:nome@versão-exata`. Para habilidades nativas, também são verificados a versão mínima do ambiente de execução, a revisão do protocolo, os recursos do driver e a plataforma de destino.

## Integrar o ambiente de execução

```sh
npm install @openvulcan/vulcanskills
```

Importe `@openvulcan/vulcanskills/core` para gerenciar o catálogo, a instalação, o registro e a execução. Distribua `node-worker.mjs` e `python-worker.py` junto ao ambiente compilado. O hospedeiro isola sessões e processos, aprova alterações e armazena os resultados. Consulte o [guia de integração em chinês](docs/usage.md).

## Como contribuir

Execute `npm test` para testar suas alterações. Ao relatar um problema, informe o sistema operacional, a versão do hospedeiro e os passos mínimos para reproduzi-lo. Contribuições com correções, exemplos e traduções são bem-vindas.

[Issues](https://github.com/OpenVulcan/vulcan-skills/issues) · [Pull Requests](https://github.com/OpenVulcan/vulcan-skills/pulls) · [MIT](LICENSE) © 2026 OpenVulcan
