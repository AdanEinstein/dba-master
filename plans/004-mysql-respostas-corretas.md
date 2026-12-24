# Plano 004: MySQL devolve relacionamentos, describe, DDL e locks corretos

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/infrastructure/mysql src/mcp/tools/mysql-monitor.tool.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: M
- **Risco**: BAIXO–MÉDIO (arquivos `.ts` gerados para MySQL mudam; SQL de locks não é validável sem banco)
- **Depende de**: nenhum
- **Categoria**: bug
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

O adapter MySQL é o único sem nenhum teste de provider e acumulou respostas erradas que
parecem certas: `get_relationships` diz que a tabela é referenciada por ela mesma;
`infer_relationships` não encontra nada em qualquer schema com duas ou mais tabelas com
PK; `describe_table` sem `schema` mistura colunas de tabelas homônimas de bancos
diferentes; comentários de coluna nunca chegam ao `.ts`; `get_ddl` de view devolve
sucesso sem o campo `ddl`; e o check `blocking_locks` usa uma view removida no MySQL 8.
O agente usa essas respostas para decidir o impacto de `UPDATE`/`DELETE` em massa.

## Estado atual

Arquivos:
- `src/infrastructure/mysql/mysql-provider.ts` — adapter (296 linhas)
- `src/infrastructure/mysql/mysql-queries.ts` — SQL sobre `information_schema` (224 linhas)
- `src/mcp/tools/mysql-monitor.tool.ts` — tool `mysql_monitor` (80 linhas)
- **Não existe** `src/infrastructure/mysql/*.test.ts`.

**(a) FKs de entrada apontam para a própria tabela** — `mysql-provider.ts:126-157`:

```ts
private groupFks(rows: MysqlFkRow[]): ForeignKey[] {
  ...
      fk = {
        constraintName: r.constraint_name,
        columns: [],
        referencedTable: r.r_table,
        referencedColumns: [],
        referencedOwner: r.r_owner,
      };
  ...
}

async getRelationships(table: string, schema?: string): Promise<Relationships> {
  const outRows = await this.queries.findFks(table, schema, "outgoing");
  const incRows = await this.queries.findFks(table, schema, "incoming");
  const owner = schema ?? (outRows[0]?.owner || incRows[0]?.owner || "");
  return { owner, tableName: table, outgoing: this.groupFks(outRows), incoming: this.groupFks(incRows) };
}
```
`MysqlFkRow` (`mysql-queries.ts:10-13`) tem `owner`/`table_name` (tabela filha) e
`r_owner`/`r_table` (tabela referenciada). Nos outros engines existe um `groupIncoming`
separado que usa a filha — `src/infrastructure/postgres/pg-provider.ts:268-279`:

```ts
/** Entrada: columns = colunas da tabela filha; referencedColumns = colunas desta tabela. */
function groupIncoming(rows: PgFkRow[]): ForeignKey[] {
  ...
      fk = { constraintName: r.constraint_name, columns: [], referencedOwner: r.owner, referencedTable: r.table_name, referencedColumns: [] };
```
`getRelationships` também não verifica se a tabela existe: nome errado devolve listas vazias.

**(b) Join de PK duplica linhas** — `mysql-queries.ts:164-175`:

```ts
FROM information_schema.KEY_COLUMN_USAGE kcu
JOIN information_schema.TABLE_CONSTRAINTS tc
  ON kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME AND kcu.TABLE_SCHEMA = tc.TABLE_SCHEMA
WHERE tc.CONSTRAINT_TYPE = '${type}' AND ${sc}
```
Toda PK do MySQL se chama `PRIMARY`. Sem `TABLE_NAME` no join, cada coluna de PK aparece
uma vez por tabela com PK. `src/domain/infer-relationships.ts:46-52` conta colunas por
PK e descarta as "compostas" → todas são descartadas → zero inferências.

**(c) describe mistura schemas e usa nomes de campo errados** — `mysql-provider.ts:74-98`:

