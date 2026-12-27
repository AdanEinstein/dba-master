# Planos de implementação — dba-master

Gerados pela skill `improve` (nível `deep`) em 2026-12-24, sobre o commit `48ee6cb`.
Cada plano é autocontido: o executor não precisa de nenhum outro contexto. Leia o plano
inteiro antes de começar, respeite as condições de PARADA e atualize a sua linha ao terminar.

Baseline no momento da auditoria: `npm run typecheck` limpo; `npm test` com 52 testes, todos
passando em máquina ociosa. `src/index.test.ts` ("servidor encerra quando o stdin fecha")
tem timeout de 20 s e estoura quando a máquina está carregada — o shutdown em si funciona.

## Ordem de execução e status

| Plano | Título | Prioridade | Esforço | Depende de | Status |
|---|---|---|---|---|---|
| [001](001-guarda-read-only-primeiro-token.md) | Guarda read-only lê o mesmo primeiro token que o banco | P1 | S | — | DONE |
| [002](002-run-sql-escrita-honesta.md) | `run_sql` de escrita persiste no Oracle e informa linhas afetadas | P1 | M | — | DONE |
| [003](003-servidor-nao-cai-por-tunel-ou-conexao-ociosa.md) | Servidor não morre por túnel ou conexão ociosa | P1 | M | — | DONE |
| [004](004-mysql-respostas-corretas.md) | MySQL devolve relacionamentos, describe, DDL e locks corretos | P1 | M | — | DONE |
| [005](005-cache-de-tipos-coerente.md) | Cache de tipos volta a dar HIT e não perde o que o `generate` escreveu | P1 | M | — | DONE |
| [007](007-instalador-e-cli-seguros.md) | Instalador não destrói configuração e a CLI falha de forma honesta | P1 | M | — | DONE |
| [006](006-interface-ts-completa-e-segura.md) | `.ts` do cache lista todos os índices e resiste a nomes hostis | P2 | S | 005 | DONE |
| [008](008-respostas-que-guiam-o-agente.md) | Respostas e erros dizem ao agente o que fazer | P2 | M | — | DONE |
| [009](009-fks-ddl-e-inferencia-corretos.md) | FKs de entrada, DDL e inferência corretos (PG/Oracle/SQL Server) | P2 | M | — | DONE |
| [010](010-dependencias-node-e-release.md) | Dependências iguais às do usuário, Node mínimo real, release enxuto | P2 | S–M | — | DONE |
| [011](011-docs-e-skills-em-dia.md) | Documentação e skills batem com o código | P3 | S | parcial: 006, 008, 010 | DONE |
| [012](012-site-imagem-social-e-fundo-escuro.md) | Site tem imagem de compartilhamento e não pisca branco ao carregar | P2 | S | — | DONE |

Valores de status: TODO | IN PROGRESS | DONE | BLOCKED (com motivo em uma linha) | REJECTED (com justificativa em uma linha)

## Execução (2026-12-24)

Os 11 planos foram executados por agentes em worktrees isolados, revisados (critérios
reexecutados, escopo conferido, diff e testes lidos) e integrados. Resultado do conjunto:
`npm run typecheck` sem erros, `npm test` com 112 testes passando (eram 52), `npm run build`
ok, `npm audit --omit=dev` sem vulnerabilidades.

O que a execução mudou em relação ao texto dos planos (os arquivos de plano ficam como
registro do que foi pedido; o código é a fonte de verdade):

