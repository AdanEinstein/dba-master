import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { generateInterface, type ColumnInfo, type InterfaceMeta } from "../domain/types.js";
import {
  readCachedFreshToken,
  readFreshCache,
  tableCachePath,
  writeTableCache,
} from "./schema-cache.js";

const idType = (t: string) => (/int|number/i.test(t) ? "number" : "string");
const cols: ColumnInfo[] = [
  { name: "ID", dataType: "NUMBER", nullable: false },
  { name: "NOME", dataType: "VARCHAR2", nullable: true },
];

test("header emite // fresh: só quando freshToken existe", () => {
  const com = generateInterface("HR", "EMP", cols, idType, { kind: "table", freshToken: "tok-123" });
  assert.match(com, /^\/\/ fresh: tok-123$/m);
  assert.equal(readCachedFreshToken(com), "tok-123");

  const sem = generateInterface("HR", "EMP", cols, idType, { kind: "table" });
  assert.doesNotMatch(sem, /\/\/ fresh:/);
  assert.equal(readCachedFreshToken(sem), undefined);
});

test("readFreshCache: HIT com token igual, MISS com token diferente/ausente", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dba-cache-"));
  await writeTableCache(dir, "conn", "HR", "EMP", cols, idType, { kind: "table", freshToken: "v1" });

  // HIT: mesmo token → devolve caminho + contagem de colunas
  const hit = await readFreshCache(dir, "conn", "HR", "EMP", "v1");
  assert.ok(hit);
  assert.equal(hit.file, tableCachePath(dir, "conn", "HR", "EMP"));
  assert.equal(hit.columnCount, 2);

  // MISS: token divergente (schema mudou)
  assert.equal(await readFreshCache(dir, "conn", "HR", "EMP", "v2"), undefined);

  // MISS: arquivo inexistente
  assert.equal(await readFreshCache(dir, "conn", "HR", "OUTRA", "v1"), undefined);
});

test("cache antigo sem // fresh: nunca dá HIT", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dba-cache-"));
  // grava SEM freshToken (simula cache legado)
  await writeTableCache(dir, "conn", "HR", "OLD", cols, idType, { kind: "table" });
  const content = await readFile(tableCachePath(dir, "conn", "HR", "OLD"), "utf8");
  assert.equal(readCachedFreshToken(content), undefined);
  // qualquer token vivo → miss (não valida)
  assert.equal(await readFreshCache(dir, "conn", "HR", "OLD", "qualquer"), undefined);
});

const novoDir = () => mkdtemp(join(tmpdir(), "dba-cache-"));
const implied = [{ from: "HR.EMP.DEPT_ID", to: "HR.DEPT.ID", confidence: "high" as const, evidence: "nome" }];
const grava = (dir: string, meta: Partial<InterfaceMeta>, force = false) =>
  writeTableCache(dir, "conn", "HR", "EMP", cols, idType, { kind: "table", ...meta }, force);

test("token novo é regravado mesmo com o corpo igual", async () => {
  const dir = await novoDir();
  await grava(dir, { freshToken: "v1" });
  await grava(dir, { freshToken: "v2" });
  assert.ok(await readFreshCache(dir, "conn", "HR", "EMP", "v2"));
});

test("describe depois do generate grava o token", async () => {
  const dir = await novoDir();
  await grava(dir, {});
  await grava(dir, { freshToken: "v1" });
  assert.ok(await readFreshCache(dir, "conn", "HR", "EMP", "v1"));
});

test("escrita sem token preserva o token existente", async () => {
  const dir = await novoDir();
  await grava(dir, { freshToken: "v1" });
  const file = await grava(dir, {});
  assert.match(await readFile(file, "utf8"), /^\/\/ fresh: v1$/m);
});

test("FKs implícitas sobrevivem a uma escrita que não as conhece", async () => {
  const dir = await novoDir();
  await grava(dir, { impliedForeignKeys: implied });
  const file = await grava(dir, { freshToken: "v1" });
  assert.match(await readFile(file, "utf8"), /FK implícita \(inferida\)/);
  assert.ok(await readFreshCache(dir, "conn", "HR", "EMP", "v1"));
});