```ts
const tRows = await this.queries.findTables(schema, table);
const tbl = tRows.find((r) => r.table_name.toLowerCase() === table.toLowerCase());
if (!tbl) { throw new Error(`Tabela ${schema ? schema + "." : ""}${table} não encontrada no MySQL.`); }

const cRows = await this.queries.findColumns(table, schema);
const columns: ColumnInfo[] = cRows.map((c) => ({
  name: c.column_name,
  dataType: c.data_type,
  tsType: this.typeToTs(c.data_type),
  nullable: c.nullable.toUpperCase() === "YES",
  maxLength: c.data_length,
  precision: c.data_precision,
  scale: c.data_scale,
  defaultValue: c.data_default,
  comments: c.comments,
}));

const fkRows = await this.queries.findFks(table, schema, "outgoing");
const pkRows = await this.queries.findPrimaryKey(tbl.table_name, tbl.owner);
```
`findColumns` e `findFks` recebem o `schema` original (pode ser `undefined`), não
`tbl.owner`. O mesmo mapeamento de colunas está copiado em `describeView` (linhas 187–198).
O DTO esperado — `src/domain/types.ts:6-16`:

```ts
export interface ColumnInfo {
  name: string;
  dataType: string;
  nullable: boolean;
  dataLength?: number;
  dataPrecision?: number | null;
  dataScale?: number | null;
  dataDefault?: string | null;
  /** COMMENT ON COLUMN (all_col_comments). */
  comment?: string | null;
}
```
O compilador não acusa porque o tipo de retorno do `.map` é inferido. O Postgres resolve
ambiguidade assim (`pg-provider.ts:196-200`) — copie a mensagem:

```ts
throw new Error(`${label} ${name} existe em múltiplos schemas: ${uniq.map((r) => r.owner).join(", ")}. Informe 'schema'.`);
```

**(d) `get_ddl`** — `mysql-provider.ts:208-229`:

```ts
const isView = objectType?.toUpperCase() === 'VIEW';
const type = isView ? 'VIEW' : 'TABLE';
const target = schema ? `${schema}.${name}` : name;
try {
  const rows = await this.conn.query<any>(`SHOW CREATE ${type} ${target}`);
  ...
  const ddl = isView ? row['Create View'] : row['Create Table'];
```
Sem autodetecção (view sem `objectType` → `ddl` indefinido), identificador concatenado sem
crase, qualquer outro `objectType` tratado como TABLE.

**(e) `mysql_monitor`** — `mysql-monitor.tool.ts:22-36,74`:

```ts
long_transactions: () => `
  SELECT trx_id, trx_state, trx_started, trx_query, trx_operation_state, trx_tables_in_use, trx_tables_locked, trx_rows_locked, trx_rows_modified
  FROM information_schema.innodb_trx
  WHERE trx_state = 'RUNNING' AND trx_started < NOW() - INTERVAL 1 MINUTE
  ORDER BY trx_started ASC
`,
blocking_locks: () => `
  SELECT r.trx_id waiting_trx_id, r.trx_mysql_thread_id waiting_thread,
         r.trx_query waiting_query,
         b.trx_id blocking_trx_id, b.trx_mysql_thread_id blocking_thread,
         b.trx_query blocking_query
  FROM information_schema.innodb_lock_waits w
  INNER JOIN information_schema.innodb_trx b ON b.trx_id = w.blocking_trx_id
  INNER JOIN information_schema.innodb_trx r ON r.trx_id = w.requesting_trx_id
`,
...
return jsonResult({ check, ...tabular((await db.runSql(sqlFn(), 100)).rows ?? []) });
```
`information_schema.innodb_lock_waits` foi removida no MySQL 8.0.1 (segue existindo em
MariaDB e 5.7). O teto de 100 linhas fica abaixo do limite de 200 do `tabular`, então o
corte nunca é sinalizado; `pg_monitor` e `ora_monitor` buscam 1000
(`monitor.tool.ts:299`, `ora-monitor.tool.ts:278`). `long_transactions` não traz
`trx_mysql_thread_id`, o id que `mysql_kill_session` pede.

**Padrão de teste sem banco** — `src/infrastructure/oracle/oracle-provider.test.ts:6-11`:

```ts
function stubbed(answer: (sql: string) => object[]) {
  const p = new OracleProvider({ engine: "oracle", user: "u", connectString: "h/s" }, { connections: {}, cacheDir: "" });
  const calls: string[] = [];
  (p as any).conn.query = async (sql: string) => (calls.push(sql), answer(sql));
  return { p, calls };
}
```

**Convenções**: pt-BR; `// ponytail:` para simplificação deliberada; funções auxiliares
de agrupamento ficam no fim do arquivo do provider (como nos outros engines).

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Um arquivo de teste | `npx tsx --test src/infrastructure/mysql/mysql-provider.test.ts` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