| Plano | Desvio ou correção feita na revisão |
|---|---|
| 001 | Comentário aninhado também detecta `/*/` (abertura sobreposta ao fechamento). `\r` isolado dentro de comentário `--` inicial vira escrita: Postgres e SQL Server encerram o comentário no `\r`, MySQL e Oracle não. |
| 002 | `@types/pg` não declara `queryMode` (o driver aceita): usada variável tipada `pg.QueryConfig & { queryMode: "extended" }`, sem cast. |
| 003 | `connect()` do túnel SSH não mantém promise rejeitada memoizada e ignora evento tardio de cliente antigo; `waitForPort` do túnel por comando para de sondar quando a corrida termina. |
| 004 | `groupIncoming` do MySQL agrupa por owner + tabela + constraint. Mensagem de `objectType` não suportado: `suporta TABLE e VIEW`. |
| 005 | A escrita é pulada só quando o arquivo inteiro é idêntico (o plano comparava hash + token). `generate` passa `[]` quando o inventário roda sem achar FK implícita (apaga as obsoletas) e `undefined` quando o inventário falha (herda). Escopo ampliado a `generator/schema-compiler.ts`. |
| 006 | Identificador e segmento de caminho preservam letras Unicode (`AÇÃO` segue `Ação`). Header `// format: 2`: arquivo sem ele é MISS, então todo cache antigo é regravado uma vez e ganha as linhas `INDEX:`. Coluna nula de índice funcional vira `(expressão)`. |
| 007 | `updateJson` preserva o modo do arquivo e grava no alvo quando a config é symlink. `readConnections` é estrito só para quem grava; `install`/`uninstall` leem de forma tolerante. |
| 008 | `loadError` contém só o caminho e "não é JSON válido": a mensagem do parser cita um trecho do arquivo, que pode ter senha. Escopo ampliado a `src/config.test.ts`. |
| 010 | `npm update` traz `@clack/prompts` 1.9, cujos tipos quebravam `setup/index.ts`: helper `must` passou a `Exclude<T, symbol>`. Versões resolvidas: SDK MCP 2.6.0, `mysql2` 3.27.0, `mssql` 12.8.9. |
| 011 | Também documenta `engines`/`hint`, `rowCount` de escrita, erro de schema ambíguo, `// format:` e `INDEX:`, Node 22. |

Validação contra banco real (containers descartáveis, Postgres 17 e MariaDB), 27 verificações,
todas passando: multi-statement recusado antes de executar, `rowCount` de escrita, guarda
read-only, FKs de entrada homônimas, sobrecargas de função, MISS → HIT do cache após
`generate`, FK de entrada e inferência no MariaDB, comentário de coluna, `get_ddl` de view,
`blocking_locks` pela view legada.

**Não validado em banco real** (sem imagem local): commit do DML no Oracle, conexão SQL
Server com `mssql` 12, e a query nova de `blocking_locks` no MySQL 8 (se ela falhar, a tool
cai na query legada — o mesmo comportamento de antes).

Pendências conhecidas, fora dos planos:
- `docs/tools.md`, `docs/arquitetura.md` e `docs/instalacao.md` ainda dizem que o cache decide a
  reescrita comparando o hash; o código compara o arquivo inteiro.
- `.claude/skills/create-mcp-tool/SKILL.md` ainda diz "hoje só Oracle".
- `uninstall --purge` com `connections.json` inválido apaga o `.dba-master` sem remover as env
  vars do rc (a lista de conexões fica vazia); já era assim antes.
- Nome de objeto com espaço ou caractere especial muda de caminho no cache (`%XX`); o arquivo
  antigo fica órfão.

## Notas de dependência

- **006 depende de 005**: os dois alteram `generateInterface` (`src/domain/types.ts`) e
  `writeTableCache` (`src/infrastructure/schema-cache.ts`). O 005 muda a estrutura; o 006 muda o conteúdo.
- **002 e 009 tocam os mesmos arquivos de provider** (`pg-provider.ts`, `oracle-provider.ts`,
  `sqlserver-provider.ts`) em funções diferentes. Execute em sequência, não em paralelo.
- **001 e 008**: o 008 muda o default de `mode` das tools de kill; se o 001 já criou
  `src/mcp/tools/write-gate.test.ts`, o 008 confere esse teste.
- **010 por último entre os planos de código**: mexe em `package-lock.json`.
- **011 por último**: documenta o estado final; itens marcados "(depende de NNN)" só valem
  se o plano citado estiver DONE.
- Planos 001, 003, 004, 005 e 007 são independentes entre si e podem ir em paralelo
  (um executor por plano, um conjunto de arquivos por executor).

## Decisões documentadas encontradas (não são achados)

Lidas em README.md, docs/, specs e histórico git. Tratadas como by-design durante a auditoria:

| Decisão | Onde está |
|---|---|
| Guarda read-only checa só o primeiro token; não é parser SQL; fronteira dura = usuário de banco com `GRANT SELECT` | README.md:129, docs/tools.md:68-70 |
| `readOnly` por conexão, default `true`; só o booleano `false` libera | docs/arquitetura.md:73-81, docs/instalacao.md:87 |
| Indireção `${VAR}` é defesa best-effort | README.md:129, docs/instalacao.md:118-121 |
| Servidor falha no boot se uma `${VAR}` referenciada não existe | docs/instalacao.md:118 |
| Servidor lê `export VAR=` dos rc do shell / registro do Windows quando não herdou o ambiente | docs/instalacao.md:111-116, commit 1d9eec7 |
| `connections.json` do projeto tem precedência sobre o global | README.md:141, docs/instalacao.md:53 |
| Respostas colunares, limite 200, sem cursor | docs/tools.md:6-19 |
| `describe_table`/`describe_view` devolvem só o ponteiro `cacheFile` | docs/tools.md:30, 146 |
| Cache fixo em `.dba-master/types`, não configurável | docs/instalacao.md:123 |
| `schemaFilter`/`poolMax` só por edição manual; túnel só pela TUI | docs/instalacao.md:33, 125 |
| Senha em flag vai para o histórico do shell | docs/instalacao.md:35-36 |
| Túnel é lazy; TNS descriptor Oracle via túnel fora de escopo | docs/instalacao.md:133, 172 |
| `compile_object`: sem teto de tempo, autoCommit, nunca aborta no meio | docs/tools.md:41, docs/instalacao.md:86 |
| `ora_monitor`: sem detecção de versão, só `v$` (não `gv$`), colunas em UPPERCASE | docs/tools.md:99-101 |
| Capability flag `{supported:false}` para recursos que o engine não tem | docs/tools.md:56-62 |
| Construído do zero; sem `kanel` | docs/arquitetura.md:83-97 |
| Versão publicada derivada da tag git | docs/release.md:38 |
| Plugin sem campo `version` (acompanha a `main`) | docs/agentes.md:49 |
| Lista fixa de schemas Oracle (compatibilidade 11g) | commit dcaa3c3 |
| `run_sql` corta linhas no cliente em Postgres/MySQL/SQL Server; `list_tables` filtra `pattern` em memória; `generate` descreve tabela a tabela | comentários `// ponytail:` no código |

## Premissas a revisitar

Decisões documentadas das quais a auditoria discorda, com o custo de mudar. **Nenhuma tem
plano**: são decisões do mantenedor.

| # | Premissa | Por que revisitar | Custo de mudar |
|---|---|---|---|
| A | Guarda só por primeiro token, sem camada no engine | Classes que passam na lista e ainda escrevem: CTE com DML (PG, MySQL 8, SQL Server), `EXPLAIN ANALYZE` de DML (PG), `SELECT ... INTO`, multi-statement (PG pelo protocolo simples; SQL Server sem `;`), função com efeito colateral. Ex.: `pg_kill_session` exige `readOnly:false`, mas as mesmas funções de sinalização rodam num `SELECT` do `run_sql`. | M, risco médio. Transação/sessão read-only quando `readOnly !== false`: `BEGIN READ ONLY` no PG, `SET SESSION TRANSACTION READ ONLY` no MySQL, `SET TRANSACTION READ ONLY` no Oracle. SQL Server não tem equivalente barato. Leituras que chamam função volátil passariam a falhar. O plano 002 já fecha o multi-statement do PG. |
| B | Boot falha inteiro por uma conexão ruim | Uma `${VAR}` ausente ou `"engine": "Postgres"` (P maiúsculo) derruba **todas** as conexões; o cliente só mostra "falha ao conectar" (-32000), que o próprio comentário em `src/config.ts:150-152` quer evitar. Copiar `connections.example.json` (4 conexões com vars não definidas) dispara isso. | M. Guardar o erro por conexão, lançar em `getProvider(nome)` e listar em `list_connections`. Muda contrato documentado e um teste que fixa o `throw` de `loadConfig`. Nunca conectar com credencial vazia. |
| C | `./.dba-master/connections.json` do diretório atual é carregado sem confiança | Com o servidor registrado global ou como plugin, abrir um repositório clonado que traga esse arquivo entrega ao autor dele a config de conexão: `tunnel.type: "command"` executa um programa na primeira tool call (`command-tunnel.ts:19`), `clientLibDir` escolhe a lib nativa carregada, e qualquer `${VAR}` do ambiente/rc pode ser enviada como usuário/senha/URL para um host dele. | M, risco médio. Lista de projetos aprovados em `~/.dba-master` (caminho + hash), gravada pelo `configure`; para arquivo não aprovado, recusar `tunnel.type: command`, `clientLibDir` e vars fora do prefixo `DBA_`. Setups de projeto existentes precisariam de uma aprovação única. |
| D | `run_sql` busca tudo e corta no cliente (PG/MySQL/SQL Server) | `SELECT *` numa tabela grande trafega a tabela inteira para o heap do Node para mostrar 200 linhas; risco real de falta de memória, que derruba todas as conexões. O agente é quem escreve o SQL e costuma esquecer o `LIMIT`. Oracle já limita no servidor. | M, risco médio. Cursor no PG (`pg-cursor`), stream com parada em `maxRows + 1` no MySQL e SQL Server. De quebra o `truncated` fica exato. |
| E | `npx -y dba-master@latest` em todo boot | Cada publish roda na máquina de todo usuário no próximo início do agente, num processo com credenciais de banco; e o boot depende do registro npm. | Baixo para endurecer o publish sem mudar a premissa (ver notas do plano 010: trusted publishing, ambiente protegido, actions por SHA). Fixar versão no plugin elimina o risco, mas perde a atualização automática. |
| F | `describe_*` só devolve ponteiro para arquivo | Clientes sem ferramenta de leitura de arquivo (o instalador registra o Claude Desktop) recebem só um caminho. | S. O plano 008 acrescenta uma frase nas instruções ("use `get_ddl`"). Mudar o desenho não se justifica. |
| G | `generate` descreve tabela a tabela | 8–10 queries por tabela e nenhuma tabela inalterada é pulada: 2.000 tabelas ≈ 16–20 mil queries a cada execução. `listDdlTimes` existe na porta para isso e não é chamado por ninguém. | L para queries por schema nos 4 engines. Não vale antes de alguém medir um `generate` lento. |
| H | "Nada muda em `mcp/tools/`" ao adicionar engine | O SQL de monitoramento e as tools de kill vivem em `mcp/tools/` por engine. | S para documentar a exceção (plano 011). Mover para a porta só se o monitor de SQL Server for feito. |

