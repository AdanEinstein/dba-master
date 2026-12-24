import { test } from "node:test";
import assert from "node:assert/strict";
import { PgProvider } from "./pg-provider.js";

// Só exercita a lógica pura de mapeamento de tipos — sem I/O de banco.
const p = new PgProvider(
  { engine: "postgres", user: "x", connectString: "postgresql://localhost/x" },
  { connections: {}, cacheDir: "" },
);

test("typeToTs mapeia tipos Postgres", () => {
  assert.equal(p.typeToTs("integer"), "number");
  assert.equal(p.typeToTs("smallint"), "number");
  assert.equal(p.typeToTs("double precision"), "number");
  // bigint/numeric voltam como string no node-postgres (preserva precisão)
  assert.equal(p.typeToTs("bigint"), "string");
  assert.equal(p.typeToTs("numeric"), "string");
  assert.equal(p.typeToTs("character varying"), "string");
  assert.equal(p.typeToTs("text"), "string");
  assert.equal(p.typeToTs("uuid"), "string");
  assert.equal(p.typeToTs("boolean"), "boolean");
  assert.equal(p.typeToTs("timestamp without time zone"), "Date");
  assert.equal(p.typeToTs("date"), "Date");
  assert.equal(p.typeToTs("bytea"), "Buffer");
  assert.equal(p.typeToTs("jsonb"), "unknown");
  assert.equal(p.typeToTs("ARRAY"), "unknown");
});

// Provider novo por teste, com stub em conn.query que responde por trecho do SQL.
function stubbed(answer: (sql: string, params: unknown[]) => object[]) {
  const pg = new PgProvider(
    { engine: "postgres", user: "x", connectString: "postgresql://localhost/x" },
    { connections: {}, cacheDir: "" },
  );
  const calls: { sql: string; params: unknown[] }[] = [];
  (pg as any).conn.query = async (sql: string, params: unknown[]) => (calls.push({ sql, params }), answer(sql, params));
  return { pg, calls };
}

test("getRelationships: FKs homônimas de tabelas filhas diferentes não se misturam", async () => {
  const fk = (table_name: string) => ({
    constraint_name: "fk_user", owner: "public", table_name, column_name: "user_id",
    position: 1, r_owner: "public", r_table: "users", r_column: "id",
  });
  const { pg } = stubbed((sql) => {
    // A query de entrada é a única que filtra por rc.relname.
    if (sql.includes("lower(rc.relname)")) return [fk("orders"), fk("invoices")];
    if (sql.includes("con.contype = 'f'")) return [];
    return [{ owner: "public", name: "users" }];
  });

  const rel = await pg.getRelationships("users", "public");
  assert.equal(rel.incoming.length, 2);
  assert.deepEqual(rel.incoming.map((f) => f.referencedTable), ["orders", "invoices"]);
  assert.deepEqual(rel.incoming.map((f) => f.columns), [["user_id"], ["user_id"]]);
});

test("getDdl: objeto em múltiplos schemas pede 'schema'", async () => {
  const { pg } = stubbed((sql) =>
    sql.includes("object_type") ? [{ owner: "a", object_type: "TABLE" }, { owner: "b", object_type: "TABLE" }] : [],
  );
  await assert.rejects(pg.getDdl("t"), /múltiplos schemas/);
});

test("listProcedures: 2 queries em lote, argumentos só p/ os `limit` primeiros", async () => {
  const { pg, calls } = stubbed((sql) => {
    if (sql.includes("information_schema.parameters"))
      return [
        { routine_oid: "1", argument_name: "x", position: 1, data_type: "integer", in_out: "IN" },
        { routine_oid: "2", argument_name: "y", position: 1, data_type: "text", in_out: "OUT" },
      ];
    return ["1", "2", "3"].map((oid) => ({ owner: "public", object_name: `f${oid}`, object_type: "FUNCTION", routine_oid: oid }));
  });

  const procs = await pg.listProcedures("public", undefined, 2);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].params, [["1", "2"]]);
  assert.equal(procs.length, 3, "total preservado p/ o truncated da tool");
  assert.deepEqual(procs[0].arguments, [{ name: "x", position: 1, dataType: "integer", inOut: "IN" }]);
  assert.equal(procs[1].arguments[0].name, "y");
  assert.deepEqual(procs[2].arguments, []);
});
