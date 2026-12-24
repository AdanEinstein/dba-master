# Plano 002: `run_sql` de escrita persiste no Oracle e informa linhas afetadas

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/infrastructure src/mcp/tools/run-sql.tool.ts src/domain/types.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: M
- **Risco**: MÉDIO (escritas no Oracle que hoje somem passam a persistir — é o comportamento documentado de `readOnly: false`)
- **Depende de**: nenhum
- **Categoria**: bug
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

Numa conexão liberada para escrita (`readOnly: false`), o agente roda `UPDATE`/`INSERT`/
`DELETE` pelo `run_sql`. Hoje: (1) no Oracle o DML executa sem commit e a conexão volta
ao pool, que faz rollback — a tool responde sucesso e nada foi gravado; (2) em todos os
engines a resposta é `{"cols":[],"rows":[],"count":0}`, que o agente lê como "0 linhas
afetadas" e tende a repetir; (3) no Postgres, um texto com dois statements separados por
`;` executa os dois e depois a tool falha com um `TypeError`, então o agente vê erro para
uma escrita que entrou. Além disso, `compile_object` deixa `ALTER SESSION` e o teto de
tempo vazarem entre a sessão de deploy e as conexões do pool.

## Estado atual

- `src/mcp/tools/run-sql.tool.ts:31-35` — o ramo de DML existe, mas nunca dispara porque
  todo provider devolve `rows` como array:

```ts
const r = await db.runSql(sql, maxRows);
// Sem rows = DML/DDL. Com rows: colunar, e truncated se bateu no teto do driver.
if (!r.rows) return jsonResult({ rowCount: r.rowCount });
const cap = maxRows ?? 200;
return jsonResult({ ...tabular(r.rows, cap), ...(r.rows.length >= cap ? { truncated: true } : {}) });
```

- `src/domain/types.ts:174-177` — `export interface RunSqlResult { rows?: Record<string, unknown>[]; rowCount: number; }`
- **Oracle**
  - `src/infrastructure/oracle/oracle-connection.ts:50-65` — `query()` executa sem
    `autoCommit` e fecha a conexão; o comentário da linha 69 confirma: "query() devolve a
    conexão ao pool sem commit". O driver faz rollback de transação aberta no `close()`.
  - `src/infrastructure/oracle/oracle-connection.ts:72-79` — `session()`:

```ts
async session<T>(fn: (exec: <R>(sql: string) => Promise<R[]>) => Promise<T>): Promise<T> {
  const conn = await (await this.getPool()).getConnection();
  try {
    return await fn(async <R>(sql: string) => (await conn.execute<R>(sql, [], { autoCommit: true })).rows ?? []);
  } finally {
    await conn.close();
  }
}
```
    `query()` (linha 58) grava `conn.callTimeout = this.cfg.queryTimeoutMs` na conexão do
    pool; `session()` nunca zera. Logo um script de deploy pode herdar o teto de 60 s,
    contrariando a doc ("Scripts de deploy do `compile_object` não têm teto",
    docs/instalacao.md:86). E um `ALTER SESSION SET CURRENT_SCHEMA` do script volta ao
    pool junto com a conexão, afetando `run_sql` posteriores.
  - `src/infrastructure/oracle/oracle-queries.ts:400-402` — `runSql(sql, maxRows)` chama `this.conn.query(sql, {}, { maxRows })`.
  - `src/infrastructure/oracle/oracle-provider.ts:193-196`:
    `const rows = await this.q.runSql(sql, maxRows); return { rows, rowCount: rows.length };`
- **Postgres**
  - `src/infrastructure/postgres/pg-connection.ts:41-45` — `query()` faz `pool.query(sql, params)` e devolve `r.rows`.
  - `src/infrastructure/postgres/pg-queries.ts:389-391` — `runSql(sql)` chama `this.conn.query(sql, [])`.
    Com params vazios o driver `pg` usa o protocolo simples, que aceita vários statements
    num texto e devolve um **array** de resultados; `r.rows` fica `undefined`.
  - `src/infrastructure/postgres/pg-provider.ts:173-178`:
    `const rows = (await this.q.runSql(sql)).slice(0, maxRows); return { rows, rowCount: rows.length };`
  - O driver instalado aceita `queryMode: "extended"` na config da query
    (`node_modules/pg/lib/query.js:36`); nesse modo o servidor rejeita texto com mais de
    um statement **antes** de executar qualquer um.
