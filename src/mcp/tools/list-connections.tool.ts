import type { McpServer } from "@modelcontextprotocol/server";
import type { ProviderManager } from "../../infrastructure/provider-manager.js";
import type { Config } from "../../config.js";

import { z } from "zod";
import { jsonResult } from "../shared.js";

export function register(server: McpServer, provider: ProviderManager, cfg: Config): void {
  server.registerTool(
    "list_connections",
    {
      title: "Listar conexões",
      description: "Lista as conexões configuradas e o engine de cada uma; writable = as que aceitam escrita (readOnly:false).",
      inputSchema: z.object({}),
    },
    async () => {
      const connections = provider.getAvailableConnections();
      const writable = connections.filter((n) => cfg.connections[n]?.readOnly === false);
      const engines = Object.fromEntries(connections.map((n) => [n, provider.getProvider(n).engine]));
      const hint = cfg.loadError
        ? `${cfg.loadError}. Corrija o arquivo e reinicie o servidor MCP.`
        : connections.length === 0
          ? "Nenhuma conexão. Peça ao usuário para rodar `npx -y dba-master@latest configure` e reiniciar o servidor MCP."
          : undefined;
      return jsonResult({ connections, writable, engines, ...(hint ? { hint } : {}) });
    },
  );
}
