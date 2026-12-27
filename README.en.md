<div align="center">

# dba-master — Database MCP Server for AI agents

**Give your AI agent real knowledge of your database: Oracle, PostgreSQL, MySQL/MariaDB and SQL Server.**

[![npm](https://img.shields.io/npm/v/dba-master?color=cb3837&logo=npm)](https://www.npmjs.com/package/dba-master)
[![downloads](https://img.shields.io/npm/dm/dba-master)](https://www.npmjs.com/package/dba-master)
[![CI](https://github.com/AdanEinstein/dba-master/actions/workflows/ci.yml/badge.svg)](https://github.com/AdanEinstein/dba-master/actions/workflows/ci.yml)
[![node](https://img.shields.io/node/v/dba-master)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/dba-master)](LICENSE)

[🇧🇷 Português](README.md) · 🇺🇸 English · [🌐 Website](https://adaneinstein.github.io/dba-master/en/)

</div>

`dba-master` is an **MCP (Model Context Protocol) server** that gives agents such as **Claude Code, Claude Desktop, Cursor, GitHub Copilot, Opencode and Antigravity** deep database introspection — tables, views, DDL, relationships, procedures, packages, scheduled jobs and monitoring — as **compact JSON** built for LLM consumption. Your agent stops guessing column names and starts writing queries, data models and diagnostics grounded in the real schema.

<img width="1535" height="1024" alt="dba-master: MCP server connecting an AI agent to Oracle, PostgreSQL, MySQL and SQL Server databases" src="https://github.com/user-attachments/assets/9d2f337d-865d-4802-a930-b12ad9aa9e2c" />

## 🚀 Get started in 30 seconds

No clone, no build. One interactive command creates your connections and registers the server in your agents:

```bash
npx -y dba-master@latest install
```

Reopen your agent and ask:

> *"Use dba-master to investigate why the orders query is slow."*

Already on Claude Code and just want to register the server?

```bash
claude mcp add dba-master -s user -- npx -y dba-master@latest
```

## ✨ Why dba-master

- **Real schema, no hallucination** — columns, types, PKs, FKs, indexes, `CHECK` constraints and comments come straight from the database catalog.
- **4 engines, one interface** — the same tools work on Oracle, PostgreSQL, MySQL/MariaDB and SQL Server.
- **Built for legacy databases** — `infer_relationships` rebuilds **implicit** (undeclared) foreign keys from naming conventions, with confidence level and evidence.
- **Token-efficient** — columnar responses (~40% fewer tokens) and an incremental cache of TypeScript interfaces: the agent reads a dense `.ts` file instead of re-describing tables.
- **Read-only by default** — writes only on connections you explicitly allow.
- **The AI never sees your credentials** — no tool returns user, password or connection string.
- **Private networks covered** — SSH tunnel (bastion), SOCKS5/HTTP proxy or an external command (`cloud-sql-proxy`, `aws ssm`).
- **DBA monitoring** — sessions, locks, top queries, vacuum, tablespaces, replication and Data Guard.
- **No native dependencies** — Oracle runs in *thin* mode (pure JS), no Instant Client required.

## 🗄️ Supported databases

| Database | `engine` | Highlights |
|---|---|---|
| **Oracle** | `oracle` | thin/thick, PL/SQL packages, scheduler jobs, DDL via `DBMS_METADATA`, `compile_object`, `ora_monitor` |
| **PostgreSQL** | `postgres` | native DDL (`pg_get_viewdef`/`pg_get_functiondef`) + rebuilt `CREATE TABLE`, `pg_monitor` |
| **MySQL / MariaDB** | `mysql` | tables, views, events, dictionary via `information_schema`, `mysql_monitor` |
| **SQL Server** | `sqlserver` (alias `mssql`) | tables, views, procedures/functions/triggers, DDL via `sys.*`/`OBJECT_DEFINITION`, `MS_Description` comments |

## 🤖 Compatible agents

`install` automatically configures **Claude Code**, **Claude Desktop**, **GitHub Copilot CLI**, **Cursor**, **Opencode** and **Antigravity**. Any other MCP client works over stdio:

```jsonc
{ "command": "npx", "args": ["-y", "dba-master@latest"] }
```

### Claude Code plugin

On Claude Code (CLI or desktop app), `dba-master` also installs as a **plugin** — the MCP server plus all 8 skills in one go, listed under *Plugins* as "DBA Master":

```
/plugin marketplace add AdanEinstein/dba-master
/plugin install dba-master@dba-master
```

On Claude Code 2.1.275 or later, in one step: `/plugin install dba-master --marketplace AdanEinstein/dba-master`.

Connections still come from `connections.json`: create them with `npx -y dba-master@latest configure`. If you already registered the server with `install`, first run `npx -y dba-master@latest uninstall --agents claude` (project scope) or `npx -y dba-master@latest uninstall --agents claude -g` (global, includes Claude Desktop) so it is not loaded twice.

## 🧰 MCP tools

| Area | Tools |
|---|---|
| Connections | `list_connections` |
| Tables and views | `list_tables`, `search_tables`, `describe_table`, `list_views`, `describe_view` |
| Relationships | `get_relationships`, `infer_relationships` |
| Code and DDL | `get_ddl`, `list_procedures`, `list_packages`, `list_schedulers_jobs`, `compile_object` (Oracle) |
| SQL | `run_sql` (honors the connection's `readOnly` flag) |
| TypeScript interfaces | `generate_interfaces` |
| Monitoring | `pg_monitor`, `ora_monitor`, `mysql_monitor` |
| Sessions (destructive, requires `readOnly: false`) | `pg_kill_session`, `ora_kill_session`, `mysql_kill_session` |

## 🧠 Ready-made agent skills

Besides the tools, `install` ships workflows (slash commands) that teach the agent how to use them:

| Command | Purpose |
|---|---|
| `/dba-investigate` | Investigates the schema and proposes queries, modeling or diagnostics |
| `/dba-legacy-map` | Reverse-engineers a legacy database: implicit FKs, PL/SQL, jobs |
| `/dba-wiring` | Verification gate: every deliverable grounded in real tool output |
| `/dba-reprocessor` | Plans bulk data reprocessing/fixes |
| `/dba-script-gen` | Generates idempotent, transactional SQL in the connection's dialect |
| `/dba-pg-monitor` · `/dba-ora-monitor` · `/dba-mysql-monitor` | Guided diagnostics for PostgreSQL, Oracle and MySQL |

## 🔒 Security

- **Credentials never leave the server.** `list_connections` returns connection *names* and each one's engine only.
- **Secrets out of the file.** Any `connections.json` field accepts `${VAR_NAME}`, resolved from the environment at boot — the `configure` TUI writes it this way by default (with flags, pass `--env-ref`):

  ```json
  {
    "prod": {
      "engine": "oracle",
      "user": "${DBA_PROD_USER}",
      "password": "${DBA_PROD_PASS}",
      "connectString": "${DBA_PROD_CS}"
    }
  }
  ```

- **Read-only per connection.** With `readOnly: true` (default), `run_sql` only accepts `SELECT`/`WITH`/`EXPLAIN`, and `compile_object` and `*_kill_session` are blocked.

> Env-var indirection is a *best-effort* defense against casual reads by the agent, and the read-only guard checks the statement's first token (it is not a SQL parser). For a hard boundary, use a database user with `GRANT SELECT` only, plus an OS keychain or an isolated container.

## ⚙️ CLI commands

```bash
npx -y dba-master@latest install      # connections + agent registration (interactive)
npx -y dba-master@latest configure    # manage connections only
npx -y dba-master@latest generate     # compile the whole schema into .ts interfaces
npx -y dba-master@latest uninstall    # remove from agents
npx -y dba-master@latest help         # all flags (prompt-free mode for scripts/CI)
npx -y dba-master@latest --version    # installed version
```

Connections live in `./.dba-master/connections.json` (project, takes precedence) or `~/.dba-master/connections.json` (global).

## ❓ FAQ

**Do I need Oracle Instant Client?**
No. *Thin* mode (default) is pure JS. Only set `"thick": true` if you need native client features.

**Can the agent change or delete data?**
Only if you set `readOnly: false` on the connection. The default is read-only.

**Does the AI get my database password?**
No. No tool returns credentials and, with `${VAR}`, the secret is not even stored in `connections.json`.

**My database is only reachable through a bastion/VPN. Does it work?**
Yes: SSH tunnel, SOCKS5/HTTP CONNECT proxy or an external command, configured per connection.

**Can I use several connections at once?**
Yes. Every tool accepts `connectionName`; the agent discovers them with `list_connections`.

**How do I test it without an agent?**
With the [MCP Inspector](https://github.com/modelcontextprotocol/inspector): `npx @modelcontextprotocol/inspector npx -y dba-master@latest`.

## 📚 Documentation

Project website: [adaneinstein.github.io/dba-master/en](https://adaneinstein.github.io/dba-master/en/).

The detailed docs are currently in Portuguese:

- [Installation and configuration](docs/instalacao.md) — `connections.json`, env vars, tunnels, interface generation
- [AI agents](docs/agentes.md) — install targets per agent
- [MCP tools](docs/tools.md) — full reference, monitoring checks and type cache
- [Architecture](docs/arquitetura.md) — ports & adapters, how to add a new database
- [Release](docs/release.md) — publishing and CI

## 🤝 Contributing

Issues and PRs are welcome at [github.com/AdanEinstein/dba-master](https://github.com/AdanEinstein/dba-master/issues).

```bash
npm install
npm run typecheck && npm test
```

If `dba-master` helped you, leave a ⭐ — it helps others find the project.

## License

[ISC](LICENSE) © AdanEinstein
