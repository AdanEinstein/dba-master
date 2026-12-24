# Plano 005: O cache de tipos volta a dar HIT e `describe_table` não apaga o que o `generate` escreveu

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/infrastructure/schema-cache.ts src/domain/types.ts src/mcp/tools/describe-table.tool.ts src/mcp/tools/describe-view.tool.ts generator/schema-compiler.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: M
- **Risco**: MÉDIO (cache usado por todo describe; erro de cache velho é silencioso)
- **Depende de**: nenhum
- **Categoria**: bug / perf
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

`describe_table`/`describe_view` têm um fast-path: uma query barata devolve um "token de
frescor"; se ele bate com a linha `// fresh:` do `.ts` em cache, a tool responde sem
refazer o describe (7–8 queries). Esse fast-path quebra em silêncio em três situações:
(1) quando o token muda mas a interface não (DML no MySQL, `GRANT` no Oracle), o token
novo nunca é gravado e toda chamada seguinte vira MISS para sempre; (2) arquivos gerados
por `generate`/`generate_interfaces` nunca têm token; (3) `force: true` não repara um
arquivo danificado. Pior: os dois escritores do mesmo arquivo discordam — o `generate`
grava "referenciada por" e FKs implícitas; o `describe_table` regrava sem elas. O mapa do
legado some tabela a tabela conforme o agente usa a ferramenta.

## Estado atual

- `src/infrastructure/schema-cache.ts:62-87` — escritor único do arquivo:

```ts
export async function writeTableCache(
  cacheDir: string, connectionName: string, owner: string, table: string,
  columns: ColumnInfo[], typeToTs: TypeMapper, meta: InterfaceMeta, force = false,
): Promise<string> {
  const dir = join(cacheDir, connectionName, owner);
  const file = tableCachePath(cacheDir, connectionName, owner, table);

  const content = generateInterface(owner, table, columns, typeToTs, meta);

  if (!force) {
    try {
      const existing = await readFile(file, "utf8");
      if (readCachedHash(existing) === readCachedHash(content)) return file; // inalterada
    } catch {
      // arquivo não existe ainda — segue gerando
    }
  }

  await mkdir(dir, { recursive: true });
  await writeFile(file, content, "utf8");
```
  Já existem `readCachedHash` (linha 8) e `readCachedFreshToken` (linha 14) no mesmo arquivo.

- `src/domain/types.ts:292-297` — o hash cobre só o corpo; o token fica no header:

```ts
const body = `${docBlock}export interface ${ifaceName} {\n${lines.join("\n")}\n}\n`;
const hash = createHash("sha256").update(body).digest("hex");
// `// fresh:` só entra quando o provider forneceu token — cache antigo sem ela cai como miss.
const freshLine = meta.freshToken ? `\n// fresh: ${meta.freshToken}` : "";
const header = `// ${schema}.${table}\n// kind: ${meta.kind}\n// hash: ${hash}${freshLine}\n// gerado por dba-master — não editar à mão`;
return `${header}\n${body}`;
```
  Logo: mesmo corpo + token diferente = mesmo hash = retorno antecipado sem gravar o token.

- `src/domain/types.ts:207-220` — `InterfaceMeta` tem `freshToken?`, `incoming?: ForeignKey[]`
  e `impliedForeignKeys?: ImpliedRelationship[]`. O corpo renderiza `incoming` como
  `referenciada por ← ...` (linhas 283–286) e as implícitas como
  `FK implícita (inferida) → ...` (linhas 287–289) e na anotação da coluna (linha 266).

- `src/mcp/tools/describe-table.tool.ts:38-44` — escreve **com** token, **sem** incoming/implícitas, **sem** repassar `force`:

```ts
const s = await db.describeTable(table, schema);
const cacheFile = await writeTableCache(
  cfg.cacheDir, resolvedName, s.owner, s.tableName, s.columns, db.typeToTs.bind(provider),
  { kind: "table", lastDdlTime: s.lastDdlTime, comment: s.comment, primaryKey: s.primaryKey,
    foreignKeys: s.foreignKeys, checkConstraints: s.checkConstraints, indexes: s.indexes,
    freshToken: fresh?.token },
);
```
  Note `db.typeToTs.bind(provider)`: `provider` é o `ProviderManager`, não o `db`. Hoje
  nenhum `typeToTs` usa `this`, então é um bug latente. `describe-view.tool.ts:41-44` tem
  o mesmo `.bind(provider)` e também não repassa `force`.

- `generator/schema-compiler.ts:79-93` — escreve **sem** token, **com** incoming/implícitas:

```ts
const s = await db.describeTable(t.tableName, t.owner);
// FKs de entrada não vêm do describeTable — buscadas à parte (usamos só .incoming).
const { incoming } = await db.getRelationships(s.tableName, s.owner);
const meta = {
  kind: "table" as const,
  lastDdlTime: s.lastDdlTime,
  comment: s.comment,
  primaryKey: s.primaryKey,
  foreignKeys: s.foreignKeys,
  incoming,
  impliedForeignKeys: impliedByTable.get(`${s.owner}.${s.tableName}`),
  checkConstraints: s.checkConstraints,
  indexes: s.indexes,
};
files.push(await writeTableCache(cacheDir, connectionName, s.owner, s.tableName, s.columns, typeToTs, meta, opts.force));
```

- `agents/commands/dba-legacy-map.md:31-32` promete que as inferências persistem como base
  de conhecimento nos `.ts`.

**Decisão de desenho deste plano** (para os dois escritores produzirem o mesmo corpo):
- `describe_table` passa a buscar `incoming` (2 queries a mais, só no MISS).
- As FKs implícitas viajam no próprio arquivo, numa linha de header legível por máquina
  `// implied: <JSON em uma linha>`. Quem escreve sem saber as implícitas
  (`describe_table`) reaproveita as do arquivo existente.
