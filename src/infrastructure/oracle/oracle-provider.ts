import type { Config, ConnectionConfig } from "../../config.js";
import type { Capabilities, DatabaseProvider } from "../../domain/database-provider.js";
import type {
  TableRef, TableSchema, ViewRef, ViewSchema, Relationships, DdlResult,
  ProcedureRef, PackageRef, ScheduledJob, RunSqlResult,
  ColumnInfo, ForeignKey, IndexInfo, ArgumentInfo, CheckConstraint, SchemaInventory, CompileResult,
} from "../../domain/types.js";
import { OracleConnection } from "./oracle-connection.js";
import { parsePlsqlSource, alterCompileSql } from "./plsql-source.js";
import { OracleQueries, type ColumnRow, type FkRow, type IndexRow, type CheckRow, type ArgumentRow } from "./oracle-queries.js";

// Adapter Oracle: implementa o port DatabaseProvider usando node-oracledb.
// Concentra o que é específico do Oracle: driver, SQL ALL_*/DBMS_METADATA e mapeamento de tipos.

export class OracleProvider implements DatabaseProvider {
  readonly engine = "oracle";
  readonly capabilities: Capabilities = { packages: true, scheduledJobs: true };

  private readonly conn: OracleConnection;
  private readonly q: OracleQueries;

  constructor(connCfg: ConnectionConfig, _globalCfg: Config) {
    this.conn = new OracleConnection(connCfg);
    this.q = new OracleQueries(this.conn, connCfg.schemaFilter ?? []);
  }

  /** Mapeia tipo Oracle → tipo TS que o driver oracledb retorna. */
  typeToTs(dataType: string): string {
    const t = dataType.toUpperCase();
    if (/^(VARCHAR2|NVARCHAR2|CHAR|NCHAR|CLOB|NCLOB|LONG|ROWID|UROWID)/.test(t)) return "string";
    if (/^(NUMBER|FLOAT|BINARY_FLOAT|BINARY_DOUBLE|INTEGER|DEC|NUMERIC|SMALLINT)/.test(t)) return "number";
    if (/^(DATE|TIMESTAMP)/.test(t)) return "Date"; // oracledb retorna JS Date para DATE/TIMESTAMP
    if (/^(BLOB|RAW|LONG RAW|BFILE)/.test(t)) return "Buffer";
    return "unknown";
  }

  async listDdlTimes(schema?: string): Promise<{ owner: string; name: string; lastDdlTime: string }[]> {
    const rows = await this.q.findDdlTimes(schema);
    return rows.map((r) => ({ owner: r.OWNER, name: r.OBJECT_NAME, lastDdlTime: r.LAST_DDL_TIME?.toISOString() ?? "" }));
  }

  async getObjectFreshness(name: string, schema?: string): Promise<{ owner: string; name: string; token: string } | undefined> {
    const rows = await this.q.findObjectFreshness(name, schema);
    if (rows.length !== 1) return undefined; // não achou ou ambíguo → deixa o describe resolver
    const token = rows[0].LAST_DDL_TIME?.toISOString();
    return token ? { owner: rows[0].OWNER, name: rows[0].OBJECT_NAME, token } : undefined;
  }

  async listTables(schema?: string): Promise<TableRef[]> {
    const rows = await this.q.findTables(schema);
    return rows.map((r) => ({ owner: r.OWNER, tableName: r.TABLE_NAME, numRows: r.NUM_ROWS }));
  }

  async searchTables(pattern: string, schema?: string): Promise<TableRef[]> {
    const rows = await this.q.findTables(schema, pattern);
    return rows.map((r) => ({ owner: r.OWNER, tableName: r.TABLE_NAME, numRows: r.NUM_ROWS }));
  }

