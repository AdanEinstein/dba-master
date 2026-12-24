import type { Config, ConnectionConfig } from "../../config.js";
import type {
  DatabaseProvider,
  Capabilities,
} from "../../domain/database-provider.js";
import type {
  TableRef,
  TableSchema,
  ViewRef,
  ViewSchema,
  Relationships,
  SchemaInventory,
  DdlResult,
  ProcedureRef,
  PackageRef,
  ScheduledJob,
  RunSqlResult,
  ColumnInfo,
  ForeignKey,
} from "../../domain/types.js";
import { MysqlConnection } from "./mysql-connection.js";
import { MysqlQueries, type MysqlColumnRow, type MysqlFkRow } from "./mysql-queries.js";

export class MysqlProvider implements DatabaseProvider {
  public readonly engine = "mysql";
  public readonly capabilities: Capabilities = {
    packages: false,
    scheduledJobs: true,
  };

  private conn: MysqlConnection;
  private queries: MysqlQueries;

  constructor(cfg: ConnectionConfig, globalCfg: Config) {
    this.conn = new MysqlConnection(cfg);
    this.queries = new MysqlQueries(this.conn, cfg.schemaFilter ?? []);
  }

  typeToTs(dataType: string): string {
    const t = dataType.toLowerCase();
    if (/^(int|integer|tinyint|smallint|mediumint|bigint|decimal|numeric|float|double|real|bit)/.test(t)) return "number";
    if (/^(char|varchar|text|tinytext|mediumtext|longtext|blob|tinyblob|mediumblob|longblob|enum|set|json|binary|varbinary)/.test(t)) return "string";
    if (/^(date|time|datetime|timestamp|year)/.test(t)) return "Date";
    return "unknown";
  }

  async getObjectFreshness(name: string, schema?: string): Promise<{ owner: string; name: string; token: string } | undefined> {
    const rows = await this.queries.findObjectFreshness(name, schema);
    const uniq = rows.filter((r) => r.name.toLowerCase() === name.toLowerCase());
    if (uniq.length !== 1) return undefined; // não achou ou ambíguo → describe resolve
    const t = uniq[0].token;
    const token = t instanceof Date ? t.toISOString() : t ? String(t) : "";
    return token ? { owner: uniq[0].owner, name: uniq[0].name, token } : undefined;
  }

  async listTables(schema?: string): Promise<TableRef[]> {
    const rows = await this.queries.findTables(schema);
    return rows.map((r) => ({
      owner: r.owner,
      tableName: r.table_name,
      numRows: r.num_rows ? Number(r.num_rows) : null,
    }));
  }

  async searchTables(pattern: string, schema?: string): Promise<TableRef[]> {
    const rows = await this.queries.findTables(schema, pattern);
    return rows.map((r) => ({
      owner: r.owner,
      tableName: r.table_name,
      numRows: r.num_rows ? Number(r.num_rows) : null,
    }));
  }

  async describeTable(table: string, schema?: string): Promise<TableSchema> {
    const tbl = await this.resolveTable(table, schema);

    const cRows = await this.queries.findColumns(tbl.table_name, tbl.owner);
    const columns = mapColumns(cRows);

    const fkRows = await this.queries.findFks(tbl.table_name, tbl.owner, "outgoing");

    const pkRows = await this.queries.findPrimaryKey(tbl.table_name, tbl.owner);
    const idxRows = await this.queries.findIndexes(tbl.table_name, tbl.owner);
    const chkRows = await this.queries.findCheckConstraints(tbl.table_name, tbl.owner);

    const primaryKey = pkRows.map(r => r.column_name);
    
    const idxMap = new Map<string, import("../../domain/types.js").IndexInfo>();
    for (const r of idxRows) {
      let idx = idxMap.get(r.index_name);
      if (!idx) {
        idx = { indexName: r.index_name, unique: r.non_unique === 0, columns: [] };
        idxMap.set(r.index_name, idx);
      }
      idx.columns.push(r.column_name);
    }
    const indexes = Array.from(idxMap.values());

    const checkConstraints = chkRows.map(r => ({ name: r.constraint_name, condition: r.check_clause }));

    return {
      owner: tbl.owner,
      tableName: tbl.table_name,
      columns,
      primaryKey,
      foreignKeys: groupFks(fkRows),
      indexes,
      checkConstraints,
    };
  }

  async getRelationships(table: string, schema?: string): Promise<Relationships> {
    const tbl = await this.resolveTable(table, schema);
    const outRows = await this.queries.findFks(tbl.table_name, tbl.owner, "outgoing");
    const incRows = await this.queries.findFks(tbl.table_name, tbl.owner, "incoming");

    return {
      owner: tbl.owner,
      tableName: tbl.table_name,
      outgoing: groupFks(outRows),
      incoming: groupIncoming(incRows),
    };
  }

