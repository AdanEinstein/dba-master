# Plano 010: Dependências testadas iguais às que o usuário recebe, Node mínimo real e release enxuto

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- package.json package-lock.json .github/workflows src/infrastructure/sqlserver/sqlserver-connection.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P2
- **Esforço**: S–M
- **Risco**: MÉDIO (subida de major do `mssql` sem teste contra SQL Server real)
- **Depende de**: nenhum (execute por último entre os planos de código para evitar conflito em `package-lock.json`)
- **Categoria**: migration / security
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

O pacote é distribuído por `npx -y dba-master@latest`, e o `package-lock.json` **não** é
publicado. Então o usuário recebe a versão mais nova de cada dependência dentro do range do
`package.json`, enquanto o CI testa as versões travadas no lockfile. Hoje a diferença é
grande no componente central: o lockfile está em `@modelcontextprotocol/server@2.0.0-beta.1`
e o range `^2.0.0-beta.1` resolve para a estável `2.6.0` no usuário. Uma regressão do SDK
chegaria aos usuários antes do CI.

O `package.json` declara `node >=18`, mas as dependências instaladas exigem mais
(`@modelcontextprotocol/server`: `>=20`; `@clack/prompts`: `>=20.12.0`) e o script de teste
usa globs entre aspas que só o test runner do Node 21+ expande. Node 18 e 20 já saíram de
suporte. O `npm audit --omit=dev` aponta 5 advisories "high": `mysql2` (injeção de SQL com
`NO_BACKSLASH_ESCAPES`), `zod` e `ip-address` — os três corrigidos dentro do range atual —
e `tedious` (loop infinito), que só sai com `mssql` 12. Por fim, o workflow de release
dispara em dois eventos (publicação de release **e** push de tag), o que pode rodar o
publish duas vezes.

## Estado atual

- `package.json` (trechos):

```json
"engines": { "node": ">=18" },
...
"dependencies": {
  "@clack/prompts": "^1.6.0",
  "@modelcontextprotocol/server": "^2.0.0-beta.1",
  "cfonts": "^3.3.1",
  "mssql": "^11.0.2",
  "mysql2": "^3.22.5",
  "oracledb": "^7.0.0",
  "pg": "^8.22.0",
  "socks": "^2.8.9",
  "ssh2": "^1.17.0",
  "zod": "^4.4.3"
},
"devDependencies": {
  "@types/mssql": "^12.3.0",
  "@types/node": "^26.1.0",
  ...
}
```
- Verificado em 2026-12-24: `npm view @modelcontextprotocol/server dist-tags` → `latest: 2.6.0`;
  `npm ls` → `@modelcontextprotocol/server@2.0.0-beta.1`, `mssql@11.0.2`, `tedious@18.6.2`.
- O SDK é usado em: `src/index.ts:2-3` (`McpServer` de `@modelcontextprotocol/server`,
  `serveStdio` de `@modelcontextprotocol/server/stdio`) e em `src/mcp/register.ts:46-48`,
  que embrulha `registerTool` com `Object.create(realServer)` — ponto sensível a mudança do SDK.
- `mssql` é importado em um único arquivo: `src/infrastructure/sqlserver/sqlserver-connection.ts`
  (usa `sql.config`, `sql.ConnectionPool`, `pool.request()`, `req.input`, `req.query`,
  opções `server`, `port`, `database`, `user`, `password`, `pool.max`, `requestTimeout`,
  `options.encrypt`, `options.trustServerCertificate`, `options.instanceName`).
- `.github/workflows/ci.yml`:

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```
  (sem bloco `permissions`).
- `.github/workflows/release.yml:3-8`:

```yaml
on:
  release:
    types: [published]
  push:
    tags:
      - 'v*'
```
  O job tem `permissions: contents: read, id-token: write`, usa `actions/checkout@v4` e
  `actions/setup-node@v4`, e publica com `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`.
  `docs/release.md:38-46` documenta o release **por tag** (`git tag v1.2.0 && git push origin v1.2.0`).

**Decisões documentadas que este plano NÃO muda**: versão derivada da tag (o `sed` de
`__VERSION__` e o `npm version` no workflow); plugin sem campo `version`; `npx -y dba-master@latest`.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Testes | `npm test` | `fail 0` |
| Build | `npm run build` | exit 0 |
| Auditoria | `npm audit --omit=dev` | ver passos |

Nota: `src/index.test.ts` pode estourar o timeout de 20 s em máquina carregada; rode-o
isolado (`npx tsx --test src/index.test.ts`) antes de concluir que quebrou.

## Escopo

**Em escopo**:
- `package.json`, `package-lock.json`
- `.github/workflows/ci.yml`, `.github/workflows/release.yml`
- `src/infrastructure/sqlserver/sqlserver-connection.ts` (só se a subida do `mssql` exigir ajuste de tipos)

**Fora de escopo**:
- Subir major de `oracledb`, `ssh2` ou TypeScript.
- Trocar o `NPM_TOKEN` por trusted publishing (OIDC) — exige configuração do mantenedor no npm; ver Notas.
- Mover `@clack/prompts`/`cfonts` para fora de `dependencies` (a CLI e o servidor são o mesmo pacote).
- `docs/release.md` — plano 011.

## Fluxo git

- Branch: `chore/dependencias-node-release`
- Um commit por passo, conventional commits em pt-BR, ex.:
  `chore(deps): subir @modelcontextprotocol/server para a 2.x estável`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: SDK MCP estável

`npm install @modelcontextprotocol/server@^2.6.0`

**Verificar**: `npm ls @modelcontextprotocol/server` → `2.6.x`; `npm run typecheck` → exit 0;
`npx tsx --test src/index.test.ts` → `fail 0` (esse arquivo sobe o servidor de verdade e
confere `initialize`, `tools/list` e as annotations — é o teste que prova a compatibilidade).

### Passo 2: atualizar o lockfile dentro dos ranges

`npm update`

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`;
`npm audit --omit=dev` → os únicos pacotes listados são `tedious` (via `mssql`), sem
`mysql2`, `zod` nem `ip-address`.

