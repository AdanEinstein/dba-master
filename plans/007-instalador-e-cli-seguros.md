# Plano 007: Instalador não destrói configuração alheia e a CLI falha de forma honesta

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- setup/install-mcp.ts setup/index.ts setup/setup.test.ts src/index.ts generator/index.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: M
- **Risco**: BAIXO
- **Depende de**: nenhum
- **Categoria**: bug / dx
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

O `install` grava no arquivo de configuração de cada agente (`~/.claude.json`, Claude
Desktop, Cursor, Opencode...). Se o arquivo existir mas não for JSON estrito — um
comentário, uma vírgula sobrando, um BOM, e o `opencode.json` aceita comentários por
padrão — o instalador imprime "recriando" e sobrescreve tudo com um arquivo contendo só
o dba-master. O usuário perde os outros servidores MCP e, no caso do `~/.claude.json`, o
estado do Claude Code. O mesmo acontece com o `connections.json` no modo interativo. Além
disso: o arquivo de credenciais é criado legível por outros usuários da máquina; o
`configure` por flags apaga a senha salva quando `--password` é omitido; `generate` sai
com código 0 mesmo quando falha (CI passa sem ter gerado nada); e um comando digitado
errado (`instal`) ou `--version` sobe o servidor MCP e fica parado esperando stdin.

## Estado atual

- `setup/install-mcp.ts:14-27` — recria arquivo que não consegue ler:

```ts
// Lê/mescla/grava JSON preservando o resto do arquivo. mutate recebe o objeto raiz.
function updateJson(file: string, mutate: (data: Record<string, unknown>) => void): void {
  mkdirSync(dirname(file), { recursive: true });
  let data: Record<string, unknown> = {};
  if (existsSync(file)) {
    try {
      data = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      console.log(`Aviso: não consegui ler ${file}; recriando.`);
    }
  }
  mutate(data);
  writeFileSync(file, JSON.stringify(data, null, 2));
}
```
  O desinstalador já é conservador (`install-mcp.ts:129-139`): em erro de parse só avisa e não escreve.

- `setup/index.ts:502-518` — o instalador já coleta falhas por agente; um `throw` em
  `updateJson` cai aqui e vira aviso, sem abortar os demais:

```ts
const failedAgents: { agent: string, error: unknown }[] = [];
for (const agent of agents) {
  try {
    const a = [`--agent`, agent];
    if (isGlobal) a.push("-g");
    installMcp(a);
    installAgents(a);
  } catch (e) {
    failedAgents.push({ agent, error: e });
  }
}
...
for (const { agent, error } of failedAgents) {
  log.warn(`Falha ao instalar no agente '${agent}': ${error instanceof Error ? error.message : String(error)}`);
}
if (failedAgents.length < agents.length) log.success("Agentes configurados.");
```
  Mesmo com todos os agentes falhando, o fluxo segue e imprime "Instalação concluída" (linha 542).

- `setup/index.ts:461-466` — modo interativo descarta `connections.json` inválido:

```ts
// connections.json do escopo; inexistente → {}. JSON inválido → avisa e começa vazio.
function readConnections(jsonPath: string): Record<string, any> {
  if (!fs.existsSync(jsonPath)) return {};
  try { return JSON.parse(fs.readFileSync(jsonPath, "utf8")); }
  catch { log.warn(`${jsonPath} não é um JSON válido — será recriado ao salvar.`); return {}; }
}
```
  O modo por flags já aborta (`setup/index.ts:638-640`):
  `// JSON inválido aborta (não sobrescreve às cegas como a TUI).`

- Permissões: `setup/index.ts:448` `fs.mkdirSync(dir, { recursive: true });`,
  linha 673 `fs.writeFileSync(jsonPath, JSON.stringify(connections, null, 2));` e
  linha 702 `const save = () => fs.writeFileSync(jsonPath, JSON.stringify(connections, null, 2));`
  — todos com modo padrão. O `connections.json` pode conter senha em texto plano.

- `setup/index.ts:626-672` — `configureFast`: valida só presença de `--name`
  (`if (!name || !engine || !v["connect-string"]) throw ...`) e grava `password` vindo da
  flag mesmo quando `undefined` (`let password = v.password;` ... `connections[name] = { engine, user, password, ... }`),
  apagando a senha anterior. O modo interativo valida o nome (linha 721):
  `if (!/^[\w.-]+$/.test(n)) return "Use só letras, números, _ . ou -";`
  O nome vira segmento de caminho do cache e tag no rc do shell.

- `src/index.ts:33-37` — `generate` sem `.catch(fail)` e com `exit(0)` fixo:

