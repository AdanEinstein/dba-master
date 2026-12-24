// Registra o server MCP dba-master nos configs dos agentes de IA.
// Porta em Node do agents/install_mcp.sh, para consumo via npx (sem o repo): registra o
// comando `npx -y dba-master` (não um path local). Credenciais e settings NÃO vão na config
// do agente — vivem no connections.json (rode `npx -y dba-master configure`).
// ponytail: JSON nativo (sem python/jq); só configs globais (~), sem arquivos por-projeto.
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync, statSync, chmodSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const KEY = "dba-master";
const COMMAND = "npx";
const ARGS = ["-y", "dba-master@latest"];

// Grava mantendo o modo do original: ~/.claude.json 0600 não pode virar 0644 (nem o backup).
function writeKeepingMode(file: string, text: string, mode?: number): void {
  writeFileSync(file, text, { mode });
  if (mode !== undefined) chmodSync(file, mode);
}

// Lê/mescla/grava JSON preservando o resto do arquivo. mutate recebe o objeto raiz.
function updateJson(file: string, mutate: (data: Record<string, unknown>) => void): void {
  mkdirSync(dirname(file), { recursive: true });
  let data: Record<string, unknown> = {};
  let mode: number | undefined;
  if (existsSync(file)) {
    // Config que é symlink (dotfiles): grava no alvo, senão o rename troca o link por um arquivo comum.
    file = realpathSync(file);
    const raw = readFileSync(file, "utf8");
    try {
      data = JSON.parse(raw);
    } catch {
      // Arquivo do usuário que não é JSON estrito (comentário, vírgula sobrando): não tocar.
      throw new Error(`${file} não é JSON válido — não alterei. Corrija o arquivo ou adicione o servidor 'dba-master' à mão.`);
    }
    mode = statSync(file).mode & 0o777;
    writeKeepingMode(`${file}.bak`, raw, mode);
  }
  mutate(data);
  const tmp = `${file}.${process.pid}.tmp`;
  writeKeepingMode(tmp, JSON.stringify(data, null, 2), mode);
  renameSync(tmp, file);
}

const bag = (data: Record<string, unknown>, key: string) =>
  (data[key] ??= {}) as Record<string, unknown>;

// Config do Claude Desktop (só global, sem escopo de projeto). Linux: build comunitária.
export function claudeDesktopConfigPath(): string {
  const file = "claude_desktop_config.json";
  switch (process.platform) {
    case "darwin":
      return join(homedir(), "Library", "Application Support", "Claude", file);
    case "win32":
      return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Claude", file);
    default:
      return join(homedir(), ".config", "Claude", file);
  }
}

// Desktop só fala stdio e não aceita `type`; no Windows `npx` é um .cmd, precisa de `cmd /c`.
const desktopEntry = () =>
  process.platform === "win32"
    ? { command: "cmd", args: ["/c", COMMAND, ...ARGS] }
    : { command: COMMAND, args: ARGS };

// Path errado que versões antigas gravavam; só é limpo no uninstall.
const LEGACY_DESKTOP = () => join(homedir(), ".claude", "claude_desktop_config.json");

const AGENTS: Record<string, (global: boolean) => void> = {
  claude(global) {
    if (global) {
      // Claude Desktop
      const desktop = claudeDesktopConfigPath();
      updateJson(desktop, (d) => {
        bag(d, "mcpServers")[KEY] = desktopEntry();
      });
      console.log(`✓ Claude Desktop  → ${desktop}`);
      // Claude Code (user scope): ~/.claude.json, mcpServers na raiz
      const cli = join(homedir(), ".claude.json");
      updateJson(cli, (d) => {
        bag(d, "mcpServers")[KEY] = { type: "stdio", command: COMMAND, args: ARGS };
      });
      console.log(`✓ Claude Code     → ${cli}`);
    } else {
      const cli = join(process.cwd(), ".mcp.json");
      updateJson(cli, (d) => {
        bag(d, "mcpServers")[KEY] = { type: "stdio", command: COMMAND, args: ARGS };
      });
      console.log(`✓ Claude Code     → ${cli}`);
    }
  },
  copilot(global) {
    const base = global ? homedir() : process.cwd();
    const f = join(base, ".copilot", "mcp-config.json");
    updateJson(f, (d) => {
      bag(d, "mcpServers")[KEY] = { type: "local", command: COMMAND, args: ARGS, tools: ["*"] };
    });
    console.log(`✓ Copilot CLI     → ${f}`);
  },
  opencode(global) {
    const f = global 
      ? join(homedir(), ".config", "opencode", "opencode.json")
      : join(process.cwd(), ".opencode", "opencode.json");
    updateJson(f, (d) => {
      d["$schema"] ??= "https://opencode.ai/config.json";
      bag(d, "mcp")[KEY] = { type: "local", command: [COMMAND, ...ARGS], enabled: true };
    });
    console.log(`✓ Opencode        → ${f}`);
  },
  antigravity(global) {
    const f = global
      ? join(homedir(), ".gemini", "config", "mcp_config.json")
      : join(process.cwd(), ".agents", "mcp_config.json");
    updateJson(f, (d) => {
      bag(d, "mcpServers")[KEY] = { type: "stdio", command: COMMAND, args: ARGS };
    });
    console.log(`✓ Antigravity     → ${f}`);
  },
  cursor(global) {
    const base = global ? homedir() : process.cwd();
    const f = join(base, ".cursor", "mcp.json");
    updateJson(f, (d) => {
      bag(d, "mcpServers")[KEY] = { command: COMMAND, args: ARGS };
    });
    console.log(`✓ Cursor          → ${f}`);
  },
};

