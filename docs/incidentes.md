# Registro de incidentes

Erros reais de agentes neste repositório e a mudança no harness que evita a repetição. Uma entrada nova traz o que aconteceu, o que mudou e o hash do commit da mudança. Se nada no harness mudou, o incidente continua aberto.

## 1. Tirar uma dependência reescreveu o lockfile

- **Agente**: Claude Code.
- **O que aconteceu**: para remover o `lodash`, o agente rodou `npm uninstall` em `api/`. O npm também mexeu em metadados de dezenas de outras linhas do `package-lock.json`, sem relação com a remoção. O arquivo foi restaurado, e só a entrada do `lodash` saiu.
- **Mudança**: a regra P4, em `gates/lockfile.mjs`, compara o lockfile com o último commit e barra entrada reescrita de pacote que não mudou de versão. Refeito o erro, ela acusou 40 pacotes. Antes disso, a subida já instalava com `npm ci` (`9026318`), que não reescreve o arquivo.
- **Commit**: `9769721`

## 2. Uma ferramenta de gate morreu e o comando ficou minutos parado

- **Agente**: Claude Code.
- **O que aconteceu**: o agente instalou o Knip 6, cujo binário nativo morria com SIGILL na máquina de desenvolvimento. O sistema passava minutos gravando o core dump, os gates não terminavam e, quando terminavam, a mensagem de erro vinha vazia. O agente gastou várias tentativas mexendo na configuração do Knip, que não tinha problema.
- **Mudança**: `gates/run.mjs` dá um limite de tempo a cada ferramenta e informa o sinal que a matou. O Knip ficou fixado na versão 5, sem esse binário.
- **Commit**: `11ef764`

## 3. O kit passava inteiro e os gates ainda tinham buracos

- **Agente**: Claude Code.
- **O que aconteceu**: com todas as violações do kit barradas, o agente ia dar os gates por prontos. Uma sondagem com outras formas dos mesmos erros mostrou quatro que passavam: `openai` carregado por `createRequire`, o tipo global `Express.Multer.File` num serviço, dependência opcional ou peer sem uso e CSS órfão.
- **Mudança**: `gates/arquitetura.mjs` cobre os quatro casos, e três deles viraram exemplos em `gates/violacoes/`. O `npm run gates:kit` roda esses exemplos junto com o kit oficial.
- **Commit**: `fb8d8c8`

## 4. A subida funcionava aqui e falhou no clone limpo

- **Agente**: Claude Code.
- **O que aconteceu**: o agente testou a subida na própria pasta e a deu como pronta. Num clone limpo, o Postgres levou mais de quatro minutos para criar o banco, preso em `fsync` num disco lento. O healthcheck desistiu antes, e a subida terminou com erro.
- **Mudança**: em `docker-compose.yml`, o Postgres de desenvolvimento roda sem `fsync` e o healthcheck tem mais folga, como `scripts/up.mjs`. `docs/ambiente.md` explica o risco e como recomeçar.
- **Commit**: `e69757c`
