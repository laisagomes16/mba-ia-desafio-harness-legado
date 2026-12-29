# Arquitetura

O pedido entra por `api/src/http/`, passa por um serviço e chega ao banco por um repositório.

| Pasta | Papel | Pode importar |
|---|---|---|
| `api/src/domain/` | tipos e erros de negócio | nada das outras |
| `api/src/config/` | lê e valida o ambiente | nada das outras |
| `api/src/repositories/` | acesso ao banco, único lugar com Prisma | domínio, config |
| `api/src/integrations/` | IA, único lugar com `openai` | domínio, config |
| `api/src/services/` | regras de negócio | domínio, interfaces dos repositórios |
| `api/src/http/` | rotas, autenticação, formato das respostas | domínio, config, serviços |
| `api/src/jobs/` | worker de triagem | tudo, menos `api/src/http/` |

`api/src/container.ts` cria os serviços com os repositórios reais. `api/src/main.ts` entrega o resultado a `createApp`, e cada arquivo de rota recebe os serviços por parâmetro.

## Onde pôr cada coisa

- **Rota nova**: função em `api/src/http/routes/` que recebe `Services`, registrada em `api/src/http/app.ts`. O usuário logado vem de `currentUser(res)`.
- **Serviço novo**: classe em `api/src/services/`, com as dependências no construtor. Declare em `api/src/services/index.ts` e crie em `api/src/container.ts`.
- **Consulta nova**: método na interface e na classe do repositório. O retorno é um tipo de `api/src/domain/`.
- **Variável nova**: `api/src/config/env.ts`, `scripts/up.mjs` (que a define para a cópia) e `api/vitest.config.mts`.
- **Tipo que o front também usa**: copie para `web/src/api/`. O contrato entre os dois é o HTTP, coberto pela caixa-preta.

## Como corrigir cada regra

- **G2, `any`**: use o tipo do domínio. Em `catch`, o erro é `unknown`: no front, `errorMessage` de `web/src/utils/errors.ts`.
- **G4**: leve a consulta para o repositório e exponha por um serviço.
- **G6**: receba os dados (usuário, arquivo), não a requisição. Lance `HttpError` de `api/src/domain/errors.ts`.
- **G9**: leve o que os dois arquivos usam para `api/src/domain/` ou para um terceiro arquivo.
- **G10**: apague. Se só o próprio arquivo usa, tire o `export`.
- **P1**: o endereço vem da config, que o recebe de `scripts/up.mjs`.
- **P3**: corrija o documento, ou o caminho que ele cita.
- **P4**: devolva ao lockfile as entradas que o npm reescreveu (em geral, a marca `peer`) e deixe só as do pacote que entrou ou saiu. Confirme com `npm ci`.
