import { test } from "node:test";
import assert from "node:assert/strict";
import type { RunSqlResult } from "../domain/types.js";
import { OracleProvider } from "./oracle/oracle-provider.js";
import { PgProvider } from "./postgres/pg-provider.js";
import { MysqlProvider } from "./mysql/mysql-provider.js";
import { SqlServerProvider } from "./sqlserver/sqlserver-provider.js";

// Sem banco: troca o método da conexão por um stub. Criar o provider não conecta.
const cfg = { connections: {}, cacheDir: "" };
const rows = [{ A: 1 }];

function stubbed<P>(p: P, method: "run" | "query", answer: unknown): P {
  (p as any).conn[method] = async () => answer;
  return p;
}

const engines: { name: string; read: () => Promise<RunSqlResult>; write: () => Promise<RunSqlResult> }[] = [
  ...[
    { name: "Oracle", make: () => new OracleProvider({ engine: "oracle", user: "u", connectString: "h/s" }, cfg) },
    { name: "Postgres", make: () => new PgProvider({ engine: "postgres", user: "", connectString: "postgresql://u:p@127.0.0.1:1/db" }, cfg) },
    { name: "SQL Server", make: () => new SqlServerProvider({ engine: "sqlserver", user: "", connectString: "sqlserver://u:p@127.0.0.1:1/db" }, cfg) },
  ].map(({ name, make }) => ({
    name,
    read: () => stubbed(make(), "run", { rows }).runSql("SELECT 1"),
    write: () => stubbed(make(), "run", { affected: 7 }).runSql("UPDATE t SET a=1"),
  })),
  // MySQL não tem run(): o query() já devolve array (leitura) ou ResultSetHeader (escrita).
  (() => {
    const make = () => new MysqlProvider({ engine: "mysql", user: "", connectString: "mysql://u:p@127.0.0.1:1/db" }, cfg);
    return {
      name: "MySQL",
      read: () => stubbed(make(), "query", rows).runSql("SELECT 1"),
      write: () => stubbed(make(), "query", { affectedRows: 7 }).runSql("UPDATE t SET a=1"),
    };
  })(),
];

for (const { name, read, write } of engines) {
  test(`${name}: leitura devolve rows e rowCount`, async () => {
    assert.deepEqual(await read(), { rows, rowCount: 1 });
  });

  test(`${name}: escrita devolve só as linhas afetadas, sem rows`, async () => {
    const r = await write();
    assert.equal(r.rowCount, 7);
    assert.equal(r.rows, undefined);
  });
}
