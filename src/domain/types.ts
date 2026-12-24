import { createHash } from "node:crypto";

// Camada de domínio: modelos (DTOs) e lógica pura, sem dependência de I/O.
// --- Modelos de tabela ---------------------------------------------------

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

export interface TableRef {
  owner: string;
  tableName: string;
  numRows: number | null;
}

export interface ForeignKey {
  constraintName: string;
  columns: string[];
  referencedOwner: string;
  referencedTable: string;
  referencedColumns: string[];
}

export interface IndexInfo {
  indexName: string;
  unique: boolean;
  columns: string[];
}

export interface CheckConstraint {
  name: string;
  condition: string;
}

// --- Modelos de view ----------------------------------------------------

export interface ViewRef {
  owner: string;
  viewName: string;
}

/** Descreve uma view: colunas + o SELECT que a define. Views não têm PK/FK/índices. */
export interface ViewSchema {
  owner: string;
  viewName: string;
  columns: ColumnInfo[];
  /** O SELECT da view (all_views.TEXT). */
  text: string;
  /** COMMENT ON TABLE/VIEW (all_tab_comments). */
  comment?: string | null;
  /** Timestamp da última mudança de DDL — usado pelo cache incremental. */
  lastDdlTime?: string;
}

/** Retornado pelo provider: descreve a tabela sem o artefato de cache. */
export interface TableSchema {
  owner: string;
  tableName: string;
  columns: ColumnInfo[];
  primaryKey: string[];
  foreignKeys: ForeignKey[];
  indexes: IndexInfo[];
  checkConstraints: CheckConstraint[];
  /** COMMENT ON TABLE (all_tab_comments). */
  comment?: string | null;
  /** Timestamp da última mudança de DDL — usado pelo cache incremental. */
  lastDdlTime?: string;
}

/** Resposta da tool describe_table: TableSchema + o caminho do .ts gerado. */
export interface TableDescription extends TableSchema {
  cacheFile: string;
}

export interface Relationships {
  owner: string;
  tableName: string;
  outgoing: ForeignKey[];
  incoming: ForeignKey[];
}

// --- FK implícita (banco legado sem constraints declaradas) --------------

/** Coluna qualquer do schema (inventário para inferência de FK). */
export interface SchemaColumn {
  owner: string;
  table: string;
  column: string;
  dataType: string;
}

/** Coluna que participa de uma PK ou de uma FK declarada. */
export interface SchemaKeyColumn {
  owner: string;
  table: string;
  column: string;
}

/** Inventário de um schema: base da heurística de FK implícita (DB-agnóstico). */
export interface SchemaInventory {
  columns: SchemaColumn[];
  primaryKeys: SchemaKeyColumn[];
  /** Colunas já cobertas por uma FK declarada — excluídas da inferência. */
  declaredFkColumns: SchemaKeyColumn[];
}

/** Candidato a FK implícita detectado por convenção de nome. */
export interface ImpliedRelationship {
  /** "OWNER.TABLE.COLUMN" da coluna candidata. */
  from: string;
  /** "OWNER.TABLE.PKCOLUMN" da tabela alvo. */
  to: string;
  confidence: "high" | "medium";
  evidence: string;
}

// --- Modelos de PL/SQL ---------------------------------------------------

export interface ArgumentInfo {
  name: string | null; // null = valor de retorno de function
  position: number;
  dataType: string | null;
  inOut: string; // IN, OUT, IN/OUT
}

export interface ProcedureRef {
  owner: string;
  name: string;
  /** Nome do package quando o subprograma pertence a um; null se standalone. */
  packageName: string | null;
  objectType: "PROCEDURE" | "FUNCTION";
  arguments: ArgumentInfo[];
}

export interface PackageRef {
  owner: string;
  name: string;
  subprograms: ProcedureRef[];
}

// --- Modelos de scheduler / SQL -----------------------------------------

/** Job agendado, genérico entre bancos. Campos específicos de um engine são opcionais. */
export interface ScheduledJob {
  owner: string;
  jobName: string;
  jobAction: string | null;
  scheduleType: string | null;
  repeatInterval: string | null;
  enabled: boolean;
  state: string | null;
  lastStartDate: string | null;
  nextRunDate: string | null;
  comments: string | null;
  /** Atributos específicos do engine (ex.: job_style/job_type no Oracle). */
  engineSpecific?: Record<string, unknown>;
}

export interface DdlResult {
  owner: string;
  objectName: string;
  objectType: string;
  ddl: string;
}

