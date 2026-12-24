# Plano 011: Documentação e skills batem com o código

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- docs README.md README.en.md agents/commands .claude/skills`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o texto
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P3
- **Esforço**: S
- **Risco**: BAIXO (só texto)
- **Depende de**: nenhum para a maior parte; os itens marcados "(depende de NNN)" só devem
  ser escritos se o plano correspondente estiver `DONE` em `plans/README.md`
- **Categoria**: docs
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

Há instruções ativamente erradas na documentação: o caminho do binário para registrar o
servidor a partir do repositório não existe, o campo `engine` é dito opcional mas a falta
dele derruba o boot, e o arquivo onde o Claude Code guarda o servidor em escopo de projeto
está com o nome errado. Uma skill distribuída aos agentes manda o agente "fechar a
resposta passando pelo gate" dela mesma (auto-referência), e duas recomendam `EXPLAIN PLAN`
pelo `run_sql`, que no Oracle não devolve o plano. Documento errado é pior que ausente.

**Regra deste plano**: antes de escrever qualquer afirmação sobre comportamento, confirme
no código com o comando indicado. Não copie valores deste plano sem conferir.

## Estado atual

Cada item: onde está, o que diz hoje, e como conferir a verdade.

**A. Caminho do entrypoint**
- `docs/instalacao.md:180`, `:193`, `:227` e `docs/agentes.md:57` dizem `dist/index.js`.
- Verdade: `node -p "require('./package.json').main"` → `dist/src/index.js`.

**B. Campos do `connections.json`** (`docs/instalacao.md`)
- `:82` diz `engine` — obrigatório "não", default `oracle`. Verdade:
  `src/infrastructure/provider-manager.ts:19-34` faz `switch (connCfg.engine)` sem default
  de engine; ausente cai em `Engine de banco não suportado ainda: 'undefined'`.
- `:80` diz que só no Postgres as credenciais podem ir na URL. Verdade:
  `setup/index.ts:635` — para qualquer engine que não seja Oracle, usuário e senha vão na URL.
- `:42` manda `cp connections.example.json ./.dba-master/connections.json` sem criar a pasta.
- `:107-109` diz que `uninstall` remove as env vars de todas as conexões. Verdade:
  `setup/index.ts:589-598` — só dentro de `if (purge)`.
- `:97` e `README.md:114` dizem que o `configure` grava referências `${VAR}` "por padrão".
  Verdade: no modo por flags só com `--env-ref` (`setup/index.ts:645`, `if (v["env-ref"])`).

**C. `docs/tools.md`**
- A tabela de tools (linhas 25–47) e a seção "Parâmetros comuns" (linhas 49–54) não
  mencionam `connectionName`. Verdade: `grep -L "connectionName" src/mcp/tools/*.tool.ts`
  lista só `list-connections.tool.ts` (as outras 20 aceitam).
- `:40` (`run_sql`) diz "só permite `SELECT`/`WITH`"; `:67` diz `SELECT`/`WITH`/`EXPLAIN`.
  Verdade: `src/domain/types.ts`, função `isWriteStatement` — os três.
- `:58-59` sugere que `supported` vem sempre. Verdade: `src/mcp/tools/list-packages.tool.ts:22-25`
  — o campo só aparece quando é `false`.
- `:43-47` não informa o default de `mode` das tools de kill. Verdade: leia o `.default(...)`
  (ou a ausência dele) em `kill-session.tool.ts`, `ora-kill-session.tool.ts`, `mysql-kill-session.tool.ts`.
- `:141-142` descreve o conteúdo do `.ts` em cache como "PK, `UNIQUE`, `CHECK`, relacionamentos".
  (depende de 006) Se `grep -n '"INDEX"' src/domain/types.ts` retornar algo, acrescente
  índices não-únicos (`INDEX:`).
- (depende de 008) Se `grep -n "engines" src/mcp/tools/list-connections.tool.ts` retornar
  algo, documente o campo `engines` e o `hint` na linha de `list_connections`.

**D. Agentes**
- `docs/agentes.md:20` lista 7 skills; falta `dba-mysql-monitor`. Verdade: `ls agents/commands` → 8 arquivos.
- `docs/agentes-install.md:5` diz "as 9 tools". Verdade:
  `ls src/mcp/tools/*.tool.ts | grep -vc test` → 21.
- `docs/agentes-install.md:6` fala de uma skill (`dba-investigate`); são 8.
- `docs/agentes-install.md:33` diz que o Claude Code em escopo de projeto usa `./.claude.json`.
  Verdade: `setup/install-mcp.ts:70` → `join(process.cwd(), ".mcp.json")`.
- `README.md:81`, `README.en.md` (trecho equivalente) e `docs/agentes.md:47-49` recomendam
  `uninstall --agents claude` para evitar duplicidade com o plugin, sem `-g`. Verdade:
  `setup/install-mcp.ts:142-155` — sem `-g` só limpa `./.mcp.json`; quem instalou global
  precisa de `-g`.

**E. Arquitetura** (`docs/arquitetura.md`)
- `:9` e a árvore `:19-26` mostram só os adapters `oracle` e `postgres`. Verdade:
  `ls src/infrastructure` → também `mysql/` e `sqlserver/`.
- `:45-47` afirma que tools nunca têm SQL de dialeto. Verdade: `monitor.tool.ts`,
  `ora-monitor.tool.ts` e `mysql-monitor.tool.ts` contêm o SQL de monitoramento por engine
  e as tools de kill ramificam por `db.engine`.
- `:49-57` ("Adicionar um banco novo") diz "Nada muda em `domain/`, `mcp/tools/*` nem
  `index.ts`" e omite: a lista de engines em `setup/index.ts` (linha 632 e o wizard),
  as portas padrão em `src/infrastructure/tunnel/index.ts:33-35` (`DEFAULT_PORTS`) e o
  texto de ajuda em `src/index.ts:54`.
- `:75-81` (semântica do `readOnly`) não cita `compile_object` entre o que é bloqueado.
  Verdade: `src/mcp/tools/compile-object.tool.ts:41`.

**F. Release** (`docs/release.md:59-61`)
- Diz "Node 20 → `npm install`". Verdade: leia `.github/workflows/ci.yml` no momento da
  execução e descreva o que estiver lá (versão(ões) do Node e `npm ci`).

**G. Skills distribuídas** (`agents/commands/`)
- `dba-wiring.md:49`: `3. Feche sempre a sua resposta passando pelo gate da skill `dba-wiring`.`
  — a skill manda chamar a si mesma.
- `dba-investigate.md:33`: `` `SELECT`/`WITH` — contagens, distribuição, `EXPLAIN PLAN`, checagem de nulos. ``
- `dba-wiring.md:24`: `` `EXPLAIN PLAN` / contagem de amostra, contra o banco — não só "parece certo". ``
  No Oracle, `EXPLAIN PLAN FOR ...` grava o plano numa tabela da **sessão** e não devolve
  linhas; cada chamada do `run_sql` usa uma conexão do pool
  (`src/infrastructure/oracle/oracle-connection.ts`, método `query`: pega a conexão e fecha
  no `finally`), então o plano não pode ser lido na chamada seguinte. No SQL Server não
  existe `EXPLAIN`.

**H. Skill de manutenção** (`.claude/skills/create-mcp-tool/SKILL.md`)
- Ensina a registrar a tool (linhas 49 e 81) e não menciona o mapa `NOT_READ_ONLY` de
  `src/mcp/register.ts:30-37`. Toda tool fora desse mapa é anunciada com `readOnlyHint: true`
  (`register.ts:39-42`); uma tool nova que escreve sairia marcada como leitura.

**Convenções**: docs em pt-BR; `README.en.md` é a versão em inglês do `README.md` (qualquer
correção no README vale para os dois). Acentuação completa — não troque `ã`, `ç`, `é` por ASCII.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Typecheck (garante que nada de código foi tocado) | `npm run typecheck` | exit 0 |
| Testes | `npm test` | `fail 0` |

## Escopo

**Em escopo**:
- `README.md`, `README.en.md`
- `docs/instalacao.md`, `docs/tools.md`, `docs/agentes.md`, `docs/agentes-install.md`, `docs/arquitetura.md`, `docs/release.md`
- `agents/commands/dba-wiring.md`, `agents/commands/dba-investigate.md`
- `.claude/skills/create-mcp-tool/SKILL.md`

**Fora de escopo**:
- Qualquer arquivo `.ts`, `package.json`, workflows.
- Reescrever ou reorganizar documentos; fundir `agentes-install.md` em `agentes.md`.
- As outras 6 skills de `agents/commands/` e `.claude/skills/create-engine-provider/SKILL.md`.
- `docs/superpowers/` (fora do git).
- Mudar a recomendação de segurança do README (linha 129) sobre a guarda por primeiro token.

## Fluxo git

- Branch: `docs/alinhar-com-o-codigo`
- Conventional commits em pt-BR, ex.: `docs: corrigir caminho do entrypoint e campos do connections.json`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: caminho do entrypoint (item A)

Troque `dist/index.js` por `dist/src/index.js` nas quatro ocorrências.

**Verificar**: `grep -rn "dist/index.js" docs README.md README.en.md` → nada.

### Passo 2: `docs/instalacao.md` (item B)

- `engine`: obrigatório "sim"; remova "(default)" de `oracle`.
- Credenciais na URL: Postgres, MySQL/MariaDB e SQL Server.
- Antes do `cp`, acrescente `mkdir -p .dba-master`.
- Ciclo de vida das env vars: `uninstall --purge` remove as de todas as conexões.
- "grava por padrão": especifique — na TUI por padrão; por flags, com `--env-ref`. Ajuste a
  mesma frase em `README.md:114` e no trecho equivalente de `README.en.md`.

**Verificar**: `grep -n "mkdir -p .dba-master" docs/instalacao.md` → 1 linha;
`grep -n "oracle\` (default)" docs/instalacao.md` → nada.

### Passo 3: `docs/tools.md` (item C)

- Em "Parâmetros comuns", acrescente como primeiro item: `connectionName` (opcional;
  obrigatório quando há mais de uma conexão; nomes via `list_connections`), com a nota de
  que todas as tools exceto `list_connections` aceitam.
- Linha do `run_sql`: `SELECT`/`WITH`/`EXPLAIN`.
- "Capability flag": deixe explícito que `supported` só aparece quando é `false`.
- Linhas das três tools de kill: informe o default de `mode` conforme o código atual.
- Itens "(depende de 006)" e "(depende de 008)": aplique só se o `grep` indicado em
  "Estado atual" confirmar.

**Verificar**: `grep -c "connectionName" docs/tools.md` → 1 ou mais.

### Passo 4: agentes (item D)

- `docs/agentes.md:20`: acrescente `dba-mysql-monitor` à lista e um item descritivo no
  mesmo formato dos outros (copie a `description` do frontmatter de `agents/commands/dba-mysql-monitor.md`).
- `docs/agentes-install.md`: "21 tools"; "8 skills/comandos" (liste os nomes de `ls agents/commands`);
  Claude Code em projeto → `./.mcp.json`.
- `README.md`, `README.en.md`, `docs/agentes.md`: na frase sobre remover a duplicidade com o
  plugin, mostre os dois comandos — `uninstall --agents claude` (projeto) e
  `uninstall --agents claude -g` (global).

**Verificar**: `grep -n "9 tools" docs/agentes-install.md` → nada;
`grep -c "dba-mysql-monitor" docs/agentes.md` → 1 ou mais.

### Passo 5: arquitetura e release (itens E, F)

- `docs/arquitetura.md`: inclua `mysql/` e `sqlserver/` no diagrama e na árvore, no mesmo
  formato das entradas existentes (`*-connection.ts`, `*-queries.ts`, `*-provider.ts`).
- Acrescente um parágrafo curto após a frase sobre fluxo de dependência: o SQL de
  monitoramento e as tools de kill são a exceção — vivem em `mcp/tools/` por engine.
- "Adicionar um banco novo": troque "Nada muda em..." por uma lista dos pontos adicionais
  (engines aceitos em `setup/index.ts`, `DEFAULT_PORTS` em `tunnel/index.ts`, ajuda em
  `src/index.ts`, e tools de monitor/kill se o engine tiver).
- Semântica do `readOnly`: acrescente `compile_object` à lista do que é bloqueado.
- `docs/release.md`: descreva o CI conforme `.github/workflows/ci.yml` atual.

**Verificar**: `grep -c "sqlserver" docs/arquitetura.md` → 1 ou mais;
`grep -n "Node 20" docs/release.md` → nada, a menos que o `ci.yml` atual use Node 20.

### Passo 6: skills distribuídas (item G)

- `agents/commands/dba-wiring.md`: apague a linha 49 inteira (o item 3 da lista "Como responder").
- `agents/commands/dba-investigate.md:33` e `dba-wiring.md:24`: troque `EXPLAIN PLAN` por
  `` `EXPLAIN` (Postgres/MySQL) `` e acrescente, na mesma frase ou logo abaixo, uma nota
  curta: no Oracle e no SQL Server o plano não sai pelo `run_sql` — valide por contagem/amostra.

**Verificar**: `grep -n "gate da skill" agents/commands/dba-wiring.md` → nada;
`grep -rn "EXPLAIN PLAN" agents/commands` → nada.

### Passo 7: skill de manutenção (item H)

Em `.claude/skills/create-mcp-tool/SKILL.md`, na seção que ensina a registrar a tool em
`registerTools` (perto da linha 81), acrescente um item: se a tool escreve ou é
destrutiva, adicionar o nome ao mapa `NOT_READ_ONLY` em `src/mcp/register.ts`; sem isso ela
é anunciada como somente leitura e o cliente pode aprová-la automaticamente.

**Verificar**: `grep -n "NOT_READ_ONLY" .claude/skills/create-mcp-tool/SKILL.md` → 1 ou mais linhas.

### Passo 8: verificação final

**Verificar**: `git status --short | grep -v "\.md$"` → nada (só arquivos `.md` alterados);
`npm run typecheck` → exit 0.

## Plano de testes

Sem testes automatizados (só texto). A verificação é o conjunto de `grep` de cada passo.

## Critérios de conclusão

- [ ] `grep -rn "dist/index.js" docs README.md README.en.md` não retorna nada
- [ ] `grep -n "9 tools" docs/agentes-install.md` não retorna nada
- [ ] `grep -rn "EXPLAIN PLAN" agents/commands` não retorna nada
- [ ] `grep -n "gate da skill" agents/commands/dba-wiring.md` não retorna nada
- [ ] `grep -c "connectionName" docs/tools.md` é 1 ou mais
- [ ] `git status --short | grep -v "\.md$"` não retorna nada
- [ ] Linha do plano 011 atualizada em `plans/README.md`

## Condições de PARADA

- O texto citado em "Estado atual" não existe mais na linha indicada **e** não é encontrado
  por busca no mesmo arquivo.
- A conferência no código contradiz o que este plano afirma ser "Verdade" (o código mudou):
  documente o que o código faz e relate a diferença.
- Algum arquivo em escopo não for UTF-8 válido (`file -i <arquivo>` não mostra `utf-8` ou
  `us-ascii`): não edite, relate.

## Notas de manutenção

- A tabela de tools em `docs/tools.md` é mantida à mão e desatualiza a cada tool nova. Se
  isso voltar a acontecer, vale gerá-la a partir dos schemas zod.
- `docs/agentes-install.md` e `docs/agentes.md` se sobrepõem; uma fusão futura reduziria o
  retrabalho.
- Revisor: conferir que nenhuma afirmação nova sobre comportamento ficou sem
  correspondência no código (especialmente defaults de `mode` e o conteúdo do `.ts`).