Depois, fixe o piso do `mysql2` na versão instalada:
`npm install mysql2@^$(node -p "require('./node_modules/mysql2/package.json').version")`

**Verificar**: `git diff package.json` mostra o `mysql2` com piso novo e nada mais além do passo 1.

### Passo 3: `mssql` 12

`npm install mssql@^12`

**Verificar**: `npm run typecheck` → exit 0;
`npx tsx --test src/infrastructure/sqlserver/sqlserver-provider.test.ts` → `fail 0`;
`npm audit --omit=dev` → `found 0 vulnerabilities` (ou nenhuma de severidade high/critical).

Se o typecheck falhar **somente** em `sqlserver-connection.ts`, ajuste os tipos ali sem
mudar comportamento. Qualquer erro fora desse arquivo é condição de PARADA.

### Passo 4: Node mínimo real

- `package.json`: `"engines": { "node": ">=22" }`.
- `npm install --save-dev @types/node@^22` (os tipos não devem ser mais novos que o runtime mínimo).

**Verificar**: `npm run typecheck` → exit 0 (se falhar por API ausente nos tipos do Node 22,
é condição de PARADA: significa que o código usa API mais nova que o mínimo declarado).

### Passo 5: CI na matriz do mínimo e do LTS atual

Em `.github/workflows/ci.yml`:

```yaml
permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: [22, 24]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

**Verificar**: `node -e "require('node:fs').readFileSync('.github/workflows/ci.yml','utf8')"` → exit 0;
`grep -n "node-version: \[22, 24\]" .github/workflows/ci.yml` → 1 linha.

### Passo 6: um gatilho só no release

Em `.github/workflows/release.yml`, remova o gatilho `release: published` e mantenha só:

```yaml
on:
  push:
    tags:
      - 'v*'
```
Não altere o restante do job.

**Verificar**: `grep -n "published" .github/workflows/release.yml` → nada.

### Passo 7: verificação final

**Verificar**: `npm ci && npm run typecheck && npm test && npm run build` → tudo com exit 0.

## Plano de testes

- Nenhum teste novo. A segurança deste plano vem da suíte existente rodando com as versões novas.
- Sem cobertura: conexão real com SQL Server usando `mssql` 12. Registre no PR:
  "validar `list_tables`/`describe_table` num SQL Server real (ou container) antes do release".

## Critérios de conclusão

- [ ] `npm ci && npm run typecheck && npm test && npm run build` saem com 0
- [ ] `npm ls @modelcontextprotocol/server` mostra `2.6` ou superior, sem `beta`
- [ ] `npm audit --omit=dev` não lista severidade high nem critical
- [ ] `node -p "require('./package.json').engines.node"` imprime `>=22`
- [ ] `grep -c "published" .github/workflows/release.yml` imprime `0`
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 010 atualizada em `plans/README.md`

## Condições de PARADA

- O Passo 1 quebrar `src/index.test.ts` (incompatibilidade do SDK estável com o embrulho de
  `registerTool` em `src/mcp/register.ts`): reverta o passo e relate a mensagem de erro.
- O Passo 3 exigir mudança fora de `sqlserver-connection.ts`, ou exigir mudar o
  comportamento de `parseSqlServerUrl` (os testes de URL em `sqlserver-provider.test.ts` falham).
- `npm update` subir alguma dependência para fora do range declarado (não deveria; se
  acontecer, pare).
- O Passo 4 falhar no typecheck por API inexistente no Node 22.

## Notas de manutenção

- **Para o mantenedor (não é tarefa do executor)**: o pacote roda na máquina de cada
  usuário a cada boot do agente, num processo que tem as credenciais de banco. Vale
  endurecer o publish: trusted publishing do npm (OIDC, sem `NPM_TOKEN` de longa duração),
  ambiente protegido no GitHub para o job de publish, e actions fixadas por SHA de commit
  em vez de tag (`actions/checkout@<sha>`).
- Como o lockfile não é publicado, o desvio entre "o que o CI testa" e "o que o usuário
  instala" reaparece com o tempo. Um job agendado que rode `npm install` sem lockfile +
  `npm test` detecta isso cedo.
- `docs/release.md:60` cita "Node 20" e `npm install` — corrigido no plano 011.
- Revisor: olhar o diff de `package-lock.json` só pelos pacotes de topo; conferir que
  `engines` e `@types/node` ficaram no mesmo major.