- **MySQL**
  - `src/infrastructure/mysql/mysql-provider.ts:287-291`:

```ts
async runSql(sql: string, maxRows = 200): Promise<RunSqlResult> {
  const raw = await this.conn.query<any>(sql);
  const rows = Array.isArray(raw) ? raw.slice(0, maxRows) : [];
  return { rows, rowCount: Array.isArray(raw) ? raw.length : (raw as any).affectedRows || 0 };
}
```
- **SQL Server**
  - `src/infrastructure/sqlserver/sqlserver-connection.ts:66-72` — `query()` devolve `r.recordset ?? []`; descarta `r.rowsAffected` (array de números, um por statement).
  - `src/infrastructure/sqlserver/sqlserver-queries.ts:380` — `runSql(sql)`.
  - `src/infrastructure/sqlserver/sqlserver-provider.ts:165-170` — mesmo formato do Postgres.
- Chamadores de `db.runSql` que dependem de `rows` opcional e **já** tratam ausência:
  `monitor.tool.ts:299`, `ora-monitor.tool.ts:278`, `mysql-monitor.tool.ts:74` (`.rows ?? []`),
  e as três tools de kill (espalham o resultado inteiro).

**Convenções**: comentários/mensagens em pt-BR; `// ponytail:` marca simplificação
deliberada; testes sem banco trocam o método da conexão por um stub — ver
`src/infrastructure/oracle/oracle-provider.test.ts:6-11`:

```ts
function stubbed(answer: (sql: string) => object[]) {
  const p = new OracleProvider({ engine: "oracle", user: "u", connectString: "h/s" }, { connections: {}, cacheDir: "" });
  const calls: string[] = [];
  (p as any).conn.query = async (sql: string) => (calls.push(sql), answer(sql));
  return { p, calls };
}
```

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Um arquivo de teste | `npx tsx --test <arquivo>` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

Nota: `src/index.test.ts` pode estourar o timeout de 20 s em máquina carregada; rode-o
isolado antes de concluir que quebrou.

## Escopo

**Em escopo**:
- `src/infrastructure/oracle/oracle-connection.ts`, `oracle-queries.ts`, `oracle-provider.ts`
- `src/infrastructure/postgres/pg-connection.ts`, `pg-queries.ts`, `pg-provider.ts`
- `src/infrastructure/mysql/mysql-provider.ts`
- `src/infrastructure/sqlserver/sqlserver-connection.ts`, `sqlserver-queries.ts`, `sqlserver-provider.ts`
- `src/infrastructure/run-sql.test.ts` (criar)

**Fora de escopo**:
- `src/mcp/tools/run-sql.tool.ts` — o ramo `if (!r.rows)` já está certo; não mexa.
- A guarda read-only (`isWriteStatement`, `assertWritable`) — plano 001.
- Limitar linhas no servidor para Postgres/MySQL/SQL Server (hoje o corte é no cliente,
  decisão anotada no código com `// ponytail:`) — não mude.
- `query()` de catálogo de qualquer engine: continua sem `autoCommit`.

## Fluxo git

- Branch: `fix/run-sql-escrita`
- Conventional commits em pt-BR, ex.: `fix(oracle): commit do DML executado via run_sql`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

Crie `src/infrastructure/run-sql.test.ts` com um teste por engine. Cada teste instancia o
provider real e troca o método novo da conexão (`run`, criado no Passo 2) por um stub:

- Oracle: stub devolve `{ rowsAffected: 7 }` → `runSql("UPDATE t SET a=1")` devolve
  `{ rowCount: 7 }` e a propriedade `rows` é `undefined`. Stub devolve
  `{ rows: [{ A: 1 }] }` → devolve `{ rows: [{ A: 1 }], rowCount: 1 }`.
- Postgres, MySQL e SQL Server: os mesmos dois cenários, com o formato do stub de cada um
  (definido no Passo 2).

Construtores: `new PgProvider({ engine: "postgres", user: "", connectString: "postgresql://u:p@127.0.0.1:1/db" }, { connections: {}, cacheDir: "" })`
e equivalentes (`mysql://...`, `sqlserver://...`). Criar o provider não conecta.

**Verificar**: `npx tsx --test src/infrastructure/run-sql.test.ts` → falha.

### Passo 2: método `run` em cada conexão