  async describeTable(table: string, schema?: string): Promise<TableSchema> {
    const owner = await this.resolveOwner(table, schema);
    const tab = table.toUpperCase();

    const cols = await this.q.findColumns(owner, tab);
    if (cols.length === 0) throw new Error(`Tabela não encontrada: ${owner}.${tab}`);
    const columns = mapColumns(cols);

    const primaryKey = (await this.q.findPrimaryKey(owner, tab)).map((r) => r.COLUMN_NAME);
    const foreignKeys = groupOutgoing(await this.q.findOutgoingFks(owner, tab));
    const indexes = groupIndexes(await this.q.findIndexes(owner, tab));
    const checkConstraints = mapChecks(await this.q.findCheckConstraints(owner, tab));
    const comment = await this.q.findObjectComment(owner, tab);
    const lastDdlTime = await this.q.findLastDdlTime(owner, tab);

    return { owner, tableName: tab, columns, primaryKey, foreignKeys, indexes, checkConstraints, comment, lastDdlTime };
  }

  async getRelationships(table: string, schema?: string): Promise<Relationships> {
    const owner = await this.resolveOwner(table, schema);
    const tab = table.toUpperCase();
    const outgoing = groupOutgoing(await this.q.findOutgoingFks(owner, tab));
    const incoming = groupIncoming(await this.q.findIncomingFks(owner, tab));
    // Sem FKs nos dois sentidos pode ser tabela inexistente (resolveOwner confia no schema informado).
    if (outgoing.length === 0 && incoming.length === 0 && (await this.q.findColumns(owner, tab)).length === 0) {
      throw new Error(`Tabela não encontrada: ${owner}.${tab}`);
    }
    return { owner, tableName: tab, outgoing, incoming };
  }

  async getSchemaInventory(schema?: string): Promise<SchemaInventory> {
    const [cols, pks, fks] = await Promise.all([
      this.q.inventoryColumns(schema),
      this.q.inventoryKeyColumns("P", schema),
      this.q.inventoryKeyColumns("R", schema),
    ]);
    return {
      columns: cols.map((r) => ({ owner: r.OWNER, table: r.TABLE_NAME, column: r.COLUMN_NAME, dataType: r.DATA_TYPE })),
      primaryKeys: pks.map((r) => ({ owner: r.OWNER, table: r.TABLE_NAME, column: r.COLUMN_NAME })),
      declaredFkColumns: fks.map((r) => ({ owner: r.OWNER, table: r.TABLE_NAME, column: r.COLUMN_NAME })),
    };
  }

  async listViews(schema?: string, pattern?: string): Promise<ViewRef[]> {
    const rows = await this.q.findViews(schema, pattern);
    return rows.map((r) => ({ owner: r.OWNER, viewName: r.VIEW_NAME }));
  }

  async describeView(view: string, schema?: string): Promise<ViewSchema> {
    const owner = await this.resolveViewOwner(view, schema);
    const vw = view.toUpperCase();

    const cols = await this.q.findColumns(owner, vw);
    if (cols.length === 0) throw new Error(`View não encontrada: ${owner}.${vw}`);

    const text = await this.q.findViewText(owner, vw);
    const comment = await this.q.findObjectComment(owner, vw);
    const lastDdlTime = await this.q.findLastDdlTime(owner, vw, "VIEW");

    return { owner, viewName: vw, columns: mapColumns(cols), text, comment, lastDdlTime };
  }

  async getDdl(name: string, schema?: string, objectType?: string): Promise<DdlResult> {
    const obj = name.toUpperCase();
    let owner = schema?.toUpperCase();
    let type = objectType?.toUpperCase();

    if (!owner || !type) {
      const rows = await this.q.findObjectForDdl(obj, schema);
      if (rows.length === 0) throw new Error(`Objeto não encontrado: ${obj}`);
      const owners = [...new Set(rows.map((r) => r.OWNER))];
      if (!owner && owners.length > 1) {
        throw new Error(`Objeto ${obj} existe em múltiplos schemas: ${owners.join(", ")}. Informe 'schema'.`);
      }
      owner = owner ?? rows[0].OWNER;
      type = type ?? rows[0].OBJECT_TYPE;
    }

    // DBMS_METADATA usa 'PACKAGE_BODY' (underscore) para o corpo do package.
    const ddl = await this.q.fetchDdl(type.replace(/ /g, "_"), obj, owner);
    return { owner, objectName: obj, objectType: type, ddl };
  }