test("impliedForeignKeys vazio e explícito apaga as implícitas", async () => {
  const dir = await novoDir();
  await grava(dir, { impliedForeignKeys: implied });
  const file = await grava(dir, { impliedForeignKeys: [] });
  const content = await readFile(file, "utf8");
  assert.doesNotMatch(content, /FK implícita/);
  assert.doesNotMatch(content, /^\/\/ implied:/m);
});

test("force repara um arquivo com o corpo danificado", async () => {
  const dir = await novoDir();
  const file = await grava(dir, {});
  const original = await readFile(file, "utf8");
  const danificado = original.replace("NOME?:", "ERRADO?:");
  assert.notEqual(danificado, original);
  await writeFile(file, danificado, "utf8");
  await grava(dir, {}, true);
  assert.equal(await readFile(file, "utf8"), original);
});

test("arquivo legado sem // implied: ganha a linha na reescrita sem force", async () => {
  const dir = await novoDir();
  const file = await grava(dir, { impliedForeignKeys: implied });
  const legado = (await readFile(file, "utf8")).replace(/^\/\/ implied: .*\n/m, "");
  assert.doesNotMatch(legado, /^\/\/ implied:/m);
  assert.match(legado, /FK implícita/);
  await writeFile(file, legado, "utf8");
  await grava(dir, { impliedForeignKeys: implied });
  assert.match(await readFile(file, "utf8"), /^\/\/ implied: /m);
});

test("objeto inalterado não é regravado", async () => {
  const dir = await novoDir();
  const meta = { freshToken: "v1", impliedForeignKeys: implied };
  const file = await grava(dir, meta);
  const antes = (await stat(file)).mtimeMs;
  await new Promise((resolve) => setTimeout(resolve, 20));
  await grava(dir, meta);
  assert.equal((await stat(file)).mtimeMs, antes);
});

const dentro = (dir: string, p: string) => {
  const rel = relative(dir, p);
  assert.ok(!rel.startsWith("..") && !isAbsolute(rel), `fora do cache: ${p}`);
  assert.ok(p.endsWith(".ts"));
};

test("nome com separador de caminho fica dentro do cache", async () => {
  const dir = await novoDir();
  dentro(dir, tableCachePath(dir, "conn", "HR", "a/b"));
  dentro(dir, tableCachePath(dir, "conn", "HR", "../../../fora"));
});

test("segmentos .. não sobem de diretório", async () => {
  const dir = await novoDir();
  for (const p of [tableCachePath(dir, "conn", "..", "x"), tableCachePath(dir, "../fora", "HR", "x")]) {
    dentro(dir, p);
    assert.equal(relative(dir, p).split(/[\\/]/).length, 3);
  }
});

test("tabela a/b é gravada no caminho devolvido", async () => {
  const dir = await novoDir();
  const file = await writeTableCache(dir, "conn", "HR", "a/b", cols, idType, { kind: "table" });
  assert.equal(file, tableCachePath(dir, "conn", "HR", "a/b"));
  assert.ok((await stat(file)).isFile());
  assert.ok((await stat(join(dir, "conn", "tsconfig.json"))).isFile());
});

test("nomes comuns mantêm o mesmo caminho", async () => {
  const dir = await novoDir();
  assert.equal(tableCachePath(dir, "conn", "HR", "EMP"), join(dir, "conn", "HR", "EMP.ts"));
});

test("nome acentuado mantém o mesmo caminho", async () => {
  const dir = await novoDir();
  assert.equal(tableCachePath(dir, "conn", "HR", "AÇÃO"), join(dir, "conn", "HR", "AÇÃO.ts"));
});

test("arquivo sem // format: é MISS e a reescrita volta a dar HIT", async () => {
  const dir = await novoDir();
  const file = await grava(dir, { freshToken: "v1" });
  assert.ok(await readFreshCache(dir, "conn", "HR", "EMP", "v1"));
  const antigo = (await readFile(file, "utf8")).replace(/^\/\/ format: .*\n/m, "");
  assert.doesNotMatch(antigo, /^\/\/ format:/m);
  await writeFile(file, antigo, "utf8");
  assert.equal(await readFreshCache(dir, "conn", "HR", "EMP", "v1"), undefined);
  await grava(dir, { freshToken: "v1" });
  assert.ok(await readFreshCache(dir, "conn", "HR", "EMP", "v1"));
});