- O `generate` continua **sem** gravar token (não custa query extra); o primeiro
  `describe_table` depois dele dá MISS, produz o mesmo corpo e regrava só para incluir o token.

**Convenções**: pt-BR; `// ponytail:` para simplificação deliberada; testes de cache em
`src/infrastructure/schema-cache.test.ts` (usa `mkdtemp` + `writeTableCache` reais — siga o modelo).

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Testes de cache | `npx tsx --test src/infrastructure/schema-cache.test.ts` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

## Escopo

**Em escopo**:
- `src/infrastructure/schema-cache.ts`
- `src/infrastructure/schema-cache.test.ts`
- `src/domain/types.ts` (só `InterfaceMeta` e `generateInterface`)
- `src/mcp/tools/describe-table.tool.ts`, `src/mcp/tools/describe-view.tool.ts`

**Fora de escopo**:
- `generator/schema-compiler.ts` — não precisa mudar (continua sem token, de propósito).
- Trocar o sinal de frescor de qualquer engine (ex.: `UPDATE_TIME` do MySQL) — item de
  investigação em `plans/README.md`.
- Emitir índices não-únicos e sanitizar nomes/caminhos — plano 006 (mexe nos mesmos
  arquivos; execute este primeiro).
- O formato da resposta das tools (`cached`, `cacheFile`, `owner`, `columnCount`) — não muda.

## Fluxo git

- Branch: `fix/cache-de-tipos-coerente`
- Conventional commits em pt-BR, ex.: `fix(cache): regravar o token de frescor quando só ele muda`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

Em `src/infrastructure/schema-cache.test.ts`, adicione:

1. **token regravado**: `writeTableCache(..., { kind: "table", freshToken: "v1" })`, depois o
   mesmo com `freshToken: "v2"` → `readFreshCache(dir, "conn", "HR", "EMP", "v2")` devolve HIT.
2. **generate depois describe**: grava sem token, depois com `freshToken: "v1"` e mesmas
   colunas → HIT com `"v1"`.
3. **escrita sem token preserva o token existente**: grava com `"v1"`, depois sem token e
   mesmo corpo → o arquivo continua com `// fresh: v1`.
4. **implícitas sobrevivem**: grava com
   `impliedForeignKeys: [{ from: "HR.EMP.DEPT_ID", to: "HR.DEPT.ID", confidence: "high", evidence: "nome" }]`,
   depois grava com `freshToken: "v1"` e **sem** `impliedForeignKeys` → o conteúdo ainda
   contém `FK implícita (inferida)` e o HIT com `"v1"` acontece.
5. **implícitas explícitas vazias apagam**: grava com implícitas, depois com
   `impliedForeignKeys: []` → o conteúdo não contém mais `FK implícita`.
6. **force repara**: grava, corrompe o corpo do arquivo mantendo o header (reescreva o
   arquivo trocando o nome de uma coluna), chama com `force = true` → conteúdo restaurado.