  // Argumentos/subprogramas: 1-2 queries em lote, só p/ os `limit` primeiros (os que a tool mostra).
  // Os demais voltam sem detalhe — a tool os corta, mas a contagem total continua certa.
  async listProcedures(schema?: string, pattern?: string, limit?: number): Promise<ProcedureRef[]> {
    const rows = await this.q.findRoutines(schema, pattern);
    const head = rows.slice(0, limit ?? rows.length);
    const args = groupBy(
      await this.q.findArguments(head.map((r) => r.OWNER), head.map((r) => r.OBJECT_NAME), false),
      (a) => `${a.OWNER}|${a.OBJECT_NAME}`,
    );
    return rows.map((r) => ({
      owner: r.OWNER,
      name: r.OBJECT_NAME,
      packageName: null,
      objectType: r.OBJECT_TYPE as "PROCEDURE" | "FUNCTION",
      arguments: mapArguments(args.get(`${r.OWNER}|${r.OBJECT_NAME}`)),
    }));
  }

  async listPackages(schema?: string, pattern?: string, limit?: number): Promise<PackageRef[]> {
    const pkgs = await this.q.findPackages(schema, pattern);
    const head = pkgs.slice(0, limit ?? pkgs.length);
    const owners = head.map((p) => p.OWNER);
    const names = head.map((p) => p.OBJECT_NAME);
    const [subs, args] = await Promise.all([
      this.q.findPackageSubprograms(owners, names),
      this.q.findArguments(owners, names, true),
    ]);
    const subsBy = groupBy(subs, (s) => `${s.OWNER}|${s.OBJECT_NAME}`);
    const argsBy = groupBy(args, (a) => `${a.OWNER}|${a.PACKAGE_NAME}|${a.OBJECT_NAME}`);
    return pkgs.map((p) => ({
      owner: p.OWNER,
      name: p.OBJECT_NAME,
      subprograms: (subsBy.get(`${p.OWNER}|${p.OBJECT_NAME}`) ?? []).map((s) => ({
        owner: p.OWNER,
        name: s.PROCEDURE_NAME,
        packageName: p.OBJECT_NAME,
        objectType: "PROCEDURE" as const, // ALL_PROCEDURES não distingue func/proc de forma confiável
        arguments: mapArguments(argsBy.get(`${p.OWNER}|${p.OBJECT_NAME}|${s.PROCEDURE_NAME}`)),
      })),
    }));
  }

  async listScheduledJobs(schema?: string, pattern?: string): Promise<ScheduledJob[]> {
    const rows = await this.q.findSchedulerJobs(schema, pattern);
    return rows.map((r) => ({
      owner: r.OWNER,
      jobName: r.JOB_NAME,
      jobAction: r.JOB_ACTION,
      scheduleType: r.SCHEDULE_TYPE,
      repeatInterval: r.REPEAT_INTERVAL,
      enabled: r.ENABLED === "TRUE",
      state: r.STATE,
      lastStartDate: r.LAST_START_DATE?.toISOString() ?? null,
      nextRunDate: r.NEXT_RUN_DATE?.toISOString() ?? null,
      comments: r.COMMENTS,
      engineSpecific: { jobStyle: r.JOB_STYLE, jobType: r.JOB_TYPE },
    }));
  }

  async runSql(sql: string, maxRows = 200): Promise<RunSqlResult> {
    const r = await this.q.runSql(sql, maxRows);
    return r.rows ? { rows: r.rows, rowCount: r.rows.length } : { rowCount: r.affected ?? 0 };
  }

