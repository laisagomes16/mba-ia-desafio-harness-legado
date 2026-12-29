# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta, o contrato da API.
- `scripts/` e `gates/`: o harness, que sobe o ambiente e barra desvios.
- `AGENTS.md`: porta de entrada para agentes de código.

## Como rodar

Pré-requisitos: Linux ou macOS (no Windows, WSL), Docker com `docker compose`, Git e Node.js 22 ou superior.

```bash
npm run up       # sobe tudo a partir de um clone limpo
npm run down     # derruba tudo que a subida desta cópia iniciou
npm run gates    # roda todas as verificações
```

Não é preciso instalar nada antes. A subida termina informando os endereços do front e da API, o banco e a pasta de anexos:

```
Balcão no ar (balcao-2424e4854c)
  Front:   http://localhost:25731
  API:     http://localhost:25730
  Banco:   balcao_2424e4854c em postgresql://balcao:balcao@localhost:25732/balcao_2424e4854c
  Anexos:  /caminho/da/copia/.balcao/uploads
```

As portas mudam de uma cópia para outra: use as que a sua subida informar. Rodar `npm run up` de novo não derruba nem duplica nada.

O `npm run down` mantém o banco e os anexos para a próxima subida. Para apagá-los também: `npm run down -- --dados`.

Para uma segunda cópia ao mesmo tempo:

```bash
git worktree add ../copia-b
cd ../copia-b && npm run up
```

Com a cópia no ar, `npm run blackbox` roda a suíte caixa-preta contra ela.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

A IA roda em modo fake por padrão e não precisa de chave. Para usar a OpenAI, veja `docs/ambiente.md`.

## Gates

`npm run gates` roda tudo em paralelo, não para na primeira falha e termina com uma linha por violação (`G4 api/src/http/routes/stats.ts:12 importa ...`). Sai com código diferente de zero se houver alguma. O hook em `.githooks/pre-commit`, ativado pela subida, roda o mesmo comando antes de cada commit, inclusive tipos e lint. Ele verifica a pasta de trabalho, não só o que está no stage.

| Regra | O que garante | Ferramenta |
|---|---|---|
| G1 | zero erro de tipo em `api/` e `web/` | TypeScript (`tsc`) |
| G2 | lint sem erro nem warning, sem `any` e sem comentário de supressão | ESLint + typescript-eslint |
| G3 | os testes unitários da API rodam e passam; teste pulado conta como falha | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem repositórios | `gates/arquitetura.mjs` |
| G5 | ambiente lido só em `api/src/config/` e `web/src/config/` | `gates/arquitetura.mjs` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/` | `gates/arquitetura.mjs` |
| G7 | `openai` só em `api/src/integrations/` | `gates/arquitetura.mjs` |
| G8 | `web/` não importa nada de `api/` | `gates/arquitetura.mjs` |
| G9 | nenhum import circular, nem só de tipo | `gates/arquitetura.mjs` |
| G10 | nenhum arquivo, export ou dependência sem uso | Knip |
| P1 | nenhum endereço fixo no código | `gates/arquitetura.mjs` |
| P2 | `@prisma/client` só em `api/src/repositories/` | `gates/arquitetura.mjs` |
| P3 | a documentação só cita comando e caminho que existem | `gates/docs.mjs` |
| P4 | o lockfile bate com o `package.json` e só muda no que precisa | `gates/lockfile.mjs` |

As regras de import são lidas da árvore sintática do TypeScript, no próprio repositório. Assim `import type`, `import('x').Tipo`, `require`, `export ... from` e import dinâmico passam pela mesma verificação.

### Regras próprias

- **P1, sem endereço fixo.** A porta 4000 no front, a 5173 no CORS e a pasta `/tmp/balcao/uploads` faziam duas cópias se misturarem sem erro nenhum. Host com porta, porta literal em `listen` e caminho em `/tmp` são barrados em `api/src/` e `web/src/`.
- **P2, Prisma só nos repositórios.** O worker criava o próprio `PrismaClient`, por fora da configuração e dos repositórios, e a G4 não via, porque só olha `api/src/http/`.
- **P3, documentação que não mente.** O `CLAUDE.md` antigo citava pastas e comandos que nunca existiram. A regra confere este README, o `AGENTS.md`, o `CLAUDE.md` e `docs/`, além do limite de 60 linhas do `AGENTS.md`.
- **P4, lockfile sem reescrita.** Conforme a versão, o npm mexe em metadados de dezenas de pacotes ao pôr ou tirar um só, e a mudança real some no diff. A regra compara com o último commit e também barra `package.json` fora de sincronia, que faria a subida falhar.

Cada uma tem exemplos de violação em `gates/violacoes/`, no formato do `kit-gates/`. Com o `git status` limpo, este comando planta cada exemplo, confere se foi barrado e desfaz:

```bash
npm run gates:kit -- P1
npm run gates:kit -- P2
npm run gates:kit -- P3
npm run gates:kit -- P4
```

Para ver um exemplo na mão:

```bash
cp gates/violacoes/P01-a-endereco-fixo/arquivos/api/src/services/avisa-front.ts.modelo api/src/services/avisa-front.ts
npm run gates    # falha com "P1 api/src/services/avisa-front.ts:2 ..."
rm api/src/services/avisa-front.ts
```

Sem argumento, `npm run gates:kit` roda também o kit oficial e outras formas de quebrar as G2 a G10.

## Decisões

**Isolamento das cópias.** Tudo que era fixo passou a sair do caminho da pasta: portas, nome do banco, projeto do Docker Compose e marca dos processos. Cada cópia tem o próprio Postgres, em vez de uma base num servidor comum, para que derrubar uma nunca afete outra. A API não tem valor padrão para endereço: sem configuração, ela não sobe, em vez de usar o recurso de outra cópia. Detalhes em `docs/ambiente.md`.

**Violações que já existiam.** Foram corrigidas no código, sem supressão nem exclusão:

- G4: rotas viraram funções que recebem serviços. As consultas de saúde e estatísticas foram para repositórios, e `api/src/container.ts` faz a ligação.
- G5: o ambiente é lido e validado uma vez em cada projeto.
- G6: `HttpError` foi para `api/src/domain/`, e o serviço de anexos recebe usuário e arquivo, não a requisição.
- G7: a rota de sugestão tinha uma cópia da chamada à OpenAI, com outro prompt. Ficou o texto de `api/src/integrations/ai-client.ts`.
- G8: o front declara os próprios tipos do contrato.
- G9: `formatTicketRef`, que ligava dois serviços em ciclo, foi para o domínio.
- G10: saíram o módulo antigo de SLA, funções e exports sem uso, `lodash` e `axios`.
- G2: os `any` deram lugar a tipos do domínio.

O comportamento foi conferido com a caixa-preta e comparando respostas da versão original e da nova.

**Seed.** Usa chaves fixas e `upsert`: rodar de novo não duplica nem desfaz o que alguém mudou.

**Documentação para agentes.** O `CLAUDE.md` tinha mais de cem linhas, com caminhos inexistentes, regras contraditórias e conselhos perigosos com várias cópias, como `kill -9` pela porta. Agora só aponta para o `AGENTS.md`, um índice curto. O detalhe fica em `docs/`, e a P3 cobra que continue verdadeiro.

## Registro de incidentes

Erros cometidos por agentes neste trabalho, e a mudança no harness que evita cada repetição: [docs/incidentes.md](docs/incidentes.md).