```ts
if (process.argv[2] === "generate") {
  const { runGenerate } = await import("../generator/index.js");
  await runGenerate(process.argv.slice(3));
  process.exit(0);
}
```
  `generator/index.ts:119` faz `process.exitCode = 1` em falha — o `exit(0)` acima anula.
  Os outros subcomandos usam `.catch(fail)` (linhas 17, 23, 29), onde
  `fail` imprime `Erro: <mensagem>` e sai com 1 (linhas 10–13).

- `src/index.ts:39-80` trata `help`/`--help`/`-h`. Qualquer outro `argv[2]` cai direto na
  subida do servidor (linha 97 em diante). `version: "__VERSION__"` (linha 105) é trocado
  pela versão real no release (`.github/workflows/release.yml:32`).

- Teste de modelo: `setup/setup.test.ts:11-41` — roda `runInstaller`/`runConfigure` num
  `tmpdir` com `process.chdir(dir)` e `HOME` apontando para ele, e restaura no `finally`.

**Convenções**: pt-BR nas mensagens; `// ponytail:` para simplificação deliberada.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Testes do setup | `npx tsx --test setup/setup.test.ts` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |
| Build | `npm run build` | exit 0 |

## Escopo

**Em escopo**:
- `setup/install-mcp.ts`
- `setup/index.ts`
- `setup/setup.test.ts`
- `src/index.ts` (só o bloco de subcomandos, linhas 8–80)

**Fora de escopo**:
- `setup/install-agents.ts`, `setup/banner.ts`.
- `src/config.ts` — o servidor continua tratando JSON inválido como hoje (o plano 008
  cuida da mensagem que o agente vê).
- Nomes de env var (`DBA_<CONN>_<CAMPO>`) e a lógica de `upsertEnvVars` — a colisão entre
  projetos é item de investigação em `plans/README.md`.
- O texto do `help` além de acrescentar `--version`.
- A parte de `src/index.ts` que sobe o servidor (linha 82 em diante).

## Fluxo git

- Branch: `fix/instalador-e-cli-seguros`
- Conventional commits em pt-BR, ex.: `fix(setup): não recriar config de agente que não é JSON válido`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

Em `setup/setup.test.ts`, no mesmo padrão dos testes existentes (tmpdir, `chdir`, `HOME`,
restauração no `finally`, `skip` em win32):

1. **agente com config inválida não é sobrescrito**: crie `<dir>/.mcp.json` com conteúdo
   `{ "mcpServers": { "outro": {} }, } // comentário` (JSON inválido). Rode
   `runInstaller(["--agents", "claude"])`. Esperado: o conteúdo do arquivo é idêntico ao
   original, byte a byte.
2. **backup**: com `.mcp.json` válido contendo `{ "mcpServers": { "outro": {} } }`, depois
   do install existe `.mcp.json.bak` com o conteúdo original e o `.mcp.json` novo tem
   `outro` **e** `dba-master`.
3. **permissões**: depois de `runConfigure([... flags do teste existente ...])`,
   `fs.statSync(connections.json).mode & 0o777` é `0o600` e o diretório `.dba-master` é `0o700`.
4. **senha preservada**: configure Oracle com `--user u --password p`, depois rode de novo
   com as mesmas flags **sem** `--password` → `conns.<nome>.password` continua `"p"`.
5. **nome inválido**: `runConfigure(["--name", "../x", "--engine", "postgres", "--connect-string", "postgresql://u:p@h/db"])`
   rejeita com `/letras, números/`.

**Verificar**: `npx tsx --test setup/setup.test.ts` → falha.

### Passo 2: `updateJson` não recria, faz backup e escreve atômico

Em `install-mcp.ts`:

```ts
function updateJson(file: string, mutate: (data: Record<string, unknown>) => void): void {
  mkdirSync(dirname(file), { recursive: true });
  let data: Record<string, unknown> = {};
  if (existsSync(file)) {
    const raw = readFileSync(file, "utf8");
    try {
      data = JSON.parse(raw);
    } catch {
      // Arquivo do usuário que não é JSON estrito (comentário, vírgula sobrando): não tocar.
      throw new Error(`${file} não é JSON válido — não alterei. Corrija o arquivo ou adicione o servidor 'dba-master' à mão.`);
    }
    writeFileSync(`${file}.bak`, raw);
  }
  mutate(data);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}
```
(importe `renameSync` de `node:fs`).

Em `setup/index.ts`, logo após o laço que imprime os avisos de `failedAgents`
(linhas 516–519): se `failedAgents.length === agents.length`, lance
`new Error("Nenhum agente foi configurado — veja os avisos acima.")` antes de seguir.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: `connections.json` inválido aborta também no modo interativo

Em `setup/index.ts`, `readConnections`: troque o `catch` por
`catch { throw new Error(`${jsonPath} não é um JSON válido — corrija o arquivo antes de continuar (não sobrescrevi).`); }`
e atualize o comentário acima da função.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 4: permissões de dono

