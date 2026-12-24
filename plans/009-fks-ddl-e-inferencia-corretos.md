# Plano 009: FKs de entrada, DDL e inferência corretos em Postgres, Oracle e SQL Server

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/infrastructure/postgres src/infrastructure/oracle src/infrastructure/sqlserver src/domain/infer-relationships.ts`
> O plano 002 altera `runSql` nesses providers — é esperado. Compare os trechos de
> "Estado atual" abaixo com o código vivo; divergência nas funções citadas = PARADA.

## Status

- **Prioridade**: P2
- **Esforço**: M
- **Risco**: BAIXO (algumas chamadas que hoje "chutam" um schema passam a devolver erro pedindo `schema`)
- **Depende de**: nenhum
- **Categoria**: bug / perf
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

Seis respostas erradas que parecem certas, todas em caminhos que o agente usa para avaliar
impacto antes de mexer em dados:

1. FKs de entrada são agrupadas só pelo nome da constraint. No Postgres o nome é único
   por tabela, não por schema: se `orders` e `invoices` têm ambas uma FK chamada `fk_user`,
   `get_relationships(users)` mostra uma FK só, com colunas misturadas, e uma filha some.
2. `get_ddl` e `compile_object` sem `schema` pegam a primeira linha quando o objeto existe
   em mais de um schema — o `compile_object` pode recompilar o package do owner errado.
3. No Oracle, `get_relationships` com `schema` informado não verifica se a tabela existe:
   nome digitado errado devolve "sem FKs".
4. `infer_relationships` sem `schema`, com a mesma tabela em dois schemas, liga a coluna à
   tabela do outro schema com confiança "high".
5. Postgres `list_procedures` faz uma query por rotina (N+1) e ignora o `limit`: 2.000
   funções = 2.001 idas ao banco para mostrar 200 linhas. Oracle e SQL Server já fazem em lote.
6. O splitter de scripts do `compile_object` não reconhece `CREATE OR REPLACE FORCE EDITIONABLE VIEW`
   (a ordem que o `DBMS_METADATA` emite): a view é reportada `EXECUTED`/`ok:true` mesmo se
   criada inválida.

## Estado atual

**(1) `groupIncoming`** — mesma estrutura nos três:
- `src/infrastructure/postgres/pg-provider.ts:268-279`:

```ts
function groupIncoming(rows: PgFkRow[]): ForeignKey[] {
  const map = new Map<string, ForeignKey>();
  for (const r of rows) {
    let fk = map.get(r.constraint_name);
    if (!fk) {
      fk = { constraintName: r.constraint_name, columns: [], referencedOwner: r.owner, referencedTable: r.table_name, referencedColumns: [] };
      map.set(r.constraint_name, fk);
    }
```
- `src/infrastructure/oracle/oracle-provider.ts:343-355` — igual, com campos em maiúsculas
  (`r.CONSTRAINT_NAME`, `r.OWNER`, `r.TABLE_NAME`, `r.COLUMN_NAME`, `r.R_COLUMN`).
- `src/infrastructure/sqlserver/sqlserver-provider.ts:268-280` — igual ao do Postgres.
- A query de entrada do Postgres (`pg-queries.ts:224-232`) filtra por
  `lower(rn.nspname) = lower($1) AND lower(rc.relname) = lower($2)` — só a de entrada usa `rc.relname`.

**(2) Escolha arbitrária de schema**:
- `src/infrastructure/postgres/pg-provider.ts:116-121`:

```ts
if (!owner || !type) {
  const rows = await this.q.findObjectForDdl(name, schema);
  if (rows.length === 0) throw new Error(`Objeto não encontrado: ${name}`);
  owner = owner ?? rows[0].owner;
  type = type ?? rows[0].object_type;
}
```
- `src/infrastructure/sqlserver/sqlserver-provider.ts:113-118` — idêntico.
- `src/infrastructure/oracle/oracle-provider.ts:122-127` (`getDdl`) e `:231-236`
  (`compileObject`) — mesmo padrão com `rows[0].OWNER` / `rows[0].OBJECT_TYPE`. No Oracle a
  query pode devolver PACKAGE e PACKAGE BODY do **mesmo** owner (`oracle-queries.ts:274-284`),
  então a ambiguidade é por owner distinto, não por número de linhas.
- Mensagem já usada pelo `describe_table` (`pg-provider.ts:197-199`):
  `` `${label} ${name} existe em múltiplos schemas: ${uniq.map((r) => r.owner).join(", ")}. Informe 'schema'.` ``

**(3) Oracle `getRelationships`** — `oracle-provider.ts:77-83` e `:268-276`:

```ts
async getRelationships(table: string, schema?: string): Promise<Relationships> {
  const owner = await this.resolveOwner(table, schema);
  const tab = table.toUpperCase();
  const outgoing = groupOutgoing(await this.q.findOutgoingFks(owner, tab));
  const incoming = groupIncoming(await this.q.findIncomingFks(owner, tab));
  return { owner, tableName: tab, outgoing, incoming };
}
...
private async resolveOwner(table: string, schema?: string): Promise<string> {
  if (schema) return schema.toUpperCase();
```
`describeTable` detecta inexistência assim (`:63-64`):
`const cols = await this.q.findColumns(owner, tab); if (cols.length === 0) throw new Error(`Tabela não encontrada: ${owner}.${tab}`);`

**(4) Inferência** — `src/domain/infer-relationships.ts:30-37,49-57,68-79`:

```ts
function matchTable(base: string, byTable: Map<string, SchemaKeyColumn>): SchemaKeyColumn | undefined {
  for (const cand of [base, base.replace(/S$/, ""), `${base}S`]) {
    const hit = byTable.get(cand);
    if (hit) return hit;
  }
  return undefined;
}
...
const singlePkByTable = new Map<string, SchemaKeyColumn>();
...
  singlePkByTable.set(p.table.toUpperCase(), p);
...
const target = base.length >= 2 ? matchTable(base, singlePkByTable) : undefined;
if (target) {
  const compatible = bucket(c.dataType) === bucket(typeByCol.get(norm(target.owner, target.table, target.column)) ?? "");
  out.push({ ..., confidence: compatible ? "high" : "medium", evidence: `nome '${c.column}' → tabela ${target.table} (PK ${target.column})${compatible ? "" : "; tipos divergem"}` });
```
O índice é só por nome de tabela: o último schema vence. `norm(owner, table)` (linha 8) já existe.

**(5) N+1 no Postgres** — `src/infrastructure/postgres/pg-provider.ts:142-161`:

```ts
async listProcedures(schema?: string, pattern?: string): Promise<ProcedureRef[]> {
  const rows = await this.q.findRoutines(schema, pattern);
  const out: ProcedureRef[] = [];
  for (const r of rows) {
    const args = await this.q.findArguments(r.owner, r.object_name);
```
- A porta já prevê o limite: `listProcedures(schema?, pattern?, limit?)`
  (`src/domain/database-provider.ts:60`) e a tool passa (`list-procedures.tool.ts:21`).
- `pg-queries.ts:352-368` `findRoutines` seleciona `n.nspname AS owner, p.proname AS object_name, CASE ... AS object_type`.
- `pg-queries.ts:375-387` `findArguments(owner, objectName)` casa por nome (mistura sobrecargas).
- Tipos em `pg-queries.ts:21-24`: `PgRoutineRow { owner; object_name; object_type }`,
  `PgArgumentRow { argument_name; position; data_type; in_out }`.
- Modelo já correto no Oracle (`oracle-provider.ts:136-150`): busca rotinas, corta em
  `limit`, uma query de argumentos em lote, agrupa.

**(6) Header do splitter** — `src/infrastructure/oracle/plsql-source.ts:14-19`:

```ts
const HEADER = new RegExp(
  String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?(?:NO\s+)?(?:FORCE\s+)?` +
    String.raw`(PACKAGE\s+BODY|PACKAGE|PROCEDURE|FUNCTION|TRIGGER|TYPE\s+BODY|TYPE|VIEW)\s+` +
    String.raw`(?:${IDENT}\s*\.\s*)?${IDENT}`,
  "i",
);
```
Só aceita `EDITIONABLE` **antes** de `FORCE`.

**Padrão de teste sem banco** — `src/infrastructure/oracle/oracle-provider.test.ts:6-11`
(troca `(p as any).conn.query` por um stub que responde por trecho do SQL). O
`pg-provider.test.ts` atual instancia o provider no topo do arquivo:
`new PgProvider({ engine: "postgres", user: "x", connectString: "postgresql://localhost/x" }, { connections: {}, cacheDir: "" })`.
`src/domain/infer-relationships.test.ts` e `src/infrastructure/oracle/plsql-source.test.ts` já existem.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Um arquivo de teste | `npx tsx --test <arquivo>` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

## Escopo

**Em escopo**:
- `src/infrastructure/postgres/pg-provider.ts`, `pg-queries.ts`, `pg-provider.test.ts`
- `src/infrastructure/oracle/oracle-provider.ts`, `oracle-provider.test.ts`, `plsql-source.ts`, `plsql-source.test.ts`
- `src/infrastructure/sqlserver/sqlserver-provider.ts`, `sqlserver-provider.test.ts`
- `src/domain/infer-relationships.ts`, `infer-relationships.test.ts`

**Fora de escopo**:
- MySQL — plano 004.
- `describe_view` de materialized view no Postgres, colunas `INCLUDE`/expressão em índice
  único, colunas geradas/identity no DDL reconstruído: precisam de banco real para validar
  o SQL — itens de investigação em `plans/README.md`.
- Nomes Oracle entre aspas com caixa mista.
- `runSql` de qualquer provider — plano 002.

## Fluxo git

- Branch: `fix/fks-ddl-e-inferencia`
- Conventional commits em pt-BR, ex.: `fix(pg): agrupar FKs de entrada por tabela filha + constraint`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

- `pg-provider.test.ts` (use um provider novo por teste com stub em `conn.query`, que
  recebe `(sql, params)`):
  1. **FKs homônimas**: a query de dono/objeto devolve `[{ owner: "public", name: "users" }]`;
     a de saída devolve `[]`; a de entrada (SQL contém `rc.relname`) devolve duas linhas com
     `constraint_name: "fk_user"`, uma com `table_name: "orders"` e outra `table_name: "invoices"`
     (demais campos: `owner: "public"`, `column_name: "user_id"`, `r_column: "id"`).
     Esperado: `getRelationships("users", "public")` → `incoming.length === 2`.
  2. **get_ddl ambíguo**: a query de objeto para DDL devolve dois owners distintos para o
     mesmo nome → `getDdl("t")` rejeita com `/múltiplos schemas/`.
  3. **list_procedures em lote**: `findRoutines` devolve 3 rotinas com `routine_oid` "1","2","3";
     `listProcedures("public", undefined, 2)` faz exatamente 2 queries, a segunda recebe
     `[["1","2"]]` como params, devolve 3 itens e só os 2 primeiros podem ter argumentos.
- `oracle-provider.test.ts`:
  4. `getRelationships("NAO_EXISTE", "APP")` com todas as queries devolvendo `[]` → rejeita com `/Tabela não encontrada/`.
  5. `compileObject({ name: "PKG_X" })` com a query de objeto devolvendo owners `APP` e `APP_HML` → rejeita com `/múltiplos schemas/`.
- `sqlserver-provider.test.ts`:
  6. `getDdl("t")` com dois owners → rejeita com `/múltiplos schemas/`.
- `infer-relationships.test.ts`:
  7. Inventário com `CLIENTE(ID)` em `A` e em `B` e `A.PEDIDO.CLIENTE_ID` → a inferência
     aponta para `A.CLIENTE.ID`.
  8. `CLIENTE(ID)` só em `B` e `A.PEDIDO.CLIENTE_ID` → aponta para `B.CLIENTE.ID` com `confidence: "medium"`.
  9. `CLIENTE(ID)` em `B` e em `C` (nenhum em `A`) → nenhuma inferência por nome de tabela para essa coluna.
- `plsql-source.test.ts`:
  10. Um script `CREATE OR REPLACE FORCE EDITIONABLE VIEW app.v AS SELECT 1 AS x FROM dual` +
      linha `/` é reconhecido como unidade de tipo `VIEW`, nome `V`/`v` conforme o padrão dos
      testes existentes do arquivo (não como SQL solto).

**Verificar**: rode cada arquivo → os casos novos falham.

### Passo 2: chave de `groupIncoming` nos três engines

Troque a chave do `Map` por dono + tabela filha + constraint:
- Postgres e SQL Server: `` const key = `${r.owner}|${r.table_name}|${r.constraint_name}`; ``
- Oracle: `` const key = `${r.OWNER}|${r.TABLE_NAME}|${r.CONSTRAINT_NAME}`; ``

Use `key` em `map.get`/`map.set`. Não mude `groupOutgoing`.

**Verificar**: `npx tsx --test src/infrastructure/postgres/pg-provider.test.ts` → caso 1 passa.

### Passo 3: erro de ambiguidade em `getDdl`/`compileObject`

Nos quatro pontos (pg `getDdl`, sqlserver `getDdl`, oracle `getDdl`, oracle `compileObject`),
logo após o `throw` de "Objeto não encontrado", acrescente (adaptando `owner`/`OWNER`):

```ts
const owners = [...new Set(rows.map((r) => r.owner))];
if (!owner && owners.length > 1) {
  throw new Error(`Objeto ${name} existe em múltiplos schemas: ${owners.join(", ")}. Informe 'schema'.`);
}
```
No `compileObject` do Oracle a variável do schema informado é `owner` (já em maiúsculas).

**Verificar**: casos 2, 5 e 6 passam.

### Passo 4: Oracle `getRelationships` detecta tabela inexistente

Em `oracle-provider.ts`, `getRelationships`, antes do `return`:

```ts
// Sem FKs nos dois sentidos pode ser tabela inexistente (resolveOwner confia no schema informado).
if (outgoing.length === 0 && incoming.length === 0 && (await this.q.findColumns(owner, tab)).length === 0) {
  throw new Error(`Tabela não encontrada: ${owner}.${tab}`);
}
```

**Verificar**: caso 4 passa.

### Passo 5: inferência prefere o mesmo schema

Em `infer-relationships.ts`:
- Troque `singlePkByTable` por dois índices: `pkByOwnerTable: Map<string, SchemaKeyColumn>`
  com chave `norm(p.owner, p.table)` e `pksByTable: Map<string, SchemaKeyColumn[]>` com
  chave `p.table.toUpperCase()`.
- `matchTable(base, owner)` passa a devolver `{ pk: SchemaKeyColumn; sameSchema: boolean } | undefined`:
  para cada candidato (`base`, sem `S` final, com `S`), primeiro `pkByOwnerTable.get(norm(owner, cand))`
  (→ `sameSchema: true`); se não houver, `pksByTable.get(cand)` e aceite **só** se tiver
  exatamente 1 item (→ `sameSchema: false`).
- No uso: `confidence: compatible && m.sameSchema ? "high" : "medium"`; acrescente
  `"; outro schema"` à `evidence` quando `!m.sameSchema`.
- O bloco "Fallback" (linhas 81–93) fica como está.

**Verificar**: `npx tsx --test src/domain/infer-relationships.test.ts` → `fail 0`.

### Passo 6: Postgres `listProcedures` em lote

- `pg-queries.ts`:
  - `PgRoutineRow`: acrescente `routine_oid: string`; em `findRoutines` selecione também `p.oid::text AS routine_oid`.
  - `PgArgumentRow`: acrescente `routine_oid: string`.
  - Substitua `findArguments(owner, objectName)` por:

```ts
/** Argumentos de várias rotinas em UMA query, por oid (não mistura sobrecargas). */
findArgumentsByOids(oids: string[]): Promise<PgArgumentRow[]> {
  return this.conn.query<PgArgumentRow>(
    `SELECT p.oid::text AS routine_oid, par.parameter_name AS argument_name,
            par.ordinal_position AS position, par.data_type, upper(par.parameter_mode) AS in_out
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       JOIN information_schema.parameters par
         ON par.specific_schema = n.nspname AND par.specific_name = p.proname || '_' || p.oid
      WHERE p.oid = ANY($1::oid[])
      ORDER BY p.oid, par.ordinal_position`,
    [oids],
  );
}
```
    Remova o comentário `ponytail` sobre sobrecarga, que deixa de valer.
- `pg-provider.ts`, `listProcedures(schema?, pattern?, limit?)`: busque as rotinas, corte
  `head = rows.slice(0, limit ?? rows.length)`, se `head.length` chame
  `findArgumentsByOids(head.map((r) => r.routine_oid))` uma vez, agrupe por `routine_oid`
  num `Map`, e devolva **todas** as rotinas (as além do limite com `arguments: []`),
  mantendo o formato atual de `ProcedureRef`.

**Verificar**: `grep -rn "findArguments(" src/infrastructure/postgres` → nada;
`npx tsx --test src/infrastructure/postgres/pg-provider.test.ts` → `fail 0`.

### Passo 7: `FORCE EDITIONABLE` em qualquer ordem

Em `plsql-source.ts`, troque o trecho de modificadores do `HEADER` por um grupo repetível:

```ts
String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:(?:NON)?EDITIONABLE|NO\s+FORCE|FORCE)\s+)*` +
```
Os grupos de captura (tipo, owner, nome) não mudam de posição.

**Verificar**: `npx tsx --test src/infrastructure/oracle/plsql-source.test.ts` → `fail 0`.

### Passo 8: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- 10 casos novos distribuídos pelos 5 arquivos de teste (Passo 1).
- Sem banco real: o SQL novo de `findArgumentsByOids` fica validado só por leitura.
  Registre no PR: "validar `list_procedures` num Postgres com funções sobrecarregadas".

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`
- [ ] `grep -rn "map.get(r.constraint_name)\|map.get(r.CONSTRAINT_NAME)" src/infrastructure/postgres src/infrastructure/sqlserver` só lista ocorrências dentro de `groupOutgoing`
- [ ] `grep -rn "findArguments(" src/infrastructure/postgres` não retorna nada
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 009 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- `findArguments` do Postgres for usado em outro lugar além de `listProcedures`
  (`grep -rn "findArguments" src/infrastructure/postgres`).
- Um teste existente de `infer-relationships.test.ts` (schema único) mudar de `high` para
  `medium` — a mudança só pode afetar casos com mais de um schema.
- Os testes existentes de `plsql-source.test.ts` falharem com a nova regex.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- **Mudança de comportamento para o release notes**: `get_ddl`/`compile_object` sem `schema`
  para objeto presente em vários schemas agora devolvem erro pedindo `schema` (antes
  escolhiam um).
- A chave composta de `groupIncoming` não muda o formato de `ForeignKey`: duas FKs com o
  mesmo `constraintName` passam a aparecer como dois itens.
- Se um dia o monitoramento/monitor for movido para a porta `DatabaseProvider`, os testes
  com stub deste plano servem de modelo de contrato por engine.
- Revisor: no Passo 6, confirmar que o total devolvido continua sendo o de todas as rotinas
  (a tool usa isso para marcar `truncated`).
