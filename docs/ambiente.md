# Ambiente local

`npm run up` prepara e inicia uma cópia. O nome dela (`balcao-<hash>`) vem do caminho da pasta, então cada worktree tem o seu.

| Recurso | Como é isolado |
|---|---|
| Portas | três seguidas entre 20000 e 29999, a partir do hash; se estiverem ocupadas, o próximo bloco livre |
| Banco | um Postgres por cópia, com container, volume, porta e nome da base próprios |
| Anexos | `.balcao/uploads` dentro da cópia |
| Processos | cada serviço lidera um grupo de processos marcado com o nome da cópia |
| Front | recebe em `VITE_API_URL` a API da própria cópia, e a API só libera CORS para ele |

O estado fica em `.balcao/`, fora do Git: portas e processos em `.balcao/copia.json`, variáveis em `.balcao/api.env` e um log por serviço.

## Tarefas

- **Apagar os dados e começar de novo**: `npm run down -- --dados` e depois `npm run up`. Faça isso antes de remover uma worktree, para não deixar um volume órfão.
- **Nova migration**: com a cópia no ar, `cd api && npm run prisma -- migrate dev --name <nome>`. Depois, `npm run up`.
- **IA real**: crie `api/.env` com `AI_MODE=openai` e `OPENAI_API_KEY`. Só essas duas variáveis são lidas dali. Sem o arquivo, a IA é fake.
- **Testar a falha da triagem**: ponha `[falha-ia]` no título do chamado.

## Testes de integração

Usam a base `balcao_test`, no Postgres da cópia. Com ela no ar, uma vez:

```bash
docker exec $(docker ps -q --filter label=com.docker.compose.project=<nome-da-copia>) createdb -U balcao balcao_test
```

Depois, em `api/`, com o valor de `DATABASE_URL_TEST` que está em `.balcao/api.env`: `DATABASE_URL=<valor> npm run prisma -- migrate deploy`. Os testes rodam com `cd api && npm run test:integration`.

## Problemas comuns

- **Um serviço não subiu**: a subida mostra o fim do log. Corrija e rode `npm run up` de novo.
- **O Postgres não fica saudável depois de a máquina cair**: ele roda sem `fsync`, para subir rápido em qualquer disco. Recomece com `npm run down -- --dados`.
- **"Configuração inválida"**: a API foi iniciada fora do `npm run up`.
- **Erro de CORS**: abra o front em `localhost`, como a subida informa, e não em `127.0.0.1`.
- **Os gates dizem que uma ferramenta falhou**: a linha traz a saída dela. Não é violação do código, mas bloqueia do mesmo jeito.
