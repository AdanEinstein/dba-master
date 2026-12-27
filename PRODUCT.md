# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: HTML/CSS estático em `docs/` (GitHub Pages servindo `main:/docs`, sem build), porque o projeto é uma CLI/servidor MCP e não tem frontend — a página não deve exigir toolchain.

## Users

Desenvolvedor que já trabalha com um agente de IA (Claude Code, Claude Desktop, Cursor, GitHub Copilot, Opencode, Antigravity) e precisa que ele escreva SQL, modelagem ou diagnóstico contra um banco real — muitas vezes legado, sem FKs declaradas. Hoje o agente chuta nome de tabela e coluna. DBAs são público secundário (monitoramento).

## Product Purpose

`dba-master` é um servidor MCP que dá ao agente introspecção profunda do banco — tabelas, views, DDL, relacionamentos, procedures, packages, jobs e monitoramento — em JSON compacto. Sucesso: o visitante copia `npx -y dba-master@latest install` e roda.

## Positioning

- Mesmas tools em 4 engines: Oracle, PostgreSQL, MySQL/MariaDB, SQL Server.
- Feito para legado: `infer_relationships` reconstrói FKs implícitas por convenção de nome, com nível de confiança e evidência.
- Econômico em tokens: respostas colunares (~40% menos tokens) e cache incremental de interfaces TypeScript.
- Read-only por padrão; nenhuma tool retorna credenciais.

## Operating Context

Terminal e editor do dev; o agente chama as tools via stdio. Conexões em `.dba-master/connections.json` (projeto) ou `~/.dba-master/connections.json` (global). Bancos em rede privada via túnel SSH, proxy SOCKS5/HTTP ou comando externo.

## Capabilities and Constraints

- Tools MCP, skills (`/dba-*`) e comandos da CLI: fonte da verdade é o `README.md` e `docs/tools.md`.
- Node >= 22. Oracle em modo thin (sem Instant Client).
- SQL Server não tem tool de monitor.
- A guarda read-only checa o primeiro token do statement (não é parser SQL); a indireção por env var é best-effort. A página não pode vender isso como fronteira dura.
- Também instala como plugin do Claude Code.

## Brand Commitments

- Nome: `dba-master` (minúsculo, com hífen); plugin listado como "DBA Master".
- Voz: direta, técnica, sem hype de IA (confirmado pelo usuário em 2026-12-27).
- Bilíngue: pt-BR em `/`, inglês em `/en/`.

## Evidence on Hand

- `README.md` / `README.en.md`: copy, tabelas de tools, engines, agentes, FAQ.
- `docs/*.md`: referência completa.
- Sem depoimentos, benchmarks de terceiros, logos de clientes ou números de uso — não inventar. O "~40% menos tokens" vem do README.

## Product Principles

1. Schema real, nunca chute.
2. Seguro por padrão: read-only, credenciais fora do alcance do agente.
3. Uma interface para os quatro bancos.
4. Legado é caso de primeira classe.

## Accessibility & Inclusion

WCAG 2.2 AA; respeitar `prefers-reduced-motion`; página leve e legível em celular.