Adicione a cada classe de conexão um método
`run(sql: string, maxRows: number): Promise<{ rows?: Record<string, unknown>[]; affected?: number }>`:

- **Oracle** (`oracle-connection.ts`): mesma estrutura de `query()` (pega conexão, aplica
  `callTimeout`, `finally` fecha), mas executa com `{ maxRows, autoCommit: true }` e
  devolve `{ rows: r.rows, affected: r.rowsAffected }` (em DML/DDL `r.rows` é `undefined`).
- **Postgres** (`pg-connection.ts`): `const r = await pool.query({ text: sql, queryMode: "extended" });`
  devolve `r.fields.length ? { rows: r.rows.slice(0, maxRows) } : { affected: r.rowCount ?? 0 }`.
  Comente: `// extended: o servidor recusa multi-statement antes de executar qualquer um.`
- **MySQL**: não precisa de método novo — o provider já recebe o `ResultSetHeader`.
- **SQL Server** (`sqlserver-connection.ts`): `const r = await pool.request().query(sql);`
  devolve `r.recordset ? { rows: r.recordset.slice(0, maxRows) } : { affected: r.rowsAffected.reduce((a, b) => a + b, 0) }`.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: providers devolvem `rows` só quando há result set

- `oracle-queries.ts`: `runSql` passa a chamar `this.conn.run(sql, maxRows)`.
- `oracle-provider.ts`, `pg-provider.ts`, `sqlserver-provider.ts` — `runSql` vira:

```ts
const r = await this.q.runSql(sql, maxRows);
return r.rows ? { rows: r.rows, rowCount: r.rows.length } : { rowCount: r.affected ?? 0 };
```
  (ajuste `pg-queries.ts` e `sqlserver-queries.ts` para repassar `maxRows` a `conn.run`).
- `mysql-provider.ts`:
  `return Array.isArray(raw) ? { rows: raw.slice(0, maxRows), rowCount: raw.length } : { rowCount: (raw as any).affectedRows ?? 0 };`

Mantenha os comentários `// ponytail:` existentes sobre o corte no cliente.

**Verificar**: `npx tsx --test src/infrastructure/run-sql.test.ts` → `fail 0`.

### Passo 4: isolar a sessão de deploy do Oracle

Em `oracle-connection.ts`, método `session()`: logo após obter `conn`, faça
`conn.callTimeout = 0;` e troque o `finally` por `await conn.close({ drop: true });`.
Comente: `// drop: ALTER SESSION do script não volta ao pool; callTimeout 0: deploy sem teto (documentado).`

**Verificar**: `npx tsx --test src/infrastructure/oracle/oracle-provider.test.ts` → `fail 0`.

### Passo 5: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- `src/infrastructure/run-sql.test.ts`: 8 casos (4 engines × leitura/escrita).
- Modelo estrutural: `src/infrastructure/oracle/oracle-provider.test.ts`.
- Não há banco real no CI: o commit do Oracle e a rejeição de multi-statement no Postgres
  ficam cobertos só por leitura de código. Registre isso no PR.

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`; `src/infrastructure/run-sql.test.ts` tem 8 testes passando
- [ ] `grep -n "autoCommit" src/infrastructure/oracle/oracle-connection.ts` mostra 2 ocorrências de código (em `run` e em `session`)
- [ ] `grep -n "queryMode" src/infrastructure/postgres/pg-connection.ts` retorna 1 linha
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 002 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- O tipo de `pool.query` do `pg` instalado não aceita `queryMode` (erro de typecheck): pare
  e relate a versão (`npm ls pg`) em vez de forçar com cast.
- Algum teste existente de monitor (`monitor.tool.test.ts`, `ora-monitor.tool.test.ts`)
  passa a falhar.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- **Mudança de comportamento para o release notes**: DML via `run_sql` em conexão Oracle
  com `readOnly: false` agora persiste (antes era desfeito em silêncio).
- Com `poolMax: 1`, `compile_object` continua consultando o status em outra conexão do
  pool enquanto a sessão está presa (`oracle-provider.ts:218`) — pode esperar até o
  timeout. Não tratado aqui.
- `truncated` do `run_sql` ainda marca quando o resultado tem exatamente `maxRows`
  linhas (`run-sql.tool.ts:35`); para ficar exato seria preciso buscar `maxRows + 1`.
- Revisor: confirmar que nenhum `query()` de catálogo ganhou `autoCommit`.
