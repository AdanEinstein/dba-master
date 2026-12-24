import { test } from "node:test";
import assert from "node:assert/strict";
import { registerTools } from "../register.js";
import type { Config } from "../../config.js";

// Prova que toda tool que muta passa pela guarda read-only antes de tocar no banco.
// Ao adicionar uma tool que muta, inclua-a aqui e em NOT_READ_ONLY (register.ts).

function setup(engine: string) {
  const calls = { runSql: 0, compileObject: 0 };
  const db = {
    engine,
    capabilities: { packages: false, scheduledJobs: false },
    runSql: async () => {
      calls.runSql++;
      return { rows: [], rowCount: 0 };
    },
    compileObject: async () => {
      calls.compileObject++;
      return [];
    },
  };
  const handlers = new Map<string, Function>();
  const server = { registerTool: (name: string, _cfg: unknown, cb: Function) => handlers.set(name, cb) };
  const provider = {
    getProvider: () => db,
    resolveConnectionName: () => "ro",
    getAvailableConnections: () => ["ro"],
  };
  const cfg = { cacheDir: "", connections: { ro: { readOnly: true } } } as unknown as Config;
  registerTools(server as any, provider as any, cfg);
  return { calls, call: (tool: string, args: object) => handlers.get(tool)!(args) };
}

const mutacoes: [tool: string, engine: string, args: object][] = [
  ["run_sql", "postgres", { sql: "UPDATE t SET a=1" }],
  ["compile_object", "oracle", { name: "PKG_X" }],
  ["pg_kill_session", "postgres", { pid: 1, mode: "cancel" }],
  ["ora_kill_session", "oracle", { sid: 1, serial: 1, mode: "kill" }],
  ["mysql_kill_session", "mysql", { connectionId: 1, mode: "query" }],
];

for (const [tool, engine, args] of mutacoes) {
  test(`${tool}: bloqueada em conexão read-only`, async () => {
    const { calls, call } = setup(engine);
    const r = await call(tool, args);
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /é read-only/);
    assert.deepEqual(calls, { runSql: 0, compileObject: 0 });
  });
}

test("run_sql: leitura liberada em conexão read-only", async () => {
  const { calls, call } = setup("postgres");
  const r = await call("run_sql", { sql: "SELECT 1" });
  assert.notEqual(r.isError, true);
  assert.deepEqual(calls, { runSql: 1, compileObject: 0 });
});