  async getSchemaInventory(schema?: string): Promise<SchemaInventory> {
    const [cols, pks, fks] = await Promise.all([
      this.queries.inventoryColumns(schema),
      this.queries.inventoryKeyColumns("PRIMARY KEY", schema),
      this.queries.inventoryKeyColumns("FOREIGN KEY", schema),
    ]);
    return {
      columns: cols.map((r) => ({ owner: r.owner, table: r.table_name, column: r.column_name, dataType: r.data_type })),
      primaryKeys: pks.map((r) => ({ owner: r.owner, table: r.table_name, column: r.column_name })),
      declaredFkColumns: fks.map((r) => ({ owner: r.owner, table: r.table_name, column: r.column_name })),
    };
  }

  async listViews(schema?: string, pattern?: string): Promise<ViewRef[]> {
    const rows = await this.queries.findViews(schema, pattern);
    return rows.map((r) => ({
      owner: r.owner,
      viewName: r.view_name,
    }));
  }

  async describeView(view: string, schema?: string): Promise<ViewSchema> {
    const v = await this.resolveView(view, schema);

    const cRows = await this.queries.findColumns(v.view_name, v.owner);
    const columns = mapColumns(cRows);

    return {
      owner: v.owner,
      viewName: v.view_name,
      text: v.text,
      columns,
    };
  }