**Verificar**: `npx tsx --test src/infrastructure/schema-cache.test.ts` → falha.

### Passo 2: header `// implied:` em `generateInterface`

Em `src/domain/types.ts`, `generateInterface`: quando `meta.impliedForeignKeys?.length`,
acrescente ao header, logo após a linha `// hash:` (e antes de `// fresh:`), a linha
`// implied: ${JSON.stringify(meta.impliedForeignKeys).replace(/[\u2028\u2029]/g, " ")}`.
`JSON.stringify` não emite quebra de linha crua; os dois separadores Unicode precisam sair
porque encerram comentário `//` em TypeScript.

Em `src/infrastructure/schema-cache.ts`, crie ao lado de `readCachedFreshToken`:

```ts
/** FKs implícitas gravadas no header (`// implied:`) pelo generate. Ausente/ilegível → undefined. */
export function readCachedImplied(content: string): ImpliedRelationship[] | undefined {
  const m = content.match(/^\/\/ implied: (.+)$/m);
  if (!m) return undefined;
  try { return JSON.parse(m[1]); } catch { return undefined; }
}
```
(importe o tipo `ImpliedRelationship` de `../domain/types.js`).

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: `writeTableCache` lê o existente antes de decidir

Reestruture `writeTableCache`:

1. Leia `existing` (string ou `undefined`) **antes** de gerar o conteúdo.
2. Monte `effective = { ...meta }`:
   - se `meta.impliedForeignKeys === undefined` e `existing`, use `readCachedImplied(existing)`;
   - se `meta.freshToken === undefined` e `existing`, use `readCachedFreshToken(existing)`.
3. Gere `content` com `effective`.
4. Pule a escrita só quando **não** for `force`, `existing` existir, o hash for igual **e**
   `readCachedFreshToken(existing) === readCachedFreshToken(content)`.
5. Escreva de forma atômica: `writeFile` num temporário `${file}.${process.pid}.tmp` e
   depois `rename` para `file` (importe `rename` de `node:fs/promises`).

Mantenha o bloco que cria o `tsconfig.json` do diretório da conexão como está.

**Verificar**: `npx tsx --test src/infrastructure/schema-cache.test.ts` → `fail 0`.

### Passo 4: tools repassam `force`, buscam `incoming` e corrigem o `bind`

- `describe-table.tool.ts`: depois de `db.describeTable`, faça
  `const { incoming } = await db.getRelationships(s.tableName, s.owner);`, inclua
  `incoming` no objeto meta, troque `db.typeToTs.bind(provider)` por `db.typeToTs.bind(db)`
  e passe `force` como último argumento de `writeTableCache`.
- `describe-view.tool.ts`: troque o `bind` e passe `force` (views não têm `incoming`).

**Verificar**: `npm run typecheck` → exit 0; `grep -rn "typeToTs.bind(provider)" src` → nada.

### Passo 5: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- 6 testes novos em `schema-cache.test.ts` (Passo 1).
- Os 3 testes existentes do arquivo devem continuar passando sem alteração — em especial
  "cache antigo sem // fresh: nunca dá HIT".

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`; `schema-cache.test.ts` com 9 testes passando
- [ ] `grep -rn "typeToTs.bind(provider)" src` não retorna nada
- [ ] `grep -n "readCachedImplied" src/infrastructure/schema-cache.ts` retorna ao menos 2 linhas
- [ ] `git diff --stat` não inclui `generator/schema-compiler.ts`
- [ ] Linha do plano 005 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- Um dos 3 testes existentes de `schema-cache.test.ts` passa a falhar.
- `db.getRelationships` lançar erro em algum teste de tool existente para um engine: relate
  em vez de engolir o erro.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- Um HIT valida só o token **desta** tabela. Uma FK nova criada em **outra** tabela
  apontando para esta não muda o token (em geral), então a seção "referenciada por" pode
  ficar defasada até o próximo MISS ou `force: true`. O comentário em
  `schema-cache.ts:58-60` fala em invalidação por hash; isso só vale quando o describe roda.
- As FKs implícitas reaproveitadas vêm do último `generate`; se o schema mudou muito,
  rode `generate_interfaces` de novo.
- O plano 006 altera o corpo gerado (índices não-únicos): os hashes mudam uma vez e todos
  os arquivos são regravados no primeiro describe. Esperado.
- Revisor: conferir o passo 4 da reestruturação (condição de pular a escrita) — é o ponto
  onde um erro vira cache velho silencioso.
