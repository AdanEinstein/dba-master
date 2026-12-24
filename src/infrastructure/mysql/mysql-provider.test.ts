import { test } from "node:test";
import assert from "node:assert/strict";
import { MysqlProvider } from "./mysql-provider.js";

// Sem banco: troca o query() da conexão por um stub que responde por padrão de SQL e registra as idas.
function stubbed(answer: (sql: string) => object[]) {
  const p = new MysqlProvider({ engine: "mysql", user: "", connectString: "mysql://u:p@127.0.0.1:1/db" }, { connections: {}, cacheDir: "" });
  const calls: { sql: string; params: unknown[] }[] = [];
  (p as any).conn.query = async (sql: string, params: unknown[] = []) => (calls.push({ sql, params }), answer(sql));
  return { p, calls };
}

const tableRow = (owner: string, table_name: string) => ({ owner, table_name, num_rows: 1 });
const isFindTables = (sql: string) => sql.includes("TABLE_TYPE = 'BASE TABLE'");

test("getRelationships: FK de entrada reporta a tabela filha", async () => {
  const { p } = stubbed((sql) => {
    if (isFindTables(sql)) return [tableRow("app", "parent")];
    if (sql.includes("REFERENCED_TABLE_NAME = ?"))
      return [{ constraint_name: "fk_p", owner: "app", table_name: "child", column_name: "parent_id", position: 1, r_owner: "app", r_table: "parent", r_column: "id" }];
    return [];
  });
  const rel = await p.getRelationships("parent", "app");
  assert.equal(rel.incoming[0].referencedTable, "child");
  assert.deepEqual(rel.incoming[0].columns, ["parent_id"]);
  assert.deepEqual(rel.incoming[0].referencedColumns, ["id"]);
});

test("inventoryKeyColumns: join com TABLE_CONSTRAINTS inclui TABLE_NAME", async () => {
  const { p, calls } = stubbed(() => []);
  await p.getSchemaInventory("app");
  const joins = calls.filter((c) => c.sql.includes("TABLE_CONSTRAINTS"));
  assert.equal(joins.length, 2);
  for (const c of joins) assert.match(c.sql, /kcu\.TABLE_NAME = tc\.TABLE_NAME/);
});

test("describeTable: tabela em múltiplos schemas exige 'schema'", async () => {
  const { p } = stubbed((sql) => (isFindTables(sql) ? [tableRow("app", "users"), tableRow("app_old", "users")] : []));
  await assert.rejects(p.describeTable("users"), /múltiplos schemas/);
});

test("describeTable: sem 'schema', as queries seguintes usam o owner resolvido", async () => {
  const { p, calls } = stubbed((sql) => (isFindTables(sql) ? [tableRow("app", "users")] : []));
  await p.describeTable("USERS");
  const rest = calls.slice(1);
  assert.equal(rest.length, 5); // colunas, FKs, PK, índices, checks
  for (const c of rest) {
    assert.ok(c.params.includes("app"), c.sql);
    assert.ok(c.params.includes("users"), c.sql);
  }
});

test("describeTable: comentário de coluna sai em 'comment', só com campos do DTO", async () => {
  const { p } = stubbed((sql) => {
    if (isFindTables(sql)) return [tableRow("app", "users")];
    if (sql.includes("COLUMN_COMMENT"))
      return [{ column_name: "id", data_type: "int", nullable: "NO", data_length: null, data_precision: 10, data_scale: 0, data_default: null, comments: "chave" }];
    return [];
  });
  const col = (await p.describeTable("users", "app")).columns[0];
  assert.equal(col.comment, "chave");
  for (const k of ["maxLength", "defaultValue", "comments", "tsType"]) assert.ok(!(k in col), k);
});

test("getRelationships: tabela inexistente é erro, não listas vazias", async () => {
  const { p } = stubbed(() => []);
  await assert.rejects(p.getRelationships("nao_existe", "app"), /não encontrada/);
});

test("getDdl: view sem objectType é detectada e os identificadores vão entre crases", async () => {
  const { p, calls } = stubbed((sql) => {
    if (sql.includes("information_schema.views")) return [{ owner: "app", view_name: "v_users", text: "select 1" }];
    if (sql.startsWith("SHOW CREATE VIEW")) return [{ "Create View": "CREATE VIEW ..." }];
    return [];
  });
  const res = await p.getDdl("v_users");
  assert.equal(res.ddl, "CREATE VIEW ...");
  assert.equal(res.objectType, "VIEW");
  assert.equal(res.owner, "app");
  assert.equal(calls.at(-1)!.sql, "SHOW CREATE VIEW `app`.`v_users`");
});

test("getDdl: objectType não suportado lista os aceitos", async () => {
  const { p, calls } = stubbed(() => []);
  await assert.rejects(p.getDdl("p_x", "app", "PROCEDURE"), /suporta TABLE e VIEW/);
  assert.equal(calls.length, 0);
});