## Investigar antes de decidir

Sinal forte, mas sem evidência suficiente para um plano de correção (em geral porque exige banco real).

- **Token de frescor do MySQL** (`mysql-queries.ts:56`, `COALESCE(UPDATE_TIME, CREATE_TIME)`): muda a cada DML (o plano 005 resolve o efeito) e, no MySQL 8, as duas colunas são cacheadas por `information_schema_stats_expiry` (24 h por padrão) — um `ALTER TABLE` pode dar HIT com a interface antiga. Verificar em MySQL 8.
- **TLS através de túnel** (`tunnel/index.ts:70` reescreve o host para `127.0.0.1`): SQL Server com `encrypt=true` e Postgres com `sslmode=require` devem falhar na checagem de hostname do certificado. Verificar e, se confirmado, passar o host original como `serverName`/`servername`.
- **PgBouncer × `statement_timeout`** (`pg-connection.ts:36`, enviado como parâmetro de startup e ligado por padrão): PgBouncer rejeita parâmetro de startup desconhecido. Verificar; alternativa é `SET` por sessão ou documentar `queryTimeoutMs: 0`.
- **Timeout de DML no MySQL** (`mysql-connection.ts:56-57`): no timeout o driver só rejeita; o statement segue rodando e pode efetivar. Um retry aplicaria duas vezes.
- **Predicados no `information_schema` do MySQL/MariaDB** (`LOWER(TABLE_SCHEMA) = LOWER(?)`, `LIKE '%nome%'` para nome exato): em 5.7/MariaDB podem forçar varredura de todos os bancos. Medir com `EXPLAIN`.
- **`fetchArraySize` do Oracle** (padrão 100): inventário de 60 mil colunas ≈ 600 idas ao banco. Medir com latência de túnel antes de mexer.
- **Postgres**: `describe_view` falha para materialized view (lista em `list_views`, erro em `describe_view`); índice único com `INCLUDE`/expressão é reportado com colunas erradas; DDL reconstruído imprime coluna gerada como `DEFAULT` e omite identity. SQL precisa de validação em banco real.
- **Colisão de env vars entre projetos**: duas conexões chamadas `default` em projetos diferentes compartilham `DBA_DEFAULT_CS`; configurar o projeto B reaponta o projeto A em silêncio. Correção precisa manter os nomes atuais funcionando.
- **`list_packages` em schema legado grande**: 200 packages × 30 subprogramas ≈ 2,8 M de caracteres numa resposta. Medir num schema real antes de mudar o formato.
- **BLOB do Oracle no `run_sql`** e **chave PEM multilinha no wizard**: confiança baixa, não reproduzidos.

## Achados considerados e rejeitados

