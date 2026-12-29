# AGENTS.md

Balcão: central de chamados. API em Express + Prisma, worker de triagem separado e front em React + Vite.
Este arquivo é um índice. Responda em português.

## Comandos (na raiz)

```bash
npm run up                  # instala, sobe banco, API, worker e front; informa endereços e pastas
npm run gates               # todas as regras; termina com uma linha por violação
npm run gates -- G1 G2      # só algumas regras, para iterar
npm run blackbox            # contrato da API contra esta cópia (precisa dela no ar)
npm run down                # derruba esta cópia e mantém os dados
```

- Pode rodar `npm run up` de novo a qualquer hora. Cada worktree tem portas, banco, anexos e worker próprios.
- Não existe porta padrão: leia os endereços na saída da subida.
- API, worker e front recarregam sozinhos quando o código muda. Logs em `.balcao/`.

## Contas da seed

- admin: `admin@balcao.dev` / `Admin@123`
- atendente: `agente@balcao.dev` / `Agente@123`
- cliente: `cliente@balcao.dev` / `Cliente@123`

## Regras de camada

- `api/src/http/` fala com serviços, nunca com `api/src/repositories/` nem com o Prisma (G4).
- `api/src/services/` não conhece Express, Multer nem `api/src/http/` (G6). Erro de negócio: `api/src/domain/errors.ts`.
- `@prisma/client` só em `api/src/repositories/` (P2). `openai` só em `api/src/integrations/` (G7).
- Serviço novo é ligado aos repositórios em `api/src/container.ts`.
- Variável de ambiente só em `api/src/config/` e `web/src/config/` (G5). Nada de endereço fixo (P1).
- `web/` não importa nada de `api/`, nem tipo (G8).
- Import só de tipo também conta em todas elas.

## Ao trabalhar

- O comportamento da API não muda: `npm run blackbox` é o contrato.
- O hook de commit roda os gates. Corrija a causa: supressão e `--no-verify` não valem.
- Teste unitário fica ao lado do código (`*.test.ts`) e não usa banco.
- Dependência: instale com `npm ci`. Ao pôr ou tirar uma, o lockfile só muda nela e nas que ela traz (P4).
- Encerre processos com `npm run down`, nunca pela porta: ela pode ser de outra cópia.
- Errou por falta de aviso do harness? Mude o harness e registre em `docs/incidentes.md`.

## Onde está o detalhe

- `docs/arquitetura.md`: camadas, onde pôr cada coisa e como corrigir cada regra.
- `docs/ambiente.md`: como as cópias são isoladas, IA real, migrations e problemas comuns.
- `README.md`: visão geral, tabela de gates e decisões.
- `kit-gates/README.md`: o kit que testa os gates (`npm run gates:kit`).
