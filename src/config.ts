import { dirname, resolve } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";

export const DEFAULT_POOL_MAX = 8;
// Teto por query (ms). Sem ele, SQL ruim gerado pelo agente roda sem fim no banco. 0 = sem teto.
export const DEFAULT_QUERY_TIMEOUT_MS = 60_000;

// Transporte opcional: quando o banco só é acessível via bastion/proxy, o driver
// disca numa porta local que a camada tunnel/ encaminha até o destino real. Os
// segredos (chave/senha SSH, credencial de proxy) seguem a mesma indireção ${VAR}
// do resto do config — nunca ficam em texto claro no connections.json.
export type TunnelConfig =
  | {
      type: "ssh";
      host: string;
      port?: number; // default 22
      user: string;
      privateKey?: string; // path do arquivo OU conteúdo PEM (${VAR})
      passphrase?: string;
      password?: string;
      agent?: boolean; // usa SSH_AUTH_SOCK do ambiente
      hostKey?: string; // pin de fingerprint SHA256 (fallback ao known_hosts)
      knownHosts?: string; // path; default ~/.ssh/known_hosts
    }
  | { type: "socks" | "http"; url: string } // ex: socks5://user:pass@host:1080
  | {
      type: "command";
      command: string;
      args?: string[];
      listenHost?: string; // default 127.0.0.1
      listenPort: number; // onde o comando externo escuta
    };

export interface ConnectionConfig {
  engine: string;
  user: string;
  password?: string;
  connectString: string;
  thick?: boolean;
  clientLibDir?: string;
  poolMax?: number;
  queryTimeoutMs?: number;
  readOnly?: boolean;
  schemaFilter?: string[];
  tunnel?: TunnelConfig;
}

export interface Config {
  connections: Record<string, ConnectionConfig>;
  cacheDir: string;
  loadError?: string; // connections.json ilegível: list_connections repassa ao agente
}

// Resolve referências ${VAR} a partir de process.env. Mantém segredos fora do
// connections.json (que o agente de IA consegue ler): o JSON guarda só o nome da
// env var; o valor real vem do ambiente do processo. Var ausente → erro claro.
// Fallback p/ quando o processo não herdou o ambiente do usuário: cliente MCP aberto
// pelo menu/dock (Claude Desktop, Cursor) não lê o rc do shell (Linux/macOS), e no
// Windows um app já aberto não enxerga o que o setx gravou depois. Então, se a var não
// está em process.env, busca onde o configure a persistiu (upsertEnvVars em
// setup/index.ts): linhas `export VAR=...` dos rc (POSIX) ou HKCU\Environment (Windows).
// Só lê literais — não executa nem expande o rc.