export interface RunSqlResult {
  rows?: Record<string, unknown>[];
  rowCount: number;
}

/** Erro/aviso de compilação de um objeto (ex.: ALL_ERRORS no Oracle). */
export interface CompileError {
  line: number;
  position: number;
  text: string;
  /** ERROR | WARNING */
  attribute: string;
}

/** Resultado de compilar uma unidade (spec, body, procedure...). */
export interface CompileResult {
  owner: string;
  objectName: string;
  objectType: string;
  /** VALID | INVALID | FAILED (o statement lançou erro, ver `error`) | EXECUTED (SQL sem status) | SKIPPED (comando SQL*Plus). */
  status: string;
  errors: CompileError[];
  error?: string;
}

// --- Lógica pura ---------------------------------------------------------

/** Converte um tipo nativo do banco para o tipo TypeScript. Cada provider fornece o seu. */
export type TypeMapper = (dataType: string) => string;

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Metadados que enriquecem a interface gerada (base de conhecimento). */
export interface InterfaceMeta {
  kind: "table" | "view";
  lastDdlTime?: string;
  /** Token de frescor gravado no header (`// fresh:`) p/ a fast-path do cache validar sem describe. */
  freshToken?: string;
  comment?: string | null;
  primaryKey?: string[];
  foreignKeys?: ForeignKey[]; // saída (esta tabela → outra)
  incoming?: ForeignKey[]; // entrada (outra tabela → esta)
  /** FKs implícitas inferidas por nome (banco legado) cuja origem é esta tabela. */
  impliedForeignKeys?: ImpliedRelationship[];
  checkConstraints?: CheckConstraint[];
  indexes?: IndexInfo[];
}

/** Versão do formato do .ts em cache. Suba quando o conteúdo gerado mudar de forma. */
export const CACHE_FORMAT = 2;