  async compileObject(opts: { name?: string; schema?: string; objectType?: string; source?: string }): Promise<CompileResult[]> {
    if (opts.source) {
      // Deploy: script inteiro numa sessão. Nenhuma unidade aborta as demais — as anteriores
      // já foram aplicadas e o agente precisa saber o que entrou e o que falhou.
      return this.conn.session(async (exec) => {
        const out: CompileResult[] = [];
        for (const u of parsePlsqlSource(opts.source!)) {
          const base = { owner: u.owner ?? "", objectName: u.name, objectType: u.type, errors: [] };
          if (u.kind === "skipped") {
            out.push({ ...base, status: "SKIPPED" });
            continue;
          }
          try {
            await exec(u.sql);
            if (u.kind === "sql") {
              out.push({ ...base, status: "EXECUTED" });
              continue;
            }
            // Sem owner no CREATE, o objeto cai no CURRENT_SCHEMA da sessão (respeita ALTER SESSION).
            base.owner ||= (await exec<{ S: string }>(`SELECT SYS_CONTEXT('USERENV','CURRENT_SCHEMA') AS s FROM dual`))[0].S;
            out.push(...(await this.compileStatus(base.owner, u.name, [u.type])));
          } catch (e) {
            out.push({ ...base, status: "FAILED", error: e instanceof Error ? e.message : String(e) });
          }
        }
        return out;
      });
    }

    if (!opts.name) throw new Error("Informe name (recompilar) ou source (deploy).");
    const name = opts.name.toUpperCase();
    let owner = opts.schema?.toUpperCase();
    let type = opts.objectType?.toUpperCase().replace(/\s+/g, " ");
    if (!owner || !type) {
      const rows = await this.q.findObjectForDdl(name, owner);
      if (rows.length === 0) throw new Error(`Objeto não encontrado: ${name}`);
      const owners = [...new Set(rows.map((r) => r.OWNER))];
      if (!owner && owners.length > 1) {
        throw new Error(`Objeto ${name} existe em múltiplos schemas: ${owners.join(", ")}. Informe 'schema'.`);
      }
      owner = owner ?? rows[0].OWNER;
      type = type ?? rows[0].OBJECT_TYPE; // findObjectForDdl prioriza PACKAGE
    }
    await this.q.execDdl(alterCompileSql(type, owner, name));
    // ALTER PACKAGE/TYPE ... COMPILE recompila spec e body juntos.
    const types = type === "PACKAGE" || type === "TYPE" ? [type, `${type} BODY`] : [type];
    return this.compileStatus(owner, name, types);
  }

  close(): Promise<void> {
    return this.conn.close();
  }

  // --- privados ----------------------------------------------------------

  /** Status (ALL_OBJECTS) + erros (ALL_ERRORS) de cada tipo pedido que existir. */
  private async compileStatus(owner: string, name: string, types: string[]): Promise<CompileResult[]> {
    const [status, errors] = await Promise.all([
      this.q.findCompileStatus(owner, name),
      this.q.findCompileErrors(owner, name),
    ]);
    return status
      .filter((s) => types.includes(s.OBJECT_TYPE))
      .map((s) => ({
        owner,
        objectName: name,
        objectType: s.OBJECT_TYPE,
        status: s.STATUS,
        errors: errors
          .filter((e) => e.TYPE === s.OBJECT_TYPE)
          .map((e) => ({ line: e.LINE, position: e.POSITION, text: e.TEXT.trim(), attribute: e.ATTRIBUTE })),
      }));
  }

  private async resolveOwner(table: string, schema?: string): Promise<string> {
    if (schema) return schema.toUpperCase();
    const rows = await this.q.findTableOwners(table);
    if (rows.length === 0) throw new Error(`Tabela não encontrada: ${table}`);
    if (rows.length > 1)
      throw new Error(
        `Tabela ${table} existe em múltiplos schemas: ${rows.map((r) => r.OWNER).join(", ")}. Informe 'schema'.`,
      );
    return rows[0].OWNER;
  }