// Extrai `export VAR=valor` com valor literal: 'aspas simples' (com '\'' escapado),
// "aspas duplas" sem expansão, ou palavra nua. Última definição vence, como no shell.
export function parseRcExports(text: string, into = new Map<string, string>()): Map<string, string> {
  const re = /^\s*export (\w+)=(?:'((?:[^']|'\\'')*)'|"([^"$`\\]*)"|([\w@%+=:,.\/-]+))\s*(?:#.*)?$/;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(re);
    if (m) into.set(m[1], m[2] !== undefined ? m[2].replace(/'\\''/g, "'") : (m[3] ?? m[4]));
  }
  return into;
}

// Extrai o valor da saída de `reg query HKCU\Environment /v NOME`
// (linha "    NOME    REG_SZ    valor").
export function parseRegQuery(out: string, varName: string): string | undefined {
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s+(\S+)\s+REG_(?:EXPAND_)?SZ\s{4}(.*)$/);
    if (m && m[1].toLowerCase() === varName.toLowerCase()) return m[2];
  }
  return undefined;
}

const RC_FILES = [".profile", ".bash_profile", ".bashrc", ".zshenv", ".zprofile", ".zshrc"];
let rcVars: Map<string, string> | undefined;
function persistedEnv(varName: string): string | undefined {
  if (process.platform === "win32") {
    try {
      const out = execFileSync("reg", ["query", "HKCU\\Environment", "/v", varName],
        { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
      return parseRegQuery(out, varName);
    } catch { return undefined; } // var não existe no registro
  }
  if (!rcVars) {
    rcVars = new Map();
    for (const f of RC_FILES) {
      try { parseRcExports(readFileSync(resolve(homedir(), f), "utf8"), rcVars); } catch { /* rc ausente */ }
    }
  }
  return rcVars.get(varName);
}

function interpolateEnv(value: string, connName: string, field: string): string {
  return value.replace(/\$\{(\w+)\}/g, (_, varName) => {
    const v = process.env[varName] ?? persistedEnv(varName);
    if (v === undefined) {
      throw new Error(
        `Conexão "${connName}", campo "${field}": env var ${varName} não definida.`,
      );
    }
    return v;
  });
}

// Interpola ${VAR} nos campos string do bloco tunnel (segredos SSH/proxy).
function interpolateTunnel(t: TunnelConfig, connName: string): void {
  if (t.type === "ssh") {
    t.user = interpolateEnv(t.user, connName, "tunnel.user");
    if (t.privateKey) t.privateKey = interpolateEnv(t.privateKey, connName, "tunnel.privateKey");
    if (t.passphrase) t.passphrase = interpolateEnv(t.passphrase, connName, "tunnel.passphrase");
    if (t.password) t.password = interpolateEnv(t.password, connName, "tunnel.password");
    if (t.hostKey) t.hostKey = interpolateEnv(t.hostKey, connName, "tunnel.hostKey");
    if (t.knownHosts) t.knownHosts = interpolateEnv(t.knownHosts, connName, "tunnel.knownHosts");
  } else if (t.type === "command") {
    t.command = interpolateEnv(t.command, connName, "tunnel.command");
    if (t.args) t.args = t.args.map((a, i) => interpolateEnv(a, connName, `tunnel.args[${i}]`));
  } else {
    t.url = interpolateEnv(t.url, connName, "tunnel.url");
  }
}

// Interpola ${VAR} nos campos sensíveis e aplica defaults (muta e devolve c).
// Exportada p/ o configure testar uma conexão recém-salva.
export function resolveConnection(name: string, c: ConnectionConfig): ConnectionConfig {
  if (c.user) c.user = interpolateEnv(c.user, name, "user");
  if (c.password) c.password = interpolateEnv(c.password, name, "password");
  if (c.connectString) c.connectString = interpolateEnv(c.connectString, name, "connectString");
  if (c.clientLibDir) c.clientLibDir = interpolateEnv(c.clientLibDir, name, "clientLibDir");
  if (c.tunnel) interpolateTunnel(c.tunnel, name);
  c.poolMax ??= DEFAULT_POOL_MAX;
  c.queryTimeoutMs ??= DEFAULT_QUERY_TIMEOUT_MS;
  c.readOnly ??= true;
  c.schemaFilter ??= [];
  return c;
}

// Fonte única: connections.json (projeto ./.dba-master ou global ~/.dba-master).
// Segredos ficam em env vars referenciadas via ${VAR} (ver interpolateEnv). Se não
// houver conexão, NÃO lança — o server sobe com zero conexões (senão o processo
// morre no boot e o cliente MCP reporta -32000).
export function loadConfig(): Config {
  rcVars = undefined; // relê o rc a cada load
  let connections: Record<string, ConnectionConfig> = {};

  const projectJsonPath = resolve(process.cwd(), ".dba-master", "connections.json");
  const globalJsonPath = resolve(homedir(), ".dba-master", "connections.json");

  let usedPath = projectJsonPath;
  let loadError: string | undefined;
  // Sem e.message: o parser cita um trecho do arquivo (pode ter senha) e esta string chega ao modelo.
  const invalidJson = (path: string) => `${path} não é JSON válido`;

  if (existsSync(projectJsonPath)) {
    try {
      connections = JSON.parse(readFileSync(projectJsonPath, "utf8"));
    } catch (e) {
      console.warn(`Aviso: falha ao ler ${projectJsonPath}`, e);
      loadError = invalidJson(projectJsonPath);
    }
  } else if (existsSync(globalJsonPath)) {
    usedPath = globalJsonPath;
    try {
      connections = JSON.parse(readFileSync(globalJsonPath, "utf8"));
    } catch (e) {
      console.warn(`Aviso: falha ao ler ${globalJsonPath}`, e);
      loadError = invalidJson(globalJsonPath);
    }
  }

  for (const [name, c] of Object.entries(connections)) resolveConnection(name, c);

  return {
    connections,
    cacheDir: resolve(dirname(usedPath), "types"),
    ...(loadError ? { loadError } : {}),
  };
}