Em `setup/index.ts`:
- `ensureScopeDir`: `fs.mkdirSync(dir, { recursive: true, mode: 0o700 });` e, logo depois,
  `try { fs.chmodSync(dir, 0o700); } catch { /* Windows */ }` (o `mode` só vale na criação).
- Crie um helper `writeSecret(path: string, text: string)` que faz
  `fs.writeFileSync(path, text, { mode: 0o600 }); try { fs.chmodSync(path, 0o600); } catch { /* Windows */ }`
  e use-o nas duas escritas de `connections.json` (linhas 673 e 702).

Não altere o modo de arquivos rc do shell já existentes.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 5: `configureFast` valida o nome e preserva a senha

Em `configureFast`:
- Após a checagem de presença, adicione
  `if (!/^[\w.-]+$/.test(name)) throw new Error("--name: use só letras, números, _ . ou -");`
- Mova a leitura de `prev` (`const prev = connections[name] ?? {};`) para antes do cálculo
  de `password` e troque `let password = v.password;` por
  `let password = v.password ?? (prev.engine === engine ? prev.password : undefined);`

**Verificar**: `npx tsx --test setup/setup.test.ts` → `fail 0`.

### Passo 6: CLI — `generate`, comando desconhecido, `--version`, sem TTY

Em `src/index.ts`:
- Bloco `generate`: `await runGenerate(process.argv.slice(3)).catch(fail);` e
  `process.exit(process.exitCode ?? 0);`
- Antes do bloco de `help`, adicione:

```ts
if (process.argv[2] === "--version" || process.argv[2] === "-v" || process.argv[2] === "version") {
  console.log("__VERSION__");
  process.exit(0);
}
```
  (a string literal `__VERSION__` é trocada pelo `sed` do release — mantenha exatamente assim).
- Depois do bloco de `help` e antes de `const ICON`, adicione:

```ts
// Qualquer outro argumento é erro de digitação: sem isto, `instal` subia o servidor e ficava mudo.
if (process.argv[2] !== undefined) {
  console.error(`Comando desconhecido: ${process.argv[2]}. Rode 'npx -y dba-master@latest help'.`);
  process.exit(1);
}
```
- No texto do `help`, acrescente a linha `  --version    Mostra a versão.` junto de `help`.

Em `setup/index.ts`, no início de `runInstaller`, `runConfigure` e `runUninstaller`, quando
**não** houver argumentos e `!process.stdin.isTTY`:
`throw new Error("Sem terminal interativo: passe as flags (veja 'npx -y dba-master@latest help').");`

**Verificar**:
- `npm run build` → exit 0
- `node dist/src/index.js instal; echo "exit=$?"` → imprime `Comando desconhecido: instal...` e `exit=1`
- `node dist/src/index.js --version; echo "exit=$?"` → imprime `__VERSION__` e `exit=0`
- `echo "" | node dist/src/index.js configure; echo "exit=$?"` → imprime `Erro: Sem terminal interativo...` e `exit=1`
- `(cd "$(mktemp -d)" && HOME="$PWD" node "$OLDPWD/dist/src/index.js" generate --schema X; echo "exit=$?")` → `exit=1`

### Passo 7: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- 5 testes novos em `setup/setup.test.ts` (Passo 1).
- Verificações manuais de CLI do Passo 6 (não há teste automatizado de subcomando além de
  `src/index.test.ts`, que sobe o servidor sem argumentos — ele deve continuar passando).

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`
- [ ] `grep -n "recriando" setup/install-mcp.ts` não retorna nada
- [ ] `grep -n "será recriado ao salvar" setup/index.ts` não retorna nada
- [ ] `grep -n "process.exit(0)" src/index.ts` não lista a linha do bloco `generate`
- [ ] Os quatro comandos manuais do Passo 6 dão o resultado descrito
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 007 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- `src/index.test.ts` falhar depois do Passo 6 (o servidor precisa continuar subindo sem
  argumentos; se o teste passar algum argumento ao processo, relate).
- O teste existente "install/configure/uninstall rápidos, escopo projeto" passar a falhar.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- **Mudança de comportamento para o release notes**: `install` deixa de recriar arquivo de
  configuração ilegível (agora falha só para aquele agente e segue); comando desconhecido
  sai com erro em vez de subir o servidor.
- Clientes MCP que registraram o servidor com argumentos extras (não é o caso de nenhum
  agente que o instalador configura — todos usam `npx -y dba-master@latest` sem args)
  passariam a receber "Comando desconhecido".
- Os arquivos `.bak` ficam ao lado da config do agente; o `uninstall` não os remove.
- Revisor: confira que o backup é escrito **antes** de `mutate`, e que nada é escrito
  quando o parse falha.
