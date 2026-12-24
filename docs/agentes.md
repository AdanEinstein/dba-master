# Instalação nos agentes de IA

Duas vias combináveis, ambas subcomandos da própria bin (via `npx`, sem o repo), para
`claude` · `copilot` · `opencode` · `antigravity` · `cursor`. Detalhes completos em
[agentes-install.md](agentes-install.md).

## Instalador Unificado (Interativo)

Registra o server e a skill (`npx -y dba-master@latest install`) na configuração dos agentes escolhidos em um único fluxo iterativo. As credenciais são coletadas nos prompts interativos e gravadas no `connections.json` (projeto ou global) — a config MCP registrada nos agentes **não** tem bloco `env`.

```bash
npx -y dba-master@latest install
```

Destinos por agente: Claude Desktop (só global; macOS `~/Library/Application Support/Claude/claude_desktop_config.json`,
Windows `%APPDATA%\Claude\claude_desktop_config.json`, Linux `~/.config/Claude/claude_desktop_config.json`) + Claude Code
(`~/.claude.json`), Copilot CLI (`~/.copilot/mcp-config.json`), Opencode
(`~/.config/opencode/opencode.json`), Antigravity (`~/.gemini/config/mcp_config.json`), Cursor
(`~/.cursor/mcp.json`).
Se um desses arquivos já existir e não for JSON válido, o `install` não o altera e avisa.
As skills `dba-investigate`, `dba-wiring`, `dba-legacy-map`, `dba-reprocessor`, `dba-script-gen`, `dba-pg-monitor`, `dba-ora-monitor` e `dba-mysql-monitor` também serão posicionadas nos diretórios de configuração apropriados para o agente escolhido:

- `dba-investigate` — investiga o schema (do estreito ao amplo) e propõe queries/modelagem/diagnóstico.
- `dba-legacy-map` — engenharia reversa de banco legado: reconstrói FKs implícitas (`infer_relationships`), cataloga PL/SQL e jobs, entrega um mapa do schema.
- `dba-wiring` — gate de verificação: garante que toda entrega esteja ancorada em output real das tools (nada chutado).
- `dba-reprocessor` — Planeja reprocessamento/correção de dados em massa fundamentado na estrutura real do banco, via tools MCP do dba-master.
- `dba-script-gen` — Gera SQL de reprocessamento (idempotente, transacional) no dialeto da conexão atual a partir da estrutura confirmada pelas tools do dba-master.
- `dba-pg-monitor` — Monitora e diagnostica Postgres (sessões, locks, vacuum, bloat, wraparound, replicação) via `pg_monitor`; encerra sessões com `pg_kill_session` quando autorizado.
- `dba-ora-monitor` — Monitora e diagnostica Oracle (sessões, locks, top SQL, tablespace, cache, Data Guard) via `ora_monitor`; encerra sessões com `ora_kill_session` quando autorizado.
- `dba-mysql-monitor` — Monitora e diagnostica MySQL (sessões, locks, threads) via `mysql_monitor`; encerra sessões via `mysql_kill_session` quando autorizado.

No Claude Code, alternativamente via CLI (Apenas servidor MCP — credenciais no `connections.json`, via `npx -y dba-master@latest configure`):

```bash
claude mcp add dba-master -s user -- npx -y dba-master@latest
```

## Plugin do Claude Code

Alternativa ao instalador, só para o Claude Code (CLI ou app desktop). O repositório é um
marketplace (`.claude-plugin/marketplace.json`) com um plugin (`.claude-plugin/plugin.json`)
que declara o server MCP (`npx -y dba-master@latest`) e expõe as skills de `agents/commands/`:

```
/plugin marketplace add AdanEinstein/dba-master
/plugin install dba-master@dba-master
```

As conexões continuam no `connections.json` (`npx -y dba-master@latest configure`). Não combine
com `install --agents claude`: o server ficaria registrado duas vezes — remova um deles
(`npx -y dba-master@latest uninstall --agents claude` para o escopo de projeto;
`npx -y dba-master@latest uninstall --agents claude -g` para o global, que também limpa o Claude Desktop). Sem `version` no manifesto de propósito:
o Claude Code usa o commit como versão, então o plugin acompanha a `main` sem bump manual.

## Outros clientes MCP (manual)

Transporte STDIO padrão, a partir do repo buildado:

```jsonc
{ "command": "node", "args": ["<proj>/dist/src/index.js"] }
```

Ou sem o repo, via npm (credenciais no `connections.json`, criado com `npx -y dba-master@latest configure` — sem bloco `env`):

```jsonc
{ "command": "npx", "args": ["-y", "dba-master@latest"] }
```

A chave do bloco varia por cliente (`mcpServers`, `servers`+`type:stdio`, `mcp`+`type:local`).
