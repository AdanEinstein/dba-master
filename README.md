<div align="center">

# dba-master — MCP Server de banco de dados para agentes de IA

**Dê ao seu agente de IA o conhecimento real do seu banco: Oracle, PostgreSQL, MySQL/MariaDB e SQL Server.**

[![npm](https://img.shields.io/npm/v/dba-master?color=cb3837&logo=npm)](https://www.npmjs.com/package/dba-master)
[![downloads](https://img.shields.io/npm/dm/dba-master)](https://www.npmjs.com/package/dba-master)
[![CI](https://github.com/AdanEinstein/dba-master/actions/workflows/ci.yml/badge.svg)](https://github.com/AdanEinstein/dba-master/actions/workflows/ci.yml)
[![node](https://img.shields.io/node/v/dba-master)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/dba-master)](LICENSE)

🇧🇷 Português · [🇺🇸 English](README.en.md) · [🌐 Site](https://adaneinstein.github.io/dba-master/)

</div>

`dba-master` é um servidor **MCP (Model Context Protocol)** que dá a agentes como **Claude Code, Claude Desktop, Cursor, GitHub Copilot, Opencode e Antigravity** introspecção profunda de banco de dados — tabelas, views, DDL, relacionamentos, procedures, packages, jobs e monitoramento — em **JSON compacto**, pronto para o LLM consumir. O agente para de chutar nome de coluna e passa a escrever queries, modelagem e diagnósticos ancorados no schema real.

<img width="1535" height="1024" alt="dba-master: servidor MCP conectando um agente de IA a bancos Oracle, PostgreSQL, MySQL e SQL Server" src="https://github.com/user-attachments/assets/9d2f337d-865d-4802-a930-b12ad9aa9e2c" />

## 🚀 Comece em 30 segundos

Sem clonar, sem build. Um comando interativo cria as conexões e registra o servidor nos seus agentes:

```bash
npx -y dba-master@latest install
```

Reabra o agente e peça:

> *"Use o dba-master para investigar por que a query de pedidos está lenta."*

Já usa Claude Code e só quer registrar o servidor?

```bash
claude mcp add dba-master -s user -- npx -y dba-master@latest
```

## ✨ Por que usar

- **Schema de verdade, não alucinação** — colunas, tipos, PK, FKs, índices, `CHECK` e comentários vêm do catálogo do banco.
- **4 engines, uma interface** — as mesmas tools funcionam em Oracle, PostgreSQL, MySQL/MariaDB e SQL Server.
- **Feito para banco legado** — `infer_relationships` reconstrói FKs **implícitas** (não declaradas) por convenção de nome, com nível de confiança e evidência.
- **Econômico em tokens** — respostas colunares (~40% menos tokens) e cache incremental de interfaces TypeScript: o agente lê um `.ts` denso em vez de repetir o describe.
- **Read-only por padrão** — escrita só nas conexões que você liberar explicitamente.
- **A IA não vê suas credenciais** — nenhuma tool retorna usuário, senha ou connection string.
- **Rede privada sem dor** — túnel SSH (bastion), proxy SOCKS5/HTTP ou comando externo (`cloud-sql-proxy`, `aws ssm`).
- **Monitoramento de DBA** — sessões, locks, top queries, vacuum, tablespace, replicação e Data Guard.
- **Zero dependência nativa** — Oracle em modo *thin* (JS puro), sem Instant Client.

## 🗄️ Bancos suportados

| Banco | `engine` | Destaques |
|---|---|---|
| **Oracle** | `oracle` | thin/thick, packages PL/SQL, jobs agendados, DDL via `DBMS_METADATA`, `compile_object`, `ora_monitor` |
| **PostgreSQL** | `postgres` | DDL nativo (`pg_get_viewdef`/`pg_get_functiondef`) + `CREATE TABLE` reconstruído, `pg_monitor` |
| **MySQL / MariaDB** | `mysql` | tabelas, views, events, dicionário via `information_schema`, `mysql_monitor` |
| **SQL Server** | `sqlserver` (alias `mssql`) | tabelas, views, procedures/functions/triggers, DDL via `sys.*`/`OBJECT_DEFINITION`, comentários `MS_Description` |

## 🤖 Agentes compatíveis

O `install` configura automaticamente **Claude Code**, **Claude Desktop**, **GitHub Copilot CLI**, **Cursor**, **Opencode** e **Antigravity**. Qualquer outro cliente MCP funciona via stdio:

```jsonc
{ "command": "npx", "args": ["-y", "dba-master@latest"] }
```

Detalhes por agente em [docs/agentes.md](docs/agentes.md).

### Plugin do Claude Code

No Claude Code (CLI ou app desktop), o `dba-master` também instala como **plugin** — servidor MCP e as 8 skills de uma vez, listado em *Plugins* como "DBA Master":

```
/plugin marketplace add AdanEinstein/dba-master
/plugin install dba-master@dba-master
```

A partir do Claude Code 2.1.275, em um passo: `/plugin install dba-master --marketplace AdanEinstein/dba-master`.

As conexões continuam vindo do `connections.json`: crie-as com `npx -y dba-master@latest configure`. Se você já registrou o servidor com `install`, rode antes `npx -y dba-master@latest uninstall --agents claude` (escopo de projeto) ou `npx -y dba-master@latest uninstall --agents claude -g` (global, inclui o Claude Desktop), para não ficar com ele duplicado.

## 🧰 Tools MCP

| Área | Tools |
|---|---|
| Conexões | `list_connections` |
| Tabelas e views | `list_tables`, `search_tables`, `describe_table`, `list_views`, `describe_view` |
| Relacionamentos | `get_relationships`, `infer_relationships` |
| Código e DDL | `get_ddl`, `list_procedures`, `list_packages`, `list_schedulers_jobs`, `compile_object` (Oracle) |
| SQL | `run_sql` (respeita o `readOnly` da conexão) |
| Interfaces TypeScript | `generate_interfaces` |
| Monitoramento | `pg_monitor`, `ora_monitor`, `mysql_monitor` |
| Sessões (destrutivo, exige `readOnly: false`) | `pg_kill_session`, `ora_kill_session`, `mysql_kill_session` |

Parâmetros, formato de resposta e a lista completa de `check` de monitoramento em [docs/tools.md](docs/tools.md).

## 🧠 Skills prontas para o agente

Além das tools, o `install` entrega workflows (slash commands) que ensinam o agente a usá-las:

| Comando | Para quê |
|---|---|
| `/dba-investigate` | Investiga o schema e propõe queries, modelagem ou diagnóstico |
| `/dba-legacy-map` | Engenharia reversa de banco legado: FKs implícitas, PL/SQL, jobs |
| `/dba-wiring` | Gate de verificação: toda entrega ancorada em output real das tools |
| `/dba-reprocessor` | Planeja reprocessamento/correção de dados em massa |
| `/dba-script-gen` | Gera SQL idempotente e transacional no dialeto da conexão |
| `/dba-pg-monitor` · `/dba-ora-monitor` · `/dba-mysql-monitor` | Diagnóstico guiado de PostgreSQL, Oracle e MySQL |

## 🔒 Segurança

- **Credenciais nunca saem do servidor.** `list_connections` devolve só os *nomes* das conexões e o engine de cada uma.
- **Segredo fora do arquivo.** Qualquer campo do `connections.json` aceita `${NOME_DA_VAR}`, resolvida do ambiente no boot — na TUI o `configure` grava assim por padrão (por flags, com `--env-ref`):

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

- **Read-only por conexão.** Com `readOnly: true` (default), `run_sql` só aceita `SELECT`/`WITH`/`EXPLAIN`, e `compile_object` e os `*_kill_session` ficam bloqueados.

> A indireção por env var é defesa *best-effort* contra leitura casual pelo agente, e a guarda read-only checa o primeiro token do statement (não é um parser SQL). Para fronteira dura, use um usuário de banco só com `GRANT SELECT` e um keychain do SO ou container isolado.

## ⚙️ Comandos da CLI

```bash
npx -y dba-master@latest install      # conexões + registro nos agentes (interativo)
npx -y dba-master@latest configure    # só gerenciar conexões
npx -y dba-master@latest generate     # compila o schema inteiro em interfaces .ts
npx -y dba-master@latest uninstall    # remove dos agentes
npx -y dba-master@latest help         # todas as flags (modo sem prompts para script/CI)
npx -y dba-master@latest --version    # versão instalada
```

As conexões ficam em `./.dba-master/connections.json` (projeto, tem precedência) ou `~/.dba-master/connections.json` (global). Campos, túnel/proxy, modo sem prompts e configuração manual em [docs/instalacao.md](docs/instalacao.md).

## ❓ Perguntas frequentes

**Preciso instalar o Oracle Instant Client?**
Não. O modo *thin* (default) é JS puro. Só use `"thick": true` se precisar de recursos do client nativo.

**O agente consegue alterar ou apagar dados?**
Só se você marcar a conexão com `readOnly: false`. O default é somente leitura.

**A IA tem acesso à senha do banco?**
Não. Nenhuma tool retorna credenciais e, com `${VAR}`, o segredo nem fica no `connections.json`.

**Meu banco só é acessível por bastion/VPN. Funciona?**
Sim: túnel SSH, proxy SOCKS5/HTTP CONNECT ou comando externo, configurados por conexão — ver [Túnel / proxy](docs/instalacao.md#túnel--proxy-bancos-em-rede-privada).

**Posso usar várias conexões ao mesmo tempo?**
Sim. Cada tool aceita `connectionName`; o agente descobre as disponíveis com `list_connections`.

**Como testar sem um agente?**
Com o [MCP Inspector](https://github.com/modelcontextprotocol/inspector): `npx @modelcontextprotocol/inspector npx -y dba-master@latest`.

## 📚 Documentação

- [Site do projeto](https://adaneinstein.github.io/dba-master/) — visão geral e demonstração
- [Instalação e configuração](docs/instalacao.md) — `connections.json`, env vars, túnel, geração de interfaces
- [Agentes de IA](docs/agentes.md) — destinos de instalação por agente
- [Tools MCP](docs/tools.md) — referência completa, monitoramento e cache de tipos
- [Arquitetura](docs/arquitetura.md) — ports & adapters, como adicionar um banco novo
- [Release](docs/release.md) — publicação e CI

## 🤝 Contribuindo

Issues e PRs são bem-vindos em [github.com/AdanEinstein/dba-master](https://github.com/AdanEinstein/dba-master/issues).

```bash
npm install
npm run typecheck && npm test
```

Se o `dba-master` te ajudou, deixe uma ⭐ — ajuda outras pessoas a encontrarem o projeto.

## Licença

[ISC](LICENSE) © AdanEinstein