export function installMcp(argv: string[]): void {
  const isGlobal = argv.includes("-g");
  const filtered = argv.filter((a) => a !== "-g");
  const only = filtered[0] === "--agent" ? filtered[1] : filtered[0];
  const targets = only ? [only] : Object.keys(AGENTS);
  const unknown = targets.filter((t) => !AGENTS[t]);
  if (unknown.length) {
    console.error(`Agente desconhecido: ${unknown.join(", ")}. Válidos: ${Object.keys(AGENTS).join(", ")}.`);
    process.exit(1);
  }
  for (const t of targets) AGENTS[t](isGlobal);

  console.log(`\nServer MCP 'dba-master' registrado (${isGlobal ? "global" : "project scoped"}). Reinicie o agente para carregar.`);
}

function removeFromJson(file: string, mutate: (data: Record<string, unknown>) => void): void {
  if (existsSync(file)) {
    try {
      const data = JSON.parse(readFileSync(file, "utf8"));
      mutate(data);
      writeFileSync(file, JSON.stringify(data, null, 2));
    } catch {
      console.log(`Aviso: não consegui processar ${file}.`);
    }
  }
}

const UNINSTALL_AGENTS: Record<string, (global: boolean) => void> = {
  claude(global) {
    if (global) {
      for (const desktop of [claudeDesktopConfigPath(), LEGACY_DESKTOP()]) {
        removeFromJson(desktop, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
        console.log(`✓ Removido do Claude Desktop  → ${desktop}`);
      }
      const cli = join(homedir(), ".claude.json");
      removeFromJson(cli, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
      console.log(`✓ Removido do Claude Code     → ${cli}`);
    } else {
      const cli = join(process.cwd(), ".mcp.json");
      removeFromJson(cli, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
      console.log(`✓ Removido do Claude Code     → ${cli}`);
    }
  },
  copilot(global) {
    const base = global ? homedir() : process.cwd();
    const f = join(base, ".copilot", "mcp-config.json");
    removeFromJson(f, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
    console.log(`✓ Removido do Copilot CLI     → ${f}`);
  },
  opencode(global) {
    const f = global 
      ? join(homedir(), ".config", "opencode", "opencode.json")
      : join(process.cwd(), ".opencode", "opencode.json");
    removeFromJson(f, (d) => { if (d.mcp) delete (d.mcp as any)[KEY]; });
    console.log(`✓ Removido do Opencode        → ${f}`);
  },
  antigravity(global) {
    const f = global
      ? join(homedir(), ".gemini", "config", "mcp_config.json")
      : join(process.cwd(), ".agents", "mcp_config.json");
    removeFromJson(f, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
    console.log(`✓ Removido do Antigravity     → ${f}`);
  },
  cursor(global) {
    const base = global ? homedir() : process.cwd();
    const f = join(base, ".cursor", "mcp.json");
    removeFromJson(f, (d) => { if (d.mcpServers) delete (d.mcpServers as any)[KEY]; });
    console.log(`✓ Removido do Cursor          → ${f}`);
  },
};

export function uninstallMcp(argv: string[]): void {
  const isGlobal = argv.includes("-g");
  const filtered = argv.filter((a) => a !== "-g");
  const only = filtered[0] === "--agent" ? filtered[1] : filtered[0];
  const targets = only ? [only] : Object.keys(UNINSTALL_AGENTS);
  const unknown = targets.filter((t) => !UNINSTALL_AGENTS[t]);
  if (unknown.length) {
    console.error(`Agente desconhecido: ${unknown.join(", ")}. Válidos: ${Object.keys(UNINSTALL_AGENTS).join(", ")}.`);
    process.exit(1);
  }
  for (const t of targets) UNINSTALL_AGENTS[t](isGlobal);
}