/** Comentário JSDoc de uma linha, escapando o fechamento de bloco. */
function safeComment(text: string): string {
  return text.replace(/\*\//g, "* /").replace(/\s*[\r\n\u2028\u2029]+\s*/g, " ").trim();
}

/**
 * Gera o corpo de uma interface TypeScript a partir das colunas de uma tabela/view.
 * DB-agnóstico: recebe o mapeamento de tipos do provider (ex.: NUMBER→number).
 * O bloco JSDoc do objeto traz kind, comentário, PK, UNIQUE, INDEX, CHECK e relacionamentos.
 */
export function generateInterface(
  schema: string,
  table: string,
  columns: ColumnInfo[],
  typeToTs: TypeMapper,
  meta: InterfaceMeta,
): string {
  const ifaceName = toPascalCase(table);
  // Todo valor vindo do banco passa por `s` antes de virar texto de comentário.
  const s = safeComment;
  // Índice funcional no MySQL não tem coluna (COLUMN_NAME nulo).
  const list = (xs: string[]) => xs.map((x) => s(x ?? "(expressão)")).join(", ");

  // Mapa coluna → FK de saída, para anotar a coluna com seu alvo.
  const colToFk = new Map<string, string>();
  for (const fk of meta.foreignKeys ?? []) {
    fk.columns.forEach((col, i) => {
      const ref = fk.referencedColumns[i] ?? fk.referencedColumns[0];
      colToFk.set(col, `${fk.referencedOwner}.${fk.referencedTable}.${ref}`);
    });
  }

  // Mapa coluna → FK implícita (inferida por nome), para anotar a coluna.
  const colToImplied = new Map<string, ImpliedRelationship>();
  for (const r of meta.impliedForeignKeys ?? []) {
    colToImplied.set(r.from.split(".").pop() ?? "", r);
  }

  const lines = columns.map((c) => {
    const tsType = typeToTs(c.dataType);
    const key = IDENT.test(c.name) ? c.name : JSON.stringify(c.name);
    const opt = c.nullable ? "?" : "";
    const nul = c.nullable ? " | null" : "";
    const parts = [`${s(c.dataType)}${c.nullable ? " (nullable)" : ""}`];
    if (c.comment) parts.push(s(c.comment));
    const fk = colToFk.get(c.name);
    if (fk) parts.push(`FK → ${s(fk)}`);
    const implied = colToImplied.get(c.name);
    if (implied) parts.push(`FK? → ${s(implied.to)} (implícita, ${s(implied.confidence)})`);
    return `  /** ${parts.join(" — ")} */\n  ${key}${opt}: ${tsType}${nul};`;
  });

  // Bloco JSDoc do objeto: só emite se houver algo além das colunas.
  const doc: string[] = [];
  if (meta.comment) doc.push(s(meta.comment));
  if (meta.primaryKey?.length) doc.push(`PK: ${list(meta.primaryKey)}`);
  for (const idx of meta.indexes ?? []) {
    doc.push(`${idx.unique ? "UNIQUE" : "INDEX"}: ${s(idx.indexName)} (${list(idx.columns)})`);
  }
  for (const ck of meta.checkConstraints ?? []) {
    doc.push(`CHECK: ${s(ck.name)} (${s(ck.condition)})`);
  }
  for (const fk of meta.foreignKeys ?? []) {
    doc.push(`FK → ${s(fk.referencedOwner)}.${s(fk.referencedTable)} (${list(fk.columns)} → ${list(fk.referencedColumns)})`);
  }
  for (const fk of meta.incoming ?? []) {
    // incoming: fk.referenced* é ESTA tabela; fk.columns/table são a tabela filha.
    doc.push(`referenciada por ← ${s(fk.referencedOwner)}.${s(fk.referencedTable)} (${list(fk.columns)} → ${list(fk.referencedColumns)})`);
  }
  for (const r of meta.impliedForeignKeys ?? []) {
    doc.push(`FK implícita (inferida) → ${s(r.to)} [${s(r.confidence)}: ${s(r.evidence)}]`);
  }
  const docBlock = doc.length ? `/**\n${doc.map((l) => ` * ${l}`).join("\n")}\n */\n` : "";

  const body = `${docBlock}export interface ${ifaceName} {\n${lines.join("\n")}\n}\n`;
  const hash = createHash("sha256").update(body).digest("hex");
  // `// fresh:` só entra quando o provider forneceu token — cache antigo sem ela cai como miss.
  const freshLine = meta.freshToken ? `\n// fresh: ${meta.freshToken}` : "";
  // `// implied:` carrega as FKs inferidas p/ quem regravar sem conhecê-las. Os separadores
  // U+2028/U+2029 saem porque encerrariam o comentário `//`.
  const impliedLine = meta.impliedForeignKeys?.length
    ? `\n// implied: ${JSON.stringify(meta.impliedForeignKeys).replace(/[\u2028\u2029]/g, " ")}`
    : "";
  const header = `// ${s(schema)}.${s(table)}\n// kind: ${meta.kind}\n// format: ${CACHE_FORMAT}\n// hash: ${hash}${impliedLine}${freshLine}\n// gerado por dba-master — não editar à mão`;
  return `${header}\n${body}`;
}

/** Classifica um statement: true = escrita (DML/DDL/PLSQL), false = leitura (SELECT/WITH/EXPLAIN). */
export function isWriteStatement(sql: string): boolean {
  // ponytail: continua sendo guarda por primeiro token, não parser SQL. O scanner só
  // garante que o token lido aqui é o mesmo que o banco vai executar; na dúvida, escrita.
  let i = 0;
  for (;;) {
    while (i < sql.length && /[\s(]/.test(sql[i])) i++;
    if (sql.startsWith("--", i)) {
      const next = sql[i + 2];
      if (next !== undefined && !/\s/.test(next)) return true; // MySQL: "--x" não é comentário
      const nl = sql.indexOf("\n", i);
      if (nl < 0) return true; // só comentário
      // "\r" sem "\n" encerra o comentário no PostgreSQL/SQL Server, mas não no MySQL/Oracle: escrita.
      if (/\r(?!$)/.test(sql.slice(i, nl))) return true;
      i = nl + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      if (sql[i + 2] === "!" || sql.startsWith("M!", i + 2)) return true; // executável no MySQL/MariaDB
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) return true; // não terminado
      if (sql.slice(i + 2, end + 1).includes("/*")) return true; // aninhado (inclui "/*/"): engines divergem
      i = end + 2;
      continue;
    }
    break;
  }
  const word = /^[A-Za-z_][\w$#]*/.exec(sql.slice(i))?.[0].toUpperCase() ?? "";
  return !["SELECT", "WITH", "EXPLAIN"].includes(word);
}

function toPascalCase(name: string): string {
  const pascal = name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("")
    .replace(/[^\p{L}\p{N}_$]/gu, "");
  if (!pascal) return "Unnamed";
  return /^\p{N}/u.test(pascal) ? `_${pascal}` : pascal;
}
