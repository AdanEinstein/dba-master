# Plano 001: A guarda read-only lê o mesmo primeiro token que o banco

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/domain/types.ts src/domain/types.test.ts src/mcp/register.ts src/mcp/tools`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: S
- **Risco**: BAIXO (pode recusar comentários iniciais incomuns; falha fechada)
- **Depende de**: nenhum
- **Categoria**: security
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

A guarda read-only do `run_sql` promete checar o primeiro token do statement. Hoje ela
remove comentários de um jeito diferente do que os bancos fazem, então o token que ela
enxerga pode não ser o token que o banco executa. Resultado: um statement de escrita
pode ser classificado como leitura numa conexão `readOnly: true`. Isso vai além do
limite documentado ("não é um parser SQL"): é o próprio primeiro token sendo lido
errado. No sentido inverso, leituras válidas como `SELECT*FROM t` ou
`(SELECT 1) UNION (SELECT 2)` são bloqueadas como escrita. Além disso, nenhum teste
prova que as cinco tools que mutam chamam a guarda — remover a chamada deixa o CI verde.

## Estado atual

- `src/domain/types.ts` — DTOs e lógica pura; contém `isWriteStatement` (linhas 300–308):

```ts
/** Classifica um statement: true = escrita (DML/DDL/PLSQL), false = leitura (SELECT/WITH/EXPLAIN). */
export function isWriteStatement(sql: string): boolean {
  const cleaned = sql
    .replace(/--[^\n]*/g, " ") // comentários de linha
    .replace(/\/\*[\s\S]*?\*\//g, " ") // comentários de bloco
    .trim();
  const first = cleaned.split(/\s+/)[0]?.toUpperCase() ?? "";
  return !["SELECT", "WITH", "EXPLAIN"].includes(first);
}
```

Três classes de divergência entre a guarda e o banco (descritas em palavras, de propósito):

1. **Ordem de remoção**: `--` é removido no texto inteiro *antes* dos comentários de
   bloco. Um marcador `--` dentro de um comentário de bloco apaga o fechamento `*/` da
   mesma linha, e a guarda passa a tratar como comentário um trecho que o banco executa.
2. **Comentário aninhado**: PostgreSQL e SQL Server aninham `/* /* */ */`; Oracle e MySQL
   não. A regex não aninha. Qualquer escolha fixa erra em metade dos engines.
3. **Comentário executável do MySQL/MariaDB** (`/*! ... */` e `/*M! ... */`): a guarda
   descarta; o servidor executa o conteúdo.

- `src/domain/types.test.ts` — script de asserts no nível do módulo (não usa `test()`).
  Trecho atual (linhas 63–74):

```ts
// Guarda de escrita: SELECT/WITH/EXPLAIN são leitura; resto é escrita
assert.equal(isWriteStatement("SELECT * FROM t"), false);
assert.equal(isWriteStatement("  select 1 from dual"), false);
assert.equal(isWriteStatement("WITH x AS (SELECT 1 FROM dual) SELECT * FROM x"), false);
assert.equal(isWriteStatement("-- comentário\nSELECT 1 FROM dual"), false);
assert.equal(isWriteStatement("/* bloco */ SELECT 1 FROM dual"), false);
assert.equal(isWriteStatement("INSERT INTO t VALUES (1)"), true);
```

- Onde a guarda é chamada (cada linha é o único portão antes da mutação):
  - `src/mcp/tools/run-sql.tool.ts:30` — `if (isWriteStatement(sql)) assertWritable(cfg, name, "escrita (só SELECT/WITH/EXPLAIN)");`
  - `src/mcp/tools/compile-object.tool.ts:41` — `assertWritable(cfg, conn, "compile_object");`
  - `src/mcp/tools/kill-session.tool.ts:33`, `ora-kill-session.tool.ts:35`, `mysql-kill-session.tool.ts:31`
- `src/mcp/register.ts:44-48` — `registerTools(realServer, provider, cfg)` chama
  `realServer.registerTool(name, { ...config, annotations }, cb)` para cada tool. Um
  servidor falso só precisa de um método `registerTool(name, config, cb)`.
- `src/mcp/shared.ts:17-24` — `assertWritable` lança `Conexão "<nome>" é read-only: ...`
  quando `cfg.connections[name]?.readOnly !== false`.

**Decisão documentada que este plano NÃO muda** (README.md:129, docs/tools.md:68-70):
"a guarda read-only checa o primeiro token do statement (não é um parser SQL)". Continua
sendo só o primeiro token. `WITH ... DELETE`, `EXPLAIN ANALYZE <DML>` e afins seguem
passando — isso é a premissa documentada, tratada à parte em `plans/README.md`.

**Convenções do repo**: comentários e mensagens em pt-BR; simplificações deliberadas
levam um comentário `// ponytail: ...`; testes com `node:test` + `node:assert/strict`,
arquivo `*.test.ts` ao lado da fonte.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0, sem erros |
| Um arquivo de teste | `npx tsx --test src/domain/types.test.ts` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

Nota: `src/index.test.ts` ("servidor encerra quando o stdin fecha") tem timeout de 20 s
e pode estourar em máquina carregada. Se só ele falhar, rode-o isolado
(`npx tsx --test src/index.test.ts`) antes de concluir que algo quebrou.

## Escopo

**Em escopo**:
- `src/domain/types.ts` (só a função `isWriteStatement`)
- `src/domain/types.test.ts`
- `src/mcp/tools/write-gate.test.ts` (criar)

**Fora de escopo** (não toque):
- `src/mcp/shared.ts` (`assertWritable`) — está correto e testado.
- Qualquer tentativa de parsear SQL além do primeiro token.
- `src/infrastructure/oracle/plsql-source.ts` — tem um `LEADING_COMMENTS` parecido, usado
  só pelo splitter de scripts; não reutilize nem altere.

## Fluxo git

- Branch: `fix/guarda-read-only-primeiro-token`
- Commits no estilo do repo (conventional commits em pt-BR), ex.:
  `fix(config): resolver env vars persistidas quando o cliente MCP não herda o ambiente`
- Não faça push nem abra PR sem instrução do operador.

## Passos

### Passo 1: escrever os testes que falham

Em `src/domain/types.test.ts`, logo após os asserts existentes de `isWriteStatement`,
adicione asserts para os casos abaixo. Construa as strings você mesmo a partir da
descrição; use verbos neutros como `UPDATE t SET a=1`.

Devem ser **leitura** (`false`):
- `SELECT*FROM t` (sem espaço após SELECT)
- `select(1)`
- `(SELECT 1) UNION (SELECT 2)`
- `/* a */ -- b` + quebra de linha + `SELECT 1`
- `EXPLAIN SELECT 1`

Devem ser **escrita** (`true`):
- Caso A: comentário de bloco cujo conteúdo é só o marcador de comentário de linha,
  seguido, na mesma linha, de um statement de escrita.
- Caso B: um comentário de bloco que contém outra abertura de comentário de bloco, em
  qualquer disposição (com ou sem `SELECT` depois).
- Caso C: texto que começa com comentário executável do MySQL (`/*!` e `/*M!`).
- Comentário de bloco não terminado.
- `--` colado numa palavra, sem espaço depois (o MySQL não trata como comentário).
- Texto que é só comentário, sem statement.
- `SELECT_X` e `SELECTX` (palavra que apenas começa com SELECT).
- String vazia e string só com espaços.

**Verificar**: `npx tsx --test src/domain/types.test.ts` → falha (casos novos não passam).

### Passo 2: substituir a implementação por um scanner da esquerda para a direita

Troque o corpo de `isWriteStatement` por este formato:

```ts
export function isWriteStatement(sql: string): boolean {
  // ponytail: continua sendo guarda por primeiro token, não parser SQL. O scanner só
  // garante que o token lido aqui é o mesmo que o banco vai executar; na dúvida, escrita.
  let i = 0;
  for (;;) {
    while (i < sql.length && /[\s(]/.test(sql[i])) i++;
    if (sql.startsWith("--", i)) {
      const next = sql[i + 2];
      if (next !== undefined && !/\s/.test(next)) return true; // MySQL: "--x" não é comentário
      const nl = sql.indexOf("\n", i);
      if (nl < 0) return true; // só comentário
      i = nl + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      if (sql[i + 2] === "!" || sql.startsWith("M!", i + 2)) return true; // executável no MySQL/MariaDB
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) return true; // não terminado
      if (sql.slice(i + 2, end).includes("/*")) return true; // aninhado: engines divergem
      i = end + 2;
      continue;
    }
    break;
  }
  const word = /^[A-Za-z_][\w$#]*/.exec(sql.slice(i))?.[0].toUpperCase() ?? "";
  return !["SELECT", "WITH", "EXPLAIN"].includes(word);
}
```

Mantenha a assinatura e o JSDoc. Não adicione dependências.

**Verificar**: `npx tsx --test src/domain/types.test.ts` → `fail 0`.

### Passo 3: provar que as cinco tools estão ligadas à guarda

Crie `src/mcp/tools/write-gate.test.ts`. Estrutura:

- Servidor falso: `const handlers = new Map<string, Function>(); const server = { registerTool: (name: string, _cfg: unknown, cb: Function) => handlers.set(name, cb) };`
- Banco falso por teste: objeto com `engine`, `capabilities: { packages: false, scheduledJobs: false }`,
  `runSql` e `compileObject` que incrementam um contador e retornam `{ rows: [], rowCount: 0 }` / `[]`.
- Provider falso: `{ getProvider: () => db, resolveConnectionName: () => "ro", getAvailableConnections: () => ["ro"] }`.
- Config: `{ cacheDir: "", connections: { ro: { readOnly: true } } }` (cast `as unknown as Config`).
- Chame `registerTools(server as any, provider as any, cfg)` de `../register.js`.
- Para cada linha da tabela, chame `handlers.get(tool)!(args)` e verifique:
  o resultado tem `isError === true`, o texto contém `é read-only`, e o contador de
  `runSql`/`compileObject` continua 0.

| tool | `db.engine` | args |
|---|---|---|
| `run_sql` | `postgres` | `{ sql: "UPDATE t SET a=1" }` |
| `compile_object` | `oracle` | `{ name: "PKG_X" }` |
| `pg_kill_session` | `postgres` | `{ pid: 1, mode: "cancel" }` |
| `ora_kill_session` | `oracle` | `{ sid: 1, serial: 1, mode: "kill" }` |
| `mysql_kill_session` | `mysql` | `{ connectionId: 1, mode: "query" }` |

Adicione um caso positivo: `run_sql` com `{ sql: "SELECT 1" }` na mesma conexão read-only
chama `runSql` exatamente uma vez e não retorna `isError`.

**Verificar**: `npx tsx --test src/mcp/tools/write-gate.test.ts` → `fail 0`, 6 testes.

### Passo 4: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- `src/domain/types.test.ts`: casos de leitura e escrita do Passo 1 (regressão das três
  classes + falsos bloqueios).
