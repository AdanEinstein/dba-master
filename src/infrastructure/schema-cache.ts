import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";
import {
  CACHE_FORMAT,
  generateInterface,
  type ColumnInfo,
  type ImpliedRelationship,
  type InterfaceMeta,
  type TypeMapper,
} from "../domain/types.js";

// Infraestrutura DB-agnóstica: persiste o cache de interfaces .ts no filesystem.

/** hash gravado no header do arquivo de cache. */
export function readCachedHash(content: string): string | undefined {
  const m = content.match(/^\/\/ hash: ([a-f0-9]+)$/m);
  return m ? m[1] : undefined;
}

/** Token de frescor gravado no header (`// fresh:`). Ausente em cache antigo → undefined. */
export function readCachedFreshToken(content: string): string | undefined {
  const m = content.match(/^\/\/ fresh: (.+)$/m);
  return m ? m[1].trim() : undefined;
}

/** FKs implícitas gravadas no header (`// implied:`) pelo generate. Ausente/ilegível → undefined. */
export function readCachedImplied(content: string): ImpliedRelationship[] | undefined {
  const m = content.match(/^\/\/ implied: (.+)$/m);
  if (!m) return undefined;
  try {
    return JSON.parse(m[1]);
  } catch {
    return undefined;
  }
}

// Identificador do banco vira segmento de caminho: letras e dígitos (Unicode) e _$#.- passam crus; o resto vira %XX.
// "." e tudo que começa com ".." têm os pontos codificados: não sobe de diretório e o
// caminho relativo nunca começa com "..".
function seg(s: string): string {
  const enc = s.replace(/[^\p{L}\p{N}_$#.-]/gu, (c) => "%" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(2, "0"));
  return /^\.(\.|$)/.test(enc) ? enc.replace(/\./g, "%2E") : enc;
}

/** Caminho do .ts de um objeto: cacheDir/<connectionName>/<OWNER>/<OBJ>.ts (segmentos codificados). */
export function tableCachePath(cacheDir: string, connectionName: string, owner: string, table: string): string {
  const file = join(cacheDir, seg(connectionName), seg(owner), `${seg(table)}.ts`);
  const rel = relative(cacheDir, file);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`Caminho de cache fora de ${cacheDir}: ${owner}.${table}`);
  return file;
}

// Conta as linhas de coluna da interface (`  KEY: tipo;`), ignorando JSDoc e `}`.
// ponytail: heurística por regex — suficiente pro columnCount informativo da resposta enxuta.
function countCachedColumns(content: string): number {
  return (content.match(/^ {2}("|\w)[^\n]*;$/gm) ?? []).length;
}

/**
 * Fast-path do cache: se o .ts existe, está no formato atual (`// format:`) e seu
 * token de frescor bate com `token`, devolve o caminho + contagem de colunas (sem describe). Caso contrário undefined.
 */
export async function readFreshCache(
  cacheDir: string,
  connectionName: string,
  owner: string,
  table: string,
  token: string,
): Promise<{ file: string; columnCount: number } | undefined> {
  const file = tableCachePath(cacheDir, connectionName, owner, table);
  try {
    const content = await readFile(file, "utf8");
    // Formato antigo → miss: o describe completo regrava o arquivo (uma vez por objeto).
    const atual = content.split("\n").includes(`// format: ${CACHE_FORMAT}`);
    if (atual && readCachedFreshToken(content) === token) {
      return { file, columnCount: countCachedColumns(content) };
    }
  } catch {
    // arquivo não existe — miss
  }
  return undefined;
}

/**
 * Grava a interface .ts da tabela/view em cacheDir/<connectionName>/<OWNER>/<OBJ>.ts.
 * Só pula a escrita se o conteúdo gerado for idêntico ao do arquivo atual (a menos
 * de `force`). O que `meta` não informa (`undefined`) é herdado do arquivo existente:
 * FKs implícitas e token. `impliedForeignKeys: []` apaga as implícitas.
 * O mapeamento de tipos vem do provider (DB-específico); `meta` traz kind/relacionamentos.
 *
 * ponytail: o cache é invalidado pelo conteúdo gerado. Criar uma FK em
 * OUTRA tabela apontando p/ esta altera o conteúdo (seção "referenciada por"),
 * invalidando o cache corretamente.
 */
export async function writeTableCache(
  cacheDir: string,
  connectionName: string,
  owner: string,
  table: string,
  columns: ColumnInfo[],
  typeToTs: TypeMapper,
  meta: InterfaceMeta,
  force = false,
): Promise<string> {
  const file = tableCachePath(cacheDir, connectionName, owner, table);
  const dir = dirname(file);

  let existing: string | undefined;
  try {
    existing = await readFile(file, "utf8");
  } catch {
    // arquivo não existe ainda — segue gerando
  }

  const effective: InterfaceMeta = { ...meta };
  if (existing !== undefined) {
    if (effective.impliedForeignKeys === undefined) effective.impliedForeignKeys = readCachedImplied(existing);
    if (effective.freshToken === undefined) effective.freshToken = readCachedFreshToken(existing);
  }

  const content = generateInterface(owner, table, columns, typeToTs, effective);

  // Compara o arquivo inteiro: o hash não cobre o header (`// fresh:`, `// implied:`).
  if (!force && existing === content) return file; // inalterada

  await mkdir(dir, { recursive: true });
  // Escrita atômica; o UUID evita colisão entre duas chamadas paralelas do mesmo processo.
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, content, "utf8");
  await rename(tmp, file);

  const connectionDir = dirname(dir);
  const tsConfigPath = join(connectionDir, "tsconfig.json");
  try {
    await writeFile(
      tsConfigPath,
      JSON.stringify(
        {
          compilerOptions: {
            target: "esnext",
            moduleResolution: "node",
            allowJs: true,
            skipLibCheck: true,
          },
          include: ["**/*.ts"],
        },
        null,
        2
      ),
      { flag: "wx" }
    );
  } catch {
    // ignora erro (arquivo já existe)
  }

  return file;
}