  private async resolveViewOwner(view: string, schema?: string): Promise<string> {
    if (schema) return schema.toUpperCase();
    const rows = await this.q.findViewOwners(view);
    if (rows.length === 0) throw new Error(`View não encontrada: ${view}`);
    if (rows.length > 1)
      throw new Error(
        `View ${view} existe em múltiplos schemas: ${rows.map((r) => r.OWNER).join(", ")}. Informe 'schema'.`,
      );
    return rows[0].OWNER;
  }
}

// --- Colunas / FKs / índices (linhas Oracle → DTO) ------------------------

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) (m.get(key(r)) ?? m.set(key(r), []).get(key(r))!).push(r);
  return m;
}

function mapArguments(rows: ArgumentRow[] = []): ArgumentInfo[] {
  return rows.map((r) => ({ name: r.ARGUMENT_NAME, position: r.POSITION, dataType: r.DATA_TYPE, inOut: r.IN_OUT }));
}

/** Mapeia linhas de all_tab_columns → ColumnInfo. Usado por tabelas e views. */
function mapColumns(cols: ColumnRow[]): ColumnInfo[] {
  return cols.map((c) => ({
    name: c.COLUMN_NAME,
    dataType: c.DATA_TYPE,
    nullable: c.NULLABLE === "Y",
    dataLength: c.DATA_LENGTH,
    dataPrecision: c.DATA_PRECISION,
    dataScale: c.DATA_SCALE,
    dataDefault: c.DATA_DEFAULT?.trim() ?? null,
    comment: c.COMMENTS?.trim() ?? null,
  }));
}

// Oracle grava NOT NULL como check constraint `"COL" IS NOT NULL` — a nullability
// já vem da coluna, então descartamos essas para não poluir o JSDoc.
const NOT_NULL_CHECK = /^"?\w+"?\s+IS\s+NOT\s+NULL$/i;

function mapChecks(rows: CheckRow[]): CheckConstraint[] {
  return rows
    .map((r) => ({ name: r.CONSTRAINT_NAME, condition: (r.SEARCH_CONDITION ?? "").trim() }))
    .filter((c) => c.condition && !NOT_NULL_CHECK.test(c.condition));
}


function groupOutgoing(rows: FkRow[]): ForeignKey[] {
  const map = new Map<string, ForeignKey>();
  for (const r of rows) {
    let fk = map.get(r.CONSTRAINT_NAME);
    if (!fk) {
      fk = { constraintName: r.CONSTRAINT_NAME, columns: [], referencedOwner: r.R_OWNER, referencedTable: r.R_TABLE, referencedColumns: [] };
      map.set(r.CONSTRAINT_NAME, fk);
    }
    fk.columns.push(r.COLUMN_NAME);
    fk.referencedColumns.push(r.R_COLUMN);
  }
  return [...map.values()];
}

/** Entrada: columns = colunas da tabela filha; referencedColumns = colunas desta tabela. */
function groupIncoming(rows: FkRow[]): ForeignKey[] {
  const map = new Map<string, ForeignKey>();
  for (const r of rows) {
    const key = `${r.OWNER}|${r.TABLE_NAME}|${r.CONSTRAINT_NAME}`;
    let fk = map.get(key);
    if (!fk) {
      fk = { constraintName: r.CONSTRAINT_NAME, columns: [], referencedOwner: r.OWNER, referencedTable: r.TABLE_NAME, referencedColumns: [] };
      map.set(key, fk);
    }
    fk.columns.push(r.COLUMN_NAME);
    fk.referencedColumns.push(r.R_COLUMN);
  }
  return [...map.values()];
}

function groupIndexes(rows: IndexRow[]): IndexInfo[] {
  const map = new Map<string, IndexInfo>();
  for (const r of rows) {
    let idx = map.get(r.INDEX_NAME);
    if (!idx) {
      idx = { indexName: r.INDEX_NAME, unique: r.UNIQUENESS === "UNIQUE", columns: [] };
      map.set(r.INDEX_NAME, idx);
    }
    idx.columns.push(r.COLUMN_NAME);
  }
  return [...map.values()];
}
