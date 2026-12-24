# Instalação e configuração

Duas formas: **via npm** (sem clonar) ou **a partir do repo** (dev). Em ambos os casos a
configuração vem **exclusivamente** do `connections.json`. Segredos podem (e devem) ficar
fora do arquivo, via referências `${VAR}` — ver [Segredos via env var](#segredos-via-env-var-recomendado).

> **A IA não acessa as credenciais.** Nenhuma tool MCP retorna `user`/`password`/`connectString`
> — `list_connections` devolve só nomes e engine. Com `${VAR}`, o segredo nem fica em texto plano no
> `connections.json` (o único arquivo que o agente leria).

## Via npm (`npx`)

Requer Node 22 ou superior. Não precisa clonar nem buildar. As credenciais ficam no `connections.json`, gravado pelos
prompts interativos de `configure` (ou `install`). O registro do server MCP no cliente não
tem bloco `env`:

```bash
npx -y dba-master@latest configure          # cria/edita o connections.json (prompts interativos)
claude mcp add dba-master -- npx -y dba-master@latest
```

**Modo rápido (uma linha, sem prompts)** — passe flags e os prompts são pulados (útil em script/CI):

```bash
npx -y dba-master@latest install   --agents claude,cursor -g        # -g = global; sem -g = projeto
npx -y dba-master@latest configure --name prod --engine postgres \
    --connect-string 'postgresql://u:p@h:5432/db' --env-ref -g
npx -y dba-master@latest configure --name ora --engine oracle --user scott --password tiger \
    --connect-string 'h:1521/ORCL' --thick --client-lib-dir /opt/instantclient --writable
npx -y dba-master@latest uninstall --agents all -g --purge          # --purge apaga .dba-master + env vars
```

`configure` com flags cria/atualiza uma conexão (preserva `poolMax`, `schemaFilter` e `tunnel` já existentes;
túnel só pela TUI). Sem `--writable`, a conexão é read-only. `--env-ref` grava as credenciais como
`${DBA_<CONN>_*}` no rc do shell em vez de texto plano no `connections.json`. Senha passada em flag fica no
histórico do shell — prefira a TUI para segredos sensíveis. Lista completa: `npx -y dba-master@latest help`.

## Setup a partir do repo (dev)

```bash
npm install
mkdir -p .dba-master
cp connections.example.json ./.dba-master/connections.json   # edite com suas credenciais
npm run build                                                 # compila para dist/
```

Modo **thin** (default para Oracle) é JS puro e não exige Instant Client. Só defina
`"thick": true` na conexão se precisar de recursos específicos do client nativo.

**Bancos suportados:** Oracle, PostgreSQL, MySQL/MariaDB e SQL Server, escolhidos pelo campo `engine` (`oracle` | `postgres` | `mysql` | `sqlserver`).

## Campos do `connections.json`

O arquivo fica em `./.dba-master/connections.json` (projeto, tem precedência) ou
`~/.dba-master/connections.json` (global). É um mapa plano `nomeDaConexao → objeto de
conexão` (ver `connections.example.json` na raiz):

```json
{
  "my_conn": {
    "engine": "oracle",
    "user": "${DBA_MY_CONN_USER}",
    "password": "${DBA_MY_CONN_PASS}",
    "connectString": "${DBA_MY_CONN_CS}",
    "thick": false,
    "poolMax": 8,
    "readOnly": true,
    "schemaFilter": ["APP"]
  },
  "my_pg": {
    "engine": "postgres",
    "connectString": "${DBA_MY_PG_CS}",
    "readOnly": true,
    "schemaFilter": ["public"]
  }
}
```

| Campo | Obrigatório | Descrição |
|---|---|---|
| `user` / `password` | sim* | Credenciais. *Só Oracle; no Postgres, MySQL/MariaDB e SQL Server vão embutidos na `connectString` (URL) |
| `connectString` | sim | Oracle: `host:1521/service_name`. Postgres: `postgresql://user:senha@host:5432/db`. MySQL/MariaDB: `mysql://user:senha@host:3306/db`. SQL Server: `sqlserver://user:senha@host:1433/db?trustServerCertificate=true` |
| `engine` | sim | Engine de banco: `oracle`, `postgres`, `mysql` ou `sqlserver` (alias `mssql`) |
| `thick` | não | **Só Oracle.** `false` (default) usa modo thin; `true` exige Instant Client |
| `clientLibDir` | não | **Só Oracle.** Libs do client (só thick, caminho não-padrão) |
| `poolMax` | não | Tamanho máximo do pool (default `8`) |
| `queryTimeoutMs` | não | Teto por query em ms (default `60000`; `0` = sem teto). Oracle: `callTimeout`; Postgres: `statement_timeout`; MySQL: `max_execution_time`/`max_statement_time` + timeout do driver; SQL Server: `requestTimeout`. Scripts de deploy do `compile_object` não têm teto |
| `readOnly` | não | `true` (default) bloqueia escrita no `run_sql`, `compile_object` e os `*_kill_session` **desta conexão**; só `false` (booleano) libera. Leitura sempre liberada |
| `schemaFilter` | não | Array de schemas; vazio (`[]`, default) = todos os schemas de usuário. Oracle: nomes em MAIÚSCULO (exclui os mantidos pela Oracle); Postgres: nomes como `public` (exclui `pg_*` e `information_schema`) |
| `tunnel` | não | Túnel/proxy quando o banco só é acessível via bastion. Ver [Túnel / proxy](#túnel--proxy-bancos-em-rede-privada) |

### Segredos via env var (recomendado)

Qualquer campo string (`user`, `password`, `connectString`, `clientLibDir`) aceita a
referência `${NOME_DA_VAR}`, resolvida a partir do ambiente do processo no boot do
server (funciona em qualquer SO — é `process.env`, não shell). Assim o segredo **não
fica em texto plano no `connections.json`** — que agentes de IA conseguem ler. O
`configure` grava essas referências por padrão na TUI; no modo por flags, só com `--env-ref`. Ele pode ainda **persistir as env vars
no seu ambiente** (com sua permissão) ou só imprimir os comandos para você colar:
`export VAR='...'` no `~/.zshrc`/`~/.bashrc` (Linux/macOS) ou `setx VAR "..."` no
registro do usuário (Windows).

```json
{ "my_conn": { "engine": "oracle", "user": "${DBA_MY_CONN_USER}",
    "password": "${DBA_MY_CONN_PASS}", "connectString": "${DBA_MY_CONN_CS}" } }
```

**Ciclo de vida** (quando você deixa o `configure` persistir): criar grava as vars;
**editar** atualiza; **excluir** a conexão remove as vars dela; `uninstall --purge` remove as
de todas as conexões. No POSIX, cada linha no rc leva a tag `# dba-master:<conexão>`.

Cliente MCP aberto pelo menu/dock (Claude Desktop, Cursor) nem sempre herda essas
vars: no Linux/macOS ele não lê o rc do shell; no Windows, um app já aberto não vê o
que o `setx` gravou depois. Por isso, se a var não estiver no ambiente, o server busca
o valor onde ele foi persistido: linhas `export VAR=...` (valor literal) em
`~/.profile`, `~/.bash_profile`, `~/.bashrc`, `~/.zshenv`, `~/.zprofile` ou `~/.zshrc`
(Linux/macOS), ou `HKCU\Environment` no registro (Windows).

Se uma var referenciada não existir nem no ambiente nem nesses locais, o server falha no boot nomeando a
var (não conecta com credencial vazia). É defesa best-effort: mantém o segredo fora
do arquivo lido casualmente, mas não impede um processo com o mesmo usuário/shell de
ler o env; para fronteira dura use usuário/container separado ou um keychain do SO.

O cache das interfaces `.ts` não é configurável: é sempre `<pasta do connections.json>/types`
(ex.: `.dba-master/types`). O `configure` pergunta, por conexão, se ela
aceita escrita (`readOnly: false`; default não) — e a opção "Definir quais conexões aceitam escrita" troca isso em uma tela só. Para ajustar `schemaFilter`/`poolMax`, edite o JSON
manualmente.

## Túnel / proxy (bancos em rede privada)

Bancos acessíveis só via **bastion** aceitam um bloco `tunnel` por conexão. O
`connectString` continua apontando para o **host:porta real** do banco — a camada
de túnel abre o transporte, aloca uma porta local efêmera e reescreve a conexão
por baixo (o driver disca no túnel, transparente). É **lazy**: o túnel só sobe
quando a conexão é de fato usada, e conexões sem `tunnel` discam direto. Os
segredos do túnel (chave/senha SSH, URL de proxy com credencial) usam a mesma
indireção `${VAR}` — nada de segredo em texto plano no `connections.json`.

Configurável pelos prompts de `npx -y dba-master@latest configure` (create/edit) ou à mão. Três tipos:

**SSH (bastion)** — via lib `ssh2` (puro JS, cross-platform). Host key validado por
`~/.ssh/known_hosts` por padrão (ou pin `hostKey` com fingerprint SHA256). Auth:
chave por caminho **ou** conteúdo PEM (`privateKey`), `passphrase`, `password`, ou
`agent: true` (usa `SSH_AUTH_SOCK`).

```json
"via_bastion": {
  "engine": "postgres",
  "connectString": "${DBA_PROD_CS}",
  "tunnel": {
    "type": "ssh", "host": "bastion.example.com", "port": 22,
    "user": "${SSH_USER}", "privateKey": "${SSH_KEY_PATH}"
  }
}
```

**Proxy SOCKS5 / HTTP CONNECT** — `type: "socks"` ou `"http"`, com `url` (aceita credenciais embutidas):

```json
"tunnel": { "type": "socks", "url": "${PROXY_URL}" }   // socks5://user:senha@host:1080
```

**Comando externo** — delega o forward a um binário que escuta numa porta local (`cloud-sql-proxy`, `aws ssm`, `sshuttle`...). O dba-master só faz spawn, espera a porta abrir e mata no fim:

```json
"tunnel": {
  "type": "command", "command": "cloud-sql-proxy",
  "args": ["--port", "5432", "my-project:region:instance"],
  "listenHost": "127.0.0.1", "listenPort": 5432
}
```

> Oracle via túnel suporta EZConnect (`host:port/service`); TNS descriptor completo está fora de escopo.

## Registrar num cliente MCP

Ver [agentes.md](agentes.md) para instalação automatizada nos agentes suportados, ou:

```bash
# Claude Code (CLI)
claude mcp add dba-master -- node /caminho/para/dba-master/dist/src/index.js

# modo dev sem build
claude mcp add dba-master -- npx tsx /caminho/para/dba-master/src/index.ts
```

Claude Desktop, em `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`; Windows: `%APPDATA%\Claude\`; Linux: `~/.config/Claude/`). Reinicie o Desktop depois. Instalação automática: `npx -y dba-master@latest install --agents claude -g`.

```json
{
  "mcpServers": {
    "dba-master": {
      "command": "node",
      "args": ["/caminho/para/dba-master/dist/src/index.js"]
    }
  }
}
```

## Gerar interfaces do schema

Compila em lote as `interface` TypeScript de todas as tabelas (e views) para
`.dba-master/types/<NOME_DA_CONEXAO>/<OWNER>`. Mesmo estilo do `install` — roda via `npx`, sem clonar:

```bash
npx -y dba-master@latest generate                 # prompt interativo: escolha os schemas (todos marcados por padrão)
npx -y dba-master@latest generate --schema HR         # só o schema HR, sem prompt
npx -y dba-master@latest generate --schema HR,SALES   # múltiplos schemas, sem prompt
npx -y dba-master@latest generate --no-views      # pula views
npx -y dba-master@latest generate --connection prod   # escolhe a conexão nomeada
```

Usa as credenciais do `connections.json` (gravado pelo `install`/`configure`). É
**incremental**: objetos em que o hash do conteúdo gerado for inalterado não são reescritos no sistema de arquivos. Também disponível
via tool MCP `generate_interfaces` para o agente chamar sob demanda.

## Verificação

```bash
npm run typecheck   # tsc --noEmit
npm test            # self-check do mapeamento de tipos e guarda read-only (sem banco)
```

Com um banco Oracle ou PostgreSQL acessível, valide as tools via
[MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```bash
npx @modelcontextprotocol/inspector node dist/src/index.js
```