  async getDdl(name: string, schema?: string, objectType?: string): Promise<DdlResult> {
    const wanted = objectType?.toUpperCase();
    if (wanted && wanted !== "TABLE" && wanted !== "VIEW") {
      throw new Error(`get_ddl no MySQL suporta TABLE e VIEW; recebido '${objectType}'.`);
    }

    let type: "TABLE" | "VIEW";
    let owner: string;
    let objectName: string;
    if (wanted === "VIEW") {
      const v = await this.resolveView(name, schema);
      [type, owner, objectName] = ["VIEW", v.owner, v.view_name];
    } else if (wanted === "TABLE") {
      const t = await this.resolveTable(name, schema);
      [type, owner, objectName] = ["TABLE", t.owner, t.table_name];
    } else {
      const t = await this.lookupTable(name, schema);
      if (t) {
        [type, owner, objectName] = ["TABLE", t.owner, t.table_name];
      } else {
        const v = await this.lookupView(name, schema);
        if (!v) throw new Error(`Objeto não encontrado: ${schema ? schema + "." : ""}${name}`);
        [type, owner, objectName] = ["VIEW", v.owner, v.view_name];
      }
    }

    const q = (s: string) => "`" + s.replace(/`/g, "``") + "`";
    const target = `${q(owner)}.${q(objectName)}`;
    try {
      const rows = await this.conn.query<any>(`SHOW CREATE ${type} ${target}`);
      if (rows.length === 0) throw new Error(`Objeto não encontrado: ${target}`);

      const row = rows[0];
      const ddl = type === "VIEW" ? row["Create View"] : row["Create Table"];

      return { owner, objectName, objectType: type, ddl };
    } catch (e) {
      throw new Error(`Erro ao gerar DDL para ${target}: ${(e as Error).message}`);
    }
  }

  async listProcedures(schema?: string, pattern?: string): Promise<ProcedureRef[]> {
    const routines = await this.queries.findRoutines(schema, pattern);
    const params = await this.queries.findParameters(schema);

    // Agrupar parâmetros por rotina
    const paramMap = new Map<string, any[]>();
    for (const p of params) {
      const key = `${p.owner}.${p.routine_name}`;
      let list = paramMap.get(key);
      if (!list) {
        list = [];
        paramMap.set(key, list);
      }
      list.push(p);
    }

    return routines.map(r => {
      const key = `${r.owner}.${r.name}`;
      const rParams = paramMap.get(key) || [];
      return {
        owner: r.owner,
        name: r.name,
        packageName: null,
        objectType: r.type as "PROCEDURE" | "FUNCTION",
        arguments: rParams.map(p => ({
          name: p.param_name,
          position: p.position,
          dataType: p.data_type,
          inOut: p.mode
        }))
      };
    });
  }

  async listPackages(schema?: string, pattern?: string): Promise<PackageRef[]> {
    return [];
  }

  async listScheduledJobs(schema?: string, pattern?: string): Promise<ScheduledJob[]> {
    const events = await this.queries.findEvents(schema, pattern);
    return events.map(e => ({
      owner: e.owner,
      jobName: e.job_name,
      jobAction: e.job_action,
      scheduleType: e.schedule_type,
      repeatInterval: e.schedule_type === 'RECURRING' ? e.repeat_interval : null,
      enabled: e.status === 'ENABLED' || e.status === 'SLAVESIDE_DISABLED',
      state: e.status,
      lastStartDate: e.last_executed ? String(e.last_executed) : null,
      nextRunDate: e.schedule_type === 'RECURRING' ? (e.starts ? String(e.starts) : null) : (e.execute_at ? String(e.execute_at) : null),
      comments: e.comments || null,
      engineSpecific: {
        status: e.status,
      }
    }));
  }

  async runSql(sql: string, maxRows = 200): Promise<RunSqlResult> {
    const raw = await this.conn.query<any>(sql);
    const rows = Array.isArray(raw) ? raw.slice(0, maxRows) : [];
    return { rows, rowCount: Array.isArray(raw) ? raw.length : (raw as any).affectedRows || 0 };
  }

  async close(): Promise<void> {
    await this.conn.close();
  }

  // --- privados ----------------------------------------------------------

  /** Owner + nome canônico da tabela; undefined se não existe, erro se ambígua. */
  private async lookupTable(table: string, schema?: string): Promise<{ owner: string; table_name: string } | undefined> {
    const rows = await this.queries.findTables(schema, table);
    return single(rows.filter((r) => r.table_name.toLowerCase() === table.toLowerCase()), "Tabela", table);
  }

  private async lookupView(view: string, schema?: string): Promise<{ owner: string; view_name: string; text: string } | undefined> {
    const rows = await this.queries.findViews(schema, view);
    return single(rows.filter((r) => r.view_name.toLowerCase() === view.toLowerCase()), "View", view);
  }

  private async resolveTable(table: string, schema?: string): Promise<{ owner: string; table_name: string }> {
    const tbl = await this.lookupTable(table, schema);
    if (!tbl) throw new Error(`Tabela ${schema ? schema + "." : ""}${table} não encontrada no MySQL.`);
    return tbl;
  }

  private async resolveView(view: string, schema?: string): Promise<{ owner: string; view_name: string; text: string }> {
    const v = await this.lookupView(view, schema);
    if (!v) throw new Error(`View ${schema ? schema + "." : ""}${view} não encontrada no MySQL.`);
    return v;
  }
}

/** Exige um único schema entre os achados; lista vazia → undefined. */
function single<T extends { owner: string }>(rows: T[], label: string, name: string): T | undefined {
  const owners = [...new Set(rows.map((r) => r.owner))];
  if (owners.length > 1) {
    throw new Error(`${label} ${name} existe em múltiplos schemas: ${owners.join(", ")}. Informe 'schema'.`);
  }
  return rows[0];
}

// --- Colunas / FKs (linhas MySQL → DTO) -----------------------------------

function mapColumns(rows: MysqlColumnRow[]): ColumnInfo[] {
  return rows.map((c): ColumnInfo => ({
    name: c.column_name,
    dataType: c.data_type,
    nullable: c.nullable.toUpperCase() === "YES",
    dataLength: c.data_length ?? undefined,
    dataPrecision: c.data_precision,
    dataScale: c.data_scale,
    dataDefault: c.data_default,
    // MySQL devolve '' para coluna sem comentário.
    comment: c.comments || null,
  }));
}

function groupFks(rows: MysqlFkRow[]): ForeignKey[] {
  const map = new Map<string, ForeignKey>();
  for (const r of rows) {
    let fk = map.get(r.constraint_name);
    if (!fk) {
      fk = {
        constraintName: r.constraint_name,
        columns: [],
        referencedTable: r.r_table,
        referencedColumns: [],
        referencedOwner: r.r_owner,
      };
      map.set(r.constraint_name, fk);
    }
    fk.columns.push(r.column_name);
    fk.referencedColumns.push(r.r_column);
  }
  return Array.from(map.values());
}

/** Entrada: columns = colunas da tabela filha; referencedColumns = colunas desta tabela. */
function groupIncoming(rows: MysqlFkRow[]): ForeignKey[] {
  const map = new Map<string, ForeignKey>();
  for (const r of rows) {
    // Nome de FK só é único por schema: filhas de schemas diferentes não podem se fundir.
    const key = `${r.owner}.${r.table_name}.${r.constraint_name}`;
    let fk = map.get(key);
    if (!fk) {
      fk = {
        constraintName: r.constraint_name,
        columns: [],
        referencedTable: r.table_name,
        referencedColumns: [],
        referencedOwner: r.owner,
      };
      map.set(key, fk);
    }
    fk.columns.push(r.column_name);
    fk.referencedColumns.push(r.r_column);
  }
  return Array.from(map.values());
}
