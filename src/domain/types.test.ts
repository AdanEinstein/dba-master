import assert from "node:assert/strict";
import { generateInterface, isWriteStatement, type ColumnInfo } from "./types.js";
import { readCachedHash } from "../infrastructure/schema-cache.js";
import { OracleProvider } from "../infrastructure/oracle/oracle-provider.js";

// Mapeamento de tipos do adapter Oracle (não instancia conexão — typeToTs é puro)
const oracle = new OracleProvider({} as never, {} as never);
assert.equal(oracle.typeToTs("VARCHAR2"), "string");
assert.equal(oracle.typeToTs("NUMBER"), "number");
assert.equal(oracle.typeToTs("DATE"), "Date");
assert.equal(oracle.typeToTs("TIMESTAMP(6)"), "Date");
assert.equal(oracle.typeToTs("CLOB"), "string");
assert.equal(oracle.typeToTs("BLOB"), "Buffer");
assert.equal(oracle.typeToTs("RAW"), "Buffer");
assert.equal(oracle.typeToTs("SDO_GEOMETRY"), "unknown");
assert.deepEqual(oracle.capabilities, { packages: true, scheduledJobs: true });

// Geração de interface: nullable vira opcional + | null; nome inválido é quotado
const cols: ColumnInfo[] = [
  { name: "ID", dataType: "NUMBER", nullable: false, comment: "identificador" },
  { name: "NOME", dataType: "VARCHAR2", nullable: true },
  { name: "2ND_COL", dataType: "DATE", nullable: false },
  { name: "DEPT_ID", dataType: "NUMBER", nullable: true },
];
const iface = generateInterface("HR", "EMPLOYEES", cols, oracle.typeToTs.bind(oracle), {
  kind: "table",
  lastDdlTime: "2026-07-01T00:00:00.000Z",
  comment: "Funcionários",
  primaryKey: ["ID"],
  foreignKeys: [
    { constraintName: "FK_DEPT", columns: ["DEPT_ID"], referencedOwner: "HR", referencedTable: "DEPARTMENTS", referencedColumns: ["DEPT_ID"] },
  ],
  incoming: [
    { constraintName: "FK_BON", columns: ["EMP_ID"], referencedOwner: "HR", referencedTable: "BONUS", referencedColumns: ["ID"] },
  ],
  checkConstraints: [{ name: "CK_SAL", condition: "SALARY > 0" }],
  indexes: [{ indexName: "UX_NOME", unique: true, columns: ["NOME"] }],
});
assert.match(iface, /export interface Employees {/);
assert.match(iface, /\bID: number;/);
assert.match(iface, /\bNOME\?: string \| null;/);
assert.match(iface, /"2ND_COL": Date;/);
assert.match(iface, /\/\/ hash: [a-f0-9]{64}/);
// marcação table/view, comentário e relacionamentos
assert.match(iface, /\/\/ kind: table/);
assert.match(iface, /identificador/); // comentário de coluna
assert.match(iface, /PK: ID/);
assert.match(iface, /UNIQUE: UX_NOME \(NOME\)/);
assert.match(iface, /CHECK: CK_SAL \(SALARY > 0\)/);
assert.match(iface, /FK → HR\.DEPARTMENTS \(DEPT_ID → DEPT_ID\)/);
assert.match(iface, /referenciada por ← HR\.BONUS/);
assert.match(iface, /FK → HR\.DEPARTMENTS\.DEPT_ID/); // anotação na coluna

// view: marcação kind e sem bloco de relacionamentos
const viewIface = generateInterface("HR", "EMP_VIEW", cols, oracle.typeToTs.bind(oracle), { kind: "view" });
assert.match(viewIface, /\/\/ kind: view/);

// readCachedHash lê o header e extrai o hash
const hashValue = readCachedHash(iface);
assert.ok(hashValue && hashValue.length === 64);
assert.equal(readCachedHash("sem header"), undefined);

// Guarda de escrita: SELECT/WITH/EXPLAIN são leitura; resto é escrita
assert.equal(isWriteStatement("SELECT * FROM t"), false);
assert.equal(isWriteStatement("  select 1 from dual"), false);
assert.equal(isWriteStatement("WITH x AS (SELECT 1 FROM dual) SELECT * FROM x"), false);
assert.equal(isWriteStatement("-- comentário\nSELECT 1 FROM dual"), false);
assert.equal(isWriteStatement("/* bloco */ SELECT 1 FROM dual"), false);
assert.equal(isWriteStatement("INSERT INTO t VALUES (1)"), true);
assert.equal(isWriteStatement("UPDATE t SET a=1"), true);
assert.equal(isWriteStatement("DELETE FROM t"), true);
assert.equal(isWriteStatement("DROP TABLE t"), true);
assert.equal(isWriteStatement("MERGE INTO t ..."), true);
assert.equal(isWriteStatement("BEGIN foo(); END;"), true);

// Leituras válidas que a guarda não pode bloquear
assert.equal(isWriteStatement("SELECT*FROM t"), false);
assert.equal(isWriteStatement("select(1)"), false);
assert.equal(isWriteStatement("(SELECT 1) UNION (SELECT 2)"), false);
assert.equal(isWriteStatement("/* a */ -- b\nSELECT 1"), false);
assert.equal(isWriteStatement("EXPLAIN SELECT 1"), false);

// O primeiro token lido pela guarda tem de ser o mesmo que o banco executa
assert.equal(isWriteStatement("/* -- */ UPDATE t SET a=1"), true);
assert.equal(isWriteStatement("/* /* */ UPDATE t SET a=1"), true);
assert.equal(isWriteStatement("/* /* */ SELECT 1 */ UPDATE t SET a=1"), true);
assert.equal(isWriteStatement("/* /* */ */ UPDATE t SET a=1"), true);
assert.equal(isWriteStatement("/* /*/ SELECT 1 */ */ UPDATE t SET a=1"), true); // abertura sobreposta ao fechamento
assert.equal(isWriteStatement("/*! UPDATE t SET a=1 */ SELECT 1"), true);
assert.equal(isWriteStatement("/*M! UPDATE t SET a=1 */ SELECT 1"), true);
assert.equal(isWriteStatement("/* SELECT 1"), true); // não terminado
assert.equal(isWriteStatement("--x\nSELECT 1"), true); // MySQL: "--x" não é comentário
assert.equal(isWriteStatement("-- só comentário"), true);
assert.equal(isWriteStatement("/* só comentário */"), true);
assert.equal(isWriteStatement("SELECT_X"), true);
assert.equal(isWriteStatement("SELECTX"), true);
assert.equal(isWriteStatement(""), true);
assert.equal(isWriteStatement("   "), true);
// "\r" isolado: só parte dos engines encerra o comentário de linha nele
assert.equal(isWriteStatement("-- x\rUPDATE t SET a=1\nSELECT 1"), true);
assert.equal(isWriteStatement("-- x\rSELECT 1\nUPDATE t SET a=1"), true);
assert.equal(isWriteStatement("-- x\r\nSELECT 1"), false);
assert.equal(isWriteStatement("-- a\r\n-- b\r\nSELECT 1"), false);

// Índices não-únicos aparecem junto dos únicos
const gera = (schema: string, table: string, meta: Partial<Parameters<typeof generateInterface>[4]> = {}) =>
  generateInterface(schema, table, cols, oracle.typeToTs.bind(oracle), { kind: "table", ...meta });
const idxIface = gera("HR", "EMP", {
  indexes: [
    { indexName: "IX_NOME", unique: false, columns: ["NOME"] },
    { indexName: "UK_ID", unique: true, columns: ["ID"] },
  ],
});
assert.match(idxIface, /INDEX: IX_NOME \(NOME\)/);
assert.match(idxIface, /UNIQUE: UK_ID \(ID\)/);

// Nome da interface é sempre um identificador TypeScript válido
assert.match(gera("HR", "order-items"), /export interface OrderItems \{/);
assert.match(gera("HR", "2024_sales"), /export interface _2024Sales \{/);
assert.match(gera("HR", "---"), /export interface Unnamed \{/);

// Letras acentuadas são mantidas; o header declara a versão do formato
assert.match(gera("HR", "AÇÃO"), /export interface Ação \{/);
assert.match(gera("HR", "EMP"), /^\/\/ format: 2$/m);

// Nome com quebra de linha não vaza para fora do comentário de cabeçalho
for (const [schema, table] of [["HR\nINJETADO", "EMP"], ["HR", "EMP\nINJETADO"], ["HR", "EMP\u2028INJETADO"]]) {
  const hostil = gera(schema, table);
  assert.match(hostil.split("\n")[0], /^\/\/ .*INJETADO/);
  assert.doesNotMatch(hostil, /(^|[\r\n\u2028\u2029])INJETADO/);
}

// Nome de índice com */ não fecha o bloco JSDoc antes da hora
const fecha = gera("HR", "EMP", { indexes: [{ indexName: "IX */ alert(1)", unique: false, columns: ["NOME"] }] });
const antes = fecha.slice(0, fecha.indexOf("export interface"));
assert.equal(antes.split("*/").length - 1, 1);
assert.equal(antes.split("\n */\n").length - 1, 1);

// Todo o resto que vem do banco também passa pelo escape
const mal = "x */\ny";
const tudo = generateInterface(
  "HR",
  "EMP",
  [{ name: "ID", dataType: mal, nullable: false }],
  () => "number",
  {
    kind: "table",
    primaryKey: [mal],
    indexes: [{ indexName: "IX", unique: false, columns: [mal] }],
    checkConstraints: [{ name: mal, condition: mal }],
    foreignKeys: [{ constraintName: "FK", columns: ["ID"], referencedOwner: mal, referencedTable: mal, referencedColumns: [mal] }],
    incoming: [{ constraintName: "FK2", columns: [mal], referencedOwner: mal, referencedTable: mal, referencedColumns: [mal] }],
    impliedForeignKeys: [{ from: "HR.EMP.ID", to: mal, confidence: "high", evidence: mal }],
  },
);
// ignora a linha `// implied:` (JSON em comentário de linha, onde */ é inofensivo)
const semImplied = tudo.replace(/^\/\/ implied: .*\n/m, "");
// só dois fechamentos: o do bloco do objeto e o da coluna
assert.equal(semImplied.split("*/").length - 1, 2);
assert.doesNotMatch(semImplied, /^y/m);

// Índice funcional no MySQL devolve COLUMN_NAME nulo: não pode derrubar a geração
const funcional = gera("HR", "EMP", {
  indexes: [{ indexName: "IX_FN", unique: false, columns: [null as unknown as string, "NOME"] }],
});
assert.match(funcional, /INDEX: IX_FN \(\(expressão\), NOME\)/);

console.log("ok — domain/types.test.ts passou");