## Escopo

**Em escopo**:
- `src/infrastructure/mysql/mysql-provider.ts`
- `src/infrastructure/mysql/mysql-queries.ts`
- `src/infrastructure/mysql/mysql-provider.test.ts` (criar)
- `src/mcp/tools/mysql-monitor.tool.ts`

**Fora de escopo**:
- `typeToTs` do MySQL (linhas 39–45): a interface descreve o schema, não o driver; não mude.
- `src/domain/types.ts` e `src/domain/infer-relationships.ts`.
- `mysql-connection.ts`.
- Novos checks ou parâmetros (`limit`, `orderBy`) no `mysql_monitor` — é item de direção.
- `get_ddl` para PROCEDURE/FUNCTION/TRIGGER/EVENT — fora deste plano.

## Fluxo git

- Branch: `fix/mysql-respostas-corretas`
- Conventional commits em pt-BR, ex.: `fix(mysql): FKs de entrada reportam a tabela filha`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

Crie `src/infrastructure/mysql/mysql-provider.test.ts` com o helper `stubbed` adaptado
(`new MysqlProvider({ engine: "mysql", user: "", connectString: "mysql://u:p@127.0.0.1:1/db" }, { connections: {}, cacheDir: "" })`;
o stub substitui `(p as any).conn.query`, que recebe `(sql, params)`).

Casos:
1. **incoming**: stub responde à query de FKs com
   `{ constraint_name: "fk_p", owner: "app", table_name: "child", column_name: "parent_id", position: 1, r_owner: "app", r_table: "parent", r_column: "id" }`
   quando o SQL contém `REFERENCED_TABLE_NAME = ?`. Esperado em
   `getRelationships("parent", "app")`: `incoming[0].referencedTable === "child"`,
   `columns` = `["parent_id"]`, `referencedColumns` = `["id"]`.
2. **join de PK**: capture o SQL de `inventoryKeyColumns` e verifique que contém
   `kcu.TABLE_NAME = tc.TABLE_NAME`.
3. **ambiguidade**: `findTables` devolve `users` em `app` e em `app_old`;
   `describeTable("users")` rejeita com `/múltiplos schemas/`.
4. **owner canônico**: com `schema` omitido e uma única tabela `app.users`, todas as
   queries seguintes de `describeTable` recebem `"app"` nos params (verifique os `params`
   capturados).
5. **comentário**: linha de coluna com `comments: "chave"` → `columns[0].comment === "chave"`
   e as chaves `maxLength`, `defaultValue`, `comments`, `tsType` não existem no objeto.
6. **tabela inexistente em getRelationships**: `findTables` devolve `[]` → rejeita com `/não encontrada/`.
7. **get_ddl de view sem objectType**: a query de detecção devolve tipo VIEW e o
   `SHOW CREATE VIEW` devolve `{ "Create View": "CREATE VIEW ..." }` → `ddl` definido e
   `objectType === "VIEW"`; o SQL emitido tem os identificadores entre crases.
8. **get_ddl com objectType não suportado** (`"PROCEDURE"`): rejeita com mensagem que
   lista `TABLE, VIEW`.

**Verificar**: `npx tsx --test src/infrastructure/mysql/mysql-provider.test.ts` → falha.

### Passo 2: resolver o objeto antes de consultar

No provider, crie um método privado `resolveTable(table, schema)` que chama
`this.queries.findTables(schema, table)`, filtra por nome exato (case-insensitive), lança
`Tabela ... não encontrada no MySQL.` se vazio e a mensagem de "múltiplos schemas" (texto
do Postgres acima) se houver mais de um `owner` distinto; devolve `{ owner, table_name }`.
Faça o equivalente para views (`resolveView`, sobre `findViews`).

Use o resultado em `describeTable`, `describeView` e `getRelationships`: toda query
seguinte recebe `tbl.table_name` e `tbl.owner` (nunca o `table`/`schema` originais).

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: `groupIncoming` e mapeamento único de colunas

- Adicione no fim de `mysql-provider.ts` uma função `groupIncoming(rows: MysqlFkRow[]): ForeignKey[]`
  igual a `groupFks`, mas com `referencedOwner: r.owner` e `referencedTable: r.table_name`.
  Use-a em `getRelationships` para `incRows`.
