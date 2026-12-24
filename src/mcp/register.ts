import type { McpServer } from "@modelcontextprotocol/server";
import type { ProviderManager } from "../infrastructure/provider-manager.js";
import type { Config } from "../config.js";
import { errorResult } from "./shared.js";

import * as listConnections from "./tools/list-connections.tool.js";
import * as listTables from "./tools/list-tables.tool.js";
import * as searchTables from "./tools/search-tables.tool.js";
import * as describeTable from "./tools/describe-table.tool.js";
import * as listViews from "./tools/list-views.tool.js";
import * as describeView from "./tools/describe-view.tool.js";
import * as getRelationships from "./tools/get-relationships.tool.js";
import * as inferRelationships from "./tools/infer-relationships.tool.js";
import * as getDdl from "./tools/get-ddl.tool.js";
import * as listProcedures from "./tools/list-procedures.tool.js";
import * as listPackages from "./tools/list-packages.tool.js";
import * as listSchedulersJobs from "./tools/list-schedulers-jobs.tool.js";
import * as runSql from "./tools/run-sql.tool.js";
import * as compileObject from "./tools/compile-object.tool.js";
import * as generateInterfaces from "./tools/generate-interfaces.tool.js";
import * as monitor from "./tools/monitor.tool.js";
import * as killSession from "./tools/kill-session.tool.js";
import * as oraMonitor from "./tools/ora-monitor.tool.js";
import * as oraKillSession from "./tools/ora-kill-session.tool.js";
import * as mysqlMonitor from "./tools/mysql-monitor.tool.js";
import * as mysqlKillSession from "./tools/mysql-kill-session.tool.js";

/** Registra todas as tools no servidor, injetando o provider (e config onde preciso). */
// Anotações que o cliente usa p/ separar tools de leitura das que pedem confirmação.
// Regra: tudo é leitura, exceto o que está aqui. Ponto único — as tools não repetem isso.
const NOT_READ_ONLY: Record<string, { destructiveHint: boolean; idempotentHint?: boolean }> = {
  run_sql: { destructiveHint: true }, // pode escrever se a conexão for writable
  compile_object: { destructiveHint: true },
  pg_kill_session: { destructiveHint: true },
  ora_kill_session: { destructiveHint: true },
  mysql_kill_session: { destructiveHint: true },
  generate_interfaces: { destructiveHint: false, idempotentHint: true }, // grava .ts no cache local
};

export function toolAnnotations(name: string) {
  const w = NOT_READ_ONLY[name];
  return w ? { readOnlyHint: false, ...w } : { readOnlyHint: true };
}

export function registerTools(realServer: McpServer, provider: ProviderManager, cfg: Config): void {
  // Mesmo server, com registerTool injetando as anotações e o envelope de erro
  // (o getProvider das tools roda antes do try delas).
  const server: McpServer = Object.create(realServer);
  server.registerTool = ((name: string, config: any, cb: any) =>
    realServer.registerTool(name, { ...config, annotations: toolAnnotations(name) },
      async (...args: unknown[]) => { try { return await cb(...args); } catch (e) { return errorResult(e); } },
    )) as McpServer["registerTool"];
  listConnections.register(server, provider, cfg);
  listTables.register(server, provider);
  searchTables.register(server, provider);
  describeTable.register(server, provider, cfg);
  listViews.register(server, provider);
  describeView.register(server, provider, cfg);
  getRelationships.register(server, provider);
  inferRelationships.register(server, provider);
  getDdl.register(server, provider);
  listProcedures.register(server, provider);
  listPackages.register(server, provider);
  listSchedulersJobs.register(server, provider);
  runSql.register(server, provider, cfg);
  compileObject.register(server, provider, cfg);
  generateInterfaces.register(server, provider, cfg);
  monitor.register(server, provider);
  killSession.register(server, provider, cfg);
  oraMonitor.register(server, provider);
  oraKillSession.register(server, provider, cfg);
  mysqlMonitor.register(server, provider);
  mysqlKillSession.register(server, provider, cfg);
}