- **`validateConnection` do `mssql` (um `SELECT 1` por query)**: dobra as idas ao banco, mas protege contra conexão morta num servidor que passa minutos ocioso. Não vale trocar.
- **Carregar só o driver em uso**: medido em máquina ociosa — cold start de 540 ms, dos quais ~220 ms são o `mssql`. O `npx` domina o tempo de boot. Ganho pequeno demais agora.
- **Registrar só as tools dos engines configurados**: ~1,4 mil tokens por sessão, ao custo de uma lista de tools que varia por config. Não agora.
- **Paralelizar as queries de um describe MISS**: depois do plano 005 o MISS volta a ser raro.
- **`list_tables` filtrando `pattern` em memória**: decisão anotada no código; `search_tables` já filtra em SQL. Sem medição que justifique.
- **Escapar `_` e `%` em `pattern`**: devolve resultado a mais, nunca a menos.
- **`pg`: `user`/`password` de fallback não são honrados quando a URL não traz credenciais**: o `configure` grava as credenciais na URL; caminho raro. Basta corrigir o comentário em `pg-connection.ts:27-28` se alguém passar por ali.
- **`typeToTs` do MySQL (`Date`, `number` para DECIMAL)**: a interface descreve o schema, não o que este driver devolve.
- **Nomes Oracle entre aspas com caixa mista** e **`schemaFilter` em minúsculas no Oracle**: raro em legado; a doc já pede maiúsculas.
- **Conexões Oracle thin e thick misturadas**: real (a segunda falha até reiniciar), mas exige duas conexões Oracle com modos diferentes.
- **Limitar os arquivos que `compile_object` lê**: exige conexão com escrita liberada, e o agente já lê arquivos por conta própria.
- **Unificar as três tools de kill, criar classe base de conexão, mapper genérico linha→DTO**: as cópias são mais baratas que a abstração neste tamanho; corrigir a divergência (planos 004, 008, 009) resolve.
- **Renomear `monitor.tool.ts`/`kill-session.tool.ts` para `pg-*`**: cosmético.
- **Dividir `setup/index.ts` (803 linhas)**: lê de forma linear e tem poucos dependentes.
- **Código morto** (`listDdlTimes`, `TableDescription`, `lastDdlTime`, imports não usados em `generator/schema-compiler.ts`): remoção trivial; fazer de passagem quando o arquivo for tocado.
- **Arquivos de teste compilados dentro do pacote npm** (`dist/**/*.test.js`): só tamanho.
- **Teste de shutdown sensível a carga** (`src/index.test.ts`): passa no CI e em máquina ociosa; aumentar o timeout não melhora nada.
- **Advisories de `zod` e `ip-address`**: não alcançáveis pelo uso atual; saem de qualquer forma com o `npm update` do plano 010.
- **`trustServerCertificate=true` nos exemplos**: o default no código é seguro.

## Direção — opções para o mantenedor

Não são problemas; são o que o código parece querer virar. Estimativas grosseiras.

1. **Monitoramento e kill para SQL Server** (M). É o único dos quatro engines sem tool de monitor, sem kill e sem slash command, embora a descrição do pacote anuncie monitoramento para todos. Começar pelos 7 checks que o MySQL tem, sobre `sys.dm_exec_*` e `sys.dm_tran_locks`. Exige `VIEW SERVER STATE`.
2. **Triggers visíveis** (M). `dba-legacy-map` e `dba-reprocessor` mandam o agente inspecionar triggers antes de alterar dados em massa, mas nenhuma tool lista triggers e o `get_ddl` não os devolve em Postgres nem MySQL. Incluir os triggers da tabela no `describe_table` ou criar `list_triggers`.
3. **Tool `explain_query`** (M). As skills pedem plano de execução como passo de verificação; pelo `run_sql` isso não funciona no Oracle (plano fica na sessão) nem no SQL Server (não há `EXPLAIN`). Um método opcional na porta resolve por engine, sem nunca executar o statement.
4. **CI contra banco real** (M para Postgres + MySQL 8 em container). Cerca de 1.400 linhas de SQL de catálogo e todo o SQL de monitoramento nunca rodam no CI. O join de PK do MySQL e a view removida no MySQL 8 teriam falhado na primeira execução.

## O que não foi auditado

`setup/banner.ts` (cosmético), `package-lock.json` linha a linha, histórico git além dos
últimos 50 commits, e todo comportamento que depende de banco, bastion ou proxy reais —
nenhum foi usado. O `dist/` não foi auditado (é saída de build).

## Auditoria do site (2026-12-27)

Rodada `improve` restrita ao site estático em `docs/` (`index.html`, `en/index.html`,
`assets/site.css`): performance, acessibilidade e SEO. Medição no Chrome (390x844, CPU 4x,
Slow 4G, servidor local): Lighthouse 100 em acessibilidade, boas práticas e SEO; LCP 262 ms;
CLS 0,00. Dois achados viraram o plano 012, executado no mesmo dia. O que foi considerado e
rejeitado está registrado no próprio plano. Não auditado: o site publicado no GitHub Pages
(compressão e cache reais) e navegadores além do Chrome.