- Extraia `function mapColumns(rows: MysqlColumnRow[]): ColumnInfo[]` com **tipo de retorno
  anotado no callback** (`(c): ColumnInfo => ({ ... })`) e os campos do DTO:
  `name`, `dataType`, `nullable`, `dataLength`, `dataPrecision`, `dataScale`, `dataDefault`, `comment`.
  Use-a em `describeTable` e `describeView` (remove a duplicação).

**Verificar**: `npm run typecheck` → exit 0.

### Passo 4: join de PK

Em `mysql-queries.ts`, `inventoryKeyColumns`: acrescente `AND kcu.TABLE_NAME = tc.TABLE_NAME` ao `ON`.

**Verificar**: `grep -n "kcu.TABLE_NAME = tc.TABLE_NAME" src/infrastructure/mysql/mysql-queries.ts` → 1 linha.

### Passo 5: `get_ddl` com detecção e crases

Em `getDdl`:
- Se `objectType` vier e não for `TABLE` nem `VIEW` (case-insensitive), lance
  `get_ddl no MySQL suporta TABLE e VIEW; recebido '<tipo>'.`
- Se `objectType` for omitido: tente `resolveTable`; se não achar, `resolveView`; se nenhum,
  `Objeto não encontrado: <nome>`.
- Monte o alvo com crases: `` const q = (s: string) => "`" + s.replace(/`/g, "``") + "`"; ``
  e `SHOW CREATE ${type} ${q(owner)}.${q(name)}`.
- Devolva `owner` resolvido (não `schema || ""`).

**Verificar**: `npx tsx --test src/infrastructure/mysql/mysql-provider.test.ts` → `fail 0`, 8 testes.

### Passo 6: `mysql_monitor`

Em `mysql-monitor.tool.ts`:
- `long_transactions`: inclua `trx_mysql_thread_id` na lista de colunas (logo após `trx_id`).
- `blocking_locks`: mantenha a query atual como `BLOCKING_LOCKS_LEGACY` e crie
  `BLOCKING_LOCKS_MYSQL8`, idêntica nas colunas, trocando a origem por
  `performance_schema.data_lock_waits w` com
  `b.trx_id = w.BLOCKING_ENGINE_TRANSACTION_ID` e `r.trx_id = w.REQUESTING_ENGINE_TRANSACTION_ID`.
  No handler, para `check === "blocking_locks"`: tente a do MySQL 8; se lançar, tente a
  legada; se a legada também lançar, propague o erro da **primeira**. Comente:
  `// ponytail: tenta 8.0 e cai p/ a view legada (MariaDB/5.7) — sem detectar versão.`
- Troque o teto `100` por `1000` na chamada `db.runSql(...)`.
- Descrição da tool: acrescente `Só MySQL/MariaDB.` no início.

**Verificar**: `npm run typecheck` → exit 0; `npx tsx --test src/index.test.ts` → `fail 0`.

### Passo 7: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- 8 testes novos em `mysql-provider.test.ts` (Passo 1).
- O SQL de `blocking_locks` para MySQL 8 **não** é validado por teste (sem banco no CI).
  Registre no PR: "validar `mysql_monitor check=blocking_locks` em MySQL 8 e MariaDB antes do release".

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`; `mysql-provider.test.ts` tem 8 testes passando
- [ ] `grep -n "comments: c.comments\|maxLength\|defaultValue" src/infrastructure/mysql/mysql-provider.ts` não retorna nada
- [ ] `grep -n "runSql(sqlFn(), 100)" src/mcp/tools/mysql-monitor.tool.ts` não retorna nada
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 004 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- `findTables(schema, pattern)` não aceita mais o nome como segundo argumento.
- A correção exigir mudar `ColumnInfo` ou qualquer arquivo de `src/domain/`.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- Arquivos `.ts` do cache de conexões MySQL mudam na próxima geração (passam a ter
  comentários de coluna). Sem ação necessária do usuário.
- `findTables` usa `LIKE '%nome%'` e filtra por nome exato em memória; em servidores com
  muitos bancos isso varre o `information_schema`. Item de investigação em `plans/README.md`.
- Comentário de **tabela** (`TABLE_COMMENT`) continua não sendo buscado no MySQL.
- Revisor: conferir que nenhuma query do provider ainda recebe `schema` cru depois do `resolve*`.
