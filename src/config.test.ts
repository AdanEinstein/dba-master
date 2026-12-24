import { test, describe, afterEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, parseRcExports, parseRegQuery, DEFAULT_POOL_MAX, DEFAULT_QUERY_TIMEOUT_MS } from "./config.js";

// loadConfig lê ./.dba-master/connections.json (cwd) ou ~/.dba-master/connections.json.
// Isolamos ambos via cwd temporário + HOME temporário (os.homedir() usa $HOME no POSIX),
// exercitando o fs real em vez de mockar imports nomeados de node:fs (que não interceptam).
function sandbox(connections?: unknown): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dba-cfg-"));
  process.chdir(dir);
  process.env.HOME = dir;
  if (connections !== undefined) {
    fs.mkdirSync(path.join(dir, ".dba-master"));
    fs.writeFileSync(path.join(dir, ".dba-master", "connections.json"), JSON.stringify(connections));
  }
}

describe("loadConfig — connections.json como fonte única", () => {
  const origCwd = process.cwd();
  const origHome = process.env.HOME;

  afterEach(() => {
    process.chdir(origCwd);
    process.env.HOME = origHome;
  });

  test("sem connections.json não lança e retorna zero conexões (evita -32000 no boot)", () => {
    sandbox();
    const config = loadConfig();
    assert.deepStrictEqual(config.connections, {});
    assert.strictEqual(typeof config.cacheDir, "string");
  });

  test("JSON inválido não lança e loadError não cita o conteúdo do arquivo", () => {
    sandbox();
    const file = path.join(process.cwd(), ".dba-master", "connections.json");
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '{"dev":{"engine":"postgres","password":SENHAFALSA}}');
    const { connections, loadError } = loadConfig();
    assert.deepStrictEqual(connections, {});
    assert.ok(loadError);
    assert.ok(loadError.includes(file));
    assert.ok(loadError.includes("não é JSON válido"));
    assert.ok(!loadError.includes("SENHAFALSA"));
  });

  test("aplica defaults por conexão (poolMax, readOnly, schemaFilter)", () => {
    sandbox({ dev: { engine: "oracle", user: "u", connectString: "host/svc" } });
    const { connections } = loadConfig();
    assert.strictEqual(connections.dev.poolMax, DEFAULT_POOL_MAX);
    assert.strictEqual(connections.dev.queryTimeoutMs, DEFAULT_QUERY_TIMEOUT_MS);
    assert.strictEqual(connections.dev.readOnly, true);
    assert.deepStrictEqual(connections.dev.schemaFilter, []);
  });

  test("preserva settings explícitos do connections.json", () => {
    sandbox({
      prod: {
        engine: "oracle", user: "u", connectString: "host/svc",
        poolMax: 20, readOnly: false, schemaFilter: ["APP"],
      },
    });
    const { connections } = loadConfig();
    assert.strictEqual(connections.prod.poolMax, 20);
    assert.strictEqual(connections.prod.readOnly, false);
    assert.deepStrictEqual(connections.prod.schemaFilter, ["APP"]);
  });

  test("interpola ${VAR} nos campos sensíveis a partir de process.env", () => {
    process.env.DBA_TEST_PASS = "s3cr3t";
    process.env.DBA_TEST_CS = "host:1521/svc";
    sandbox({
      dev: { engine: "oracle", user: "u", password: "${DBA_TEST_PASS}", connectString: "${DBA_TEST_CS}" },
    });
    const { connections } = loadConfig();
    assert.strictEqual(connections.dev.password, "s3cr3t");
    assert.strictEqual(connections.dev.connectString, "host:1521/svc");
    delete process.env.DBA_TEST_PASS;
    delete process.env.DBA_TEST_CS;
  });

  test("env var referenciada e ausente lança erro nomeando a var", () => {
    delete process.env.DBA_MISSING;
    sandbox({
      dev: { engine: "oracle", user: "u", password: "${DBA_MISSING}", connectString: "host/svc" },
    });
    assert.throws(() => loadConfig(), /DBA_MISSING/);
  });

  test("${VAR} ausente do ambiente cai nas linhas export do rc (app GUI não herda ~/.zshrc)", () => {
    sandbox({ dev: { engine: "mysql", user: "${DBA_T_USER}", password: "${DBA_T_PASS}", connectString: "h/db" } });
    delete process.env.DBA_T_USER;
    delete process.env.DBA_T_PASS;
    fs.writeFileSync(path.join(process.env.HOME!, ".zshrc"), [
      "export DBA_T_USER='scott' # dba-master:dev",
      "export DBA_T_PASS='ti'\\''ger' # dba-master:dev",
    ].join("\n"));
    const { connections } = loadConfig();
    assert.strictEqual(connections.dev.user, "scott");
    assert.strictEqual(connections.dev.password, "ti'ger");
  });

  test("${VAR} sem valor em lugar nenhum continua falhando nomeando a var", () => {
    sandbox({ dev: { engine: "mysql", user: "${DBA_T_NADA}", connectString: "h/db" } });
    delete process.env.DBA_T_NADA;
    assert.throws(() => loadConfig(), /DBA_T_NADA/);
  });
});

describe("fallback de env var persistida (todas as plataformas)", () => {
  test("parseRcExports: aspas simples, duplas, palavra nua, com e sem tag; última vence", () => {
    const m = parseRcExports([
      "export A='um' # dba-master:x",
      "export B='it'\\''s'",
      'export C="dois tres"',
      "export D=postgresql://h:5432/db",
      'export E="$HOME/x"', // expansão: não é literal, ignora
      "export F=$(cmd)",
      "alias g='x'",
      "export A='novo'",
    ].join("\r\n"));
    assert.deepStrictEqual(Object.fromEntries(m), { A: "novo", B: "it's", C: "dois tres", D: "postgresql://h:5432/db" });
  });

  test("parseRegQuery: lê REG_SZ da saída do reg query (Windows), valor com espaços", () => {
    const out = "\r\nHKEY_CURRENT_USER\\Environment\r\n    DBA_PROD_CS    REG_SZ    host:1521/svc name\r\n\r\n";
    assert.strictEqual(parseRegQuery(out, "DBA_PROD_CS"), "host:1521/svc name");
    assert.strictEqual(parseRegQuery(out, "dba_prod_cs"), "host:1521/svc name"); // nomes case-insensitive no Windows
    assert.strictEqual(parseRegQuery(out, "OUTRA"), undefined);
  });
});
