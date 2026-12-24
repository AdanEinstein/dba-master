# Instalação nos agentes de IA

Instala o **dba-master** num agente de IA, em duas vias independentes (combináveis):

1. **Servidor MCP** — expõe a introspecção de banco de dados como _tools_ MCP (as 21 tools).
2. **8 skills/comandos** — workflows que ensinam o agente a usar as tools:
   `dba-investigate`, `dba-legacy-map`, `dba-mysql-monitor`, `dba-ora-monitor`,
   `dba-pg-monitor`, `dba-reprocessor`, `dba-script-gen` e `dba-wiring`.

Ambas as vias são **subcomandos da própria bin** (via `npx`, sem clonar o repo), cobrindo
5 agentes: `claude` · `copilot` · `opencode` · `antigravity` · `cursor`. Qualquer outro cliente MCP
funciona manualmente (ver fim) — o server é STDIO padrão.

## Instalação Unificada (Interativa)

O novo instalador interativo configura tanto o servidor MCP quanto as skills/comandos para os agentes que você escolher.

```bash
npx -y dba-master@latest install
```

Siga as instruções na tela para:
1. Configurar, usar, editar ou gerenciar (excluir) conexões de banco de dados (salvas em `connections.json`).
2. Escolher o escopo da instalação: **Global** (para todos os projetos) ou **Project scoped** (apenas para o projeto atual).
3. Selecionar os agentes desejados (Claude, Copilot, Opencode, Antigravity, Cursor).

### Destinos do config (Global vs Project scoped)

Dependendo do escopo escolhido, os arquivos de configuração (ex: `mcpServers`) e as skills serão instalados na sua Home (`~`) ou na pasta do seu projeto local. O arquivo `connections.json` será gerado em `~/.dba-master/` (global) ou `./.dba-master/` (projeto).

| Agente          | Arquivo MCP (Global / Local)             | Arquivo de Skill/Command (Global / Local)      |
| --------------- | ---------------------------------------- | ---------------------------------------------- |
| Claude Desktop  | macOS `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows `%APPDATA%\Claude\claude_desktop_config.json`, Linux `~/.config/Claude/claude_desktop_config.json` (só global) | N/A |
| Claude Code     | `~/.claude.json` / `./.mcp.json`      | `~/.claude/commands/...`                       |
| Copilot CLI     | `~/.copilot/mcp-config.json` / `./.copilot/mcp-config.json` | `~/.copilot/skills/dba-investigate/SKILL.md` / `./.copilot/...` |
| Opencode        | `~/.config/opencode/opencode.json` / `./.opencode/opencode.json` | `~/.config/opencode/command/...` / `./.opencode/command/...` |
| Antigravity     | `~/.gemini/config/mcp_config.json` / `./.agents/mcp_config.json` | `~/.gemini/skills/dba-investigate/SKILL.md` / `./.agents/skills/dba-investigate/SKILL.md` |
| Cursor          | `~/.cursor/mcp.json` / `./.cursor/mcp.json` | `~/.cursor/commands/dba-investigate.md` / `./.cursor/commands/dba-investigate.md` |

**Claude Code** — alternativa via CLI (credenciais no `connections.json`, via `npx -y dba-master configure`):
```bash
claude mcp add dba-master -s user -- npx -y dba-master
```

### Qualquer outro cliente MCP (manual)

O `dba-master` lê nativamente suas credenciais a partir de `.dba-master/connections.json`. Transporte STDIO padrão. Cole no config MCP do agente:

```jsonc
{ "command": "npx", "args": ["-y", "dba-master@latest"] }
```

Chave do bloco varia por agente: `mcpServers` (claude/antigravity/copilot-cli/cursor), `servers`+`type:stdio` (copilot/claude vscode), `mcp`+`type:local` (opencode).

> Antigravity sem `~/.gemini`: crie o workflow pela UI (Customizations → Workflows) com o conteúdo de `agents/commands/dba-investigate.md`.

## 3. Pós-instalação

Reabra/recarregue o agente. Confira que as _tools_ MCP do `dba-master` (ex.: `list_tables`,
`describe_table`) e o comando `/dba-investigate` aparecem.

Detalhes das tools: [tools.md](tools.md).