- `src/mcp/tools/write-gate.test.ts`: 5 tools bloqueadas em conexão read-only + 1 leitura
  liberada. Modelo estrutural: `src/mcp/shared.test.ts` (uso de `test()` e `Config` falso).

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`
- [ ] `grep -n "replace(/--" src/domain/types.ts` não retorna nada
- [ ] `src/mcp/tools/write-gate.test.ts` existe e passa com 6 testes
- [ ] `git status` mostra só os três arquivos em escopo
- [ ] Linha do plano 001 atualizada em `plans/README.md`

## Condições de PARADA

- O corpo de `isWriteStatement` não bate com o trecho de "Estado atual".
- Algum assert **já existente** em `src/domain/types.test.ts` passa a falhar com o novo scanner.
- Uma das cinco tools não retorna erro read-only no Passo 3 (isso é um bug real de
  wiring: relate, não corrija dentro deste plano).
- A verificação de um passo falha duas vezes após uma tentativa razoável de correção.

## Notas de manutenção

- A guarda continua sem cobrir statements que começam com token permitido e ainda assim
  escrevem (CTE com DML, `EXPLAIN ANALYZE` de DML, multi-statement, `SELECT ... INTO`,
  função com efeito colateral). Isso é a premissa documentada; a camada de defesa real é
  transação/sessão read-only no engine — ver "Premissas a revisitar" em `plans/README.md`.
- Ao adicionar uma tool que muta, inclua-a na tabela de `write-gate.test.ts` e no mapa
  `NOT_READ_ONLY` de `src/mcp/register.ts`.
- Revisor: confira que nenhum caso de teste novo espera `false` para algo que não comece,
  de fato, com SELECT/WITH/EXPLAIN.
