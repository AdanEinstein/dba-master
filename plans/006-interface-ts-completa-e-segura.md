# Plano 006: O `.ts` do cache lista todos os índices e é seguro contra nomes hostis

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/domain/types.ts src/infrastructure/schema-cache.ts`
> Este plano roda **depois** do plano 005, que altera os mesmos arquivos. É esperado ver as
> mudanças do 005. Compare os trechos de "Estado atual" abaixo com o código vivo; se as
> linhas citadas (índices, `safeComment`, `toPascalCase`, `tableCachePath`) não existirem
> mais, é condição de PARADA.

## Status

- **Prioridade**: P2
- **Esforço**: S
- **Risco**: BAIXO (hashes do cache mudam uma vez; nomes de arquivo só mudam para identificadores incomuns)
- **Depende de**: plans/005-cache-de-tipos-coerente.md
- **Categoria**: dx / security
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

A descrição do `describe_table` promete "colunas, PK, FKs, índices", mas o `.ts` gerado só
lista índices `UNIQUE`. Diante de "por que esta query está lenta?" — o exemplo do próprio
README — o agente lê o arquivo, não vê índice e recomenda criar um que já existe. Nenhuma
outra tool mostra índices não-únicos em Postgres e SQL Server.

Segundo problema: nomes de schema, tabela, coluna, índice e constraint vêm do banco e são
usados como caminho de arquivo e como texto de código TypeScript sem saneamento. Um
identificador entre aspas contendo separador de caminho e `..` faz o cache escrever um
`.ts` fora de `.dba-master/types`; um nome com quebra de linha ou `*/` transforma um
arquivo "só de tipos" em código executável. Exige alguém com permissão de DDL no banco
inspecionado, mas o `generate` processa todos os objetos sem ninguém nomear o hostil.
Nomes legítimos também quebram: `order-items` gera `interface Order-items` (TypeScript inválido).

## Estado atual

- `src/domain/types.ts:271-276` — só índices únicos entram no JSDoc:

```ts
const doc: string[] = [];
if (meta.comment) doc.push(safeComment(meta.comment));
if (meta.primaryKey?.length) doc.push(`PK: ${meta.primaryKey.join(", ")}`);
for (const idx of meta.indexes ?? []) {
  if (idx.unique) doc.push(`UNIQUE: ${idx.indexName} (${idx.columns.join(", ")})`);
}
```
  `IndexInfo` (`types.ts`, perto da linha 60) tem `indexName`, `unique`, `columns`.

- `src/domain/types.ts:222-225` — o único escape existente:

```ts
/** Comentário JSDoc de uma linha, escapando o fechamento de bloco. */
function safeComment(text: string): string {
  return text.replace(/\*\//g, "* /").replace(/\s*\n\s*/g, " ").trim();
}
```
  Ele é aplicado só a comentários (linhas 262, 272) e à condição de CHECK (linha 278).
  **Não** passam por ele: `c.dataType` (linha 261), nomes de PK (273), nomes e colunas de
  índice (275), nome do CHECK (278), FKs (264, 281, 285) e `evidence`/`to` das implícitas
  (266, 288).

- `src/domain/types.ts:295-296` — nomes crus no header de comentário de linha:
  `` const header = `// ${schema}.${table}\n// kind: ${meta.kind}\n// hash: ${hash}...` ``

- `src/domain/types.ts:310-317` — nome da interface:

```ts
function toPascalCase(name: string): string {
  return name
    .toLowerCase()
    .split(/[_$\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}
```
  Chaves de coluna já são tratadas (linha 258): `IDENT.test(c.name) ? c.name : JSON.stringify(c.name)`.

- `src/infrastructure/schema-cache.ts:19-22` — caminho sem contenção:

```ts
/** Caminho do .ts de um objeto: cacheDir/<connectionName>/<OWNER>/<OBJ>.ts. */
export function tableCachePath(cacheDir: string, connectionName: string, owner: string, table: string): string {
  return join(cacheDir, connectionName, owner, `${table}.ts`);
}
```
  `writeTableCache` monta `dir` separadamente com `join(cacheDir, connectionName, owner)`
  (linha 72) e cria só esse diretório — por isso uma tabela chamada `a/b` hoje falha com ENOENT.

- Documentação que descreve o conteúdo do `.ts`: `docs/tools.md:141-142` ("PK, `UNIQUE`,
  `CHECK`, relacionamentos"). A atualização da doc fica no plano 011.

**Convenções**: pt-BR; `// ponytail:` para simplificação deliberada.
`src/domain/types.test.ts` é um script de asserts no nível do módulo (sem `test()`);
`src/infrastructure/schema-cache.test.ts` usa `test()`.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Testes do domínio | `npx tsx --test src/domain/types.test.ts` | `fail 0` |
| Testes de cache | `npx tsx --test src/infrastructure/schema-cache.test.ts` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

## Escopo

**Em escopo**:
- `src/domain/types.ts` (só `generateInterface`, `safeComment`, `toPascalCase`)
- `src/domain/types.test.ts`
- `src/infrastructure/schema-cache.ts` (só `tableCachePath` e o cálculo de `dir` em `writeTableCache`)
- `src/infrastructure/schema-cache.test.ts`

**Fora de escopo**:
- Emitir tamanho/precisão/default de coluna no `.ts` — não pedido.
- Colisão de nomes que diferem só por maiúsculas em sistema de arquivos case-insensitive.
- Qualquer provider (`*-provider.ts`): os índices já chegam completos em `meta.indexes`.
- `docs/` — plano 011.

## Fluxo git

- Branch: `feat/ts-indices-e-nomes-seguros`
- Conventional commits em pt-BR, ex.: `feat(cache): listar índices não-únicos na interface gerada`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: testes que falham

Em `src/domain/types.test.ts` (asserts no nível do módulo, no estilo do arquivo):
- `generateInterface` com `indexes: [{ indexName: "IX_NOME", unique: false, columns: ["NOME"] }, { indexName: "UK_ID", unique: true, columns: ["ID"] }]`
  contém `INDEX: IX_NOME (NOME)` e `UNIQUE: UK_ID (ID)`.
- Tabela `order-items` → o texto contém `export interface OrderItems {`.
- Tabela `2024_sales` → contém `export interface _2024Sales {`.
- Tabela cujo nome não tem nenhum caractere de identificador (ex.: `---`) → contém `export interface Unnamed {`.
- Schema ou tabela contendo `\n` → a **primeira linha** do resultado continua sendo uma
  única linha que começa com `// ` e o texto após o `\n` não aparece como linha própria.
- Índice cujo `indexName` contém `*/` → o resultado não contém `*/` antes de `export interface`,
  exceto o fechamento do próprio bloco JSDoc (conte: exatamente uma ocorrência de `\n */\n`).

Em `src/infrastructure/schema-cache.test.ts`:
- `tableCachePath(dir, "conn", "HR", "a/b")` fica dentro de `dir` (`path.relative(dir, p)` não
  começa com `..`) e termina em `.ts`.
- `tableCachePath(dir, "conn", "..", "x")` e `tableCachePath(dir, "../fora", "HR", "x")` ficam dentro de `dir`.
- `writeTableCache` com tabela `a/b` grava com sucesso e o arquivo existe no caminho devolvido.
- Nomes comuns não mudam: `tableCachePath(dir, "conn", "HR", "EMP")` é igual a `join(dir, "conn", "HR", "EMP.ts")`.

**Verificar**: os dois comandos de teste acima → falham.

### Passo 2: índices não-únicos

Em `generateInterface`, troque o laço de índices por:

```ts
for (const idx of meta.indexes ?? []) {
  doc.push(`${idx.unique ? "UNIQUE" : "INDEX"}: ${safeComment(idx.indexName)} (${idx.columns.map(safeComment).join(", ")})`);
}
```

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: todo texto vindo do banco passa por um escape

- Estenda `safeComment` para também neutralizar separadores de linha Unicode e CR:
  troque a regex de quebra por `/\s*[\r\n\u2028\u2029]+\s*/g`.
- Aplique `safeComment` a **todo** valor vindo do banco dentro de JSDoc em
  `generateInterface`: `c.dataType`, itens de `meta.primaryKey`, `ck.name`, e em cada FK
  (`referencedOwner`, `referencedTable`, `columns`, `referencedColumns`), além de
  `r.to`, `r.confidence` e `r.evidence` das implícitas. Dica: crie um helper local
  `const s = safeComment;` e um `const list = (xs: string[]) => xs.map(s).join(", ");`.
- No header: use `safeComment(schema)` e `safeComment(table)` na linha `// ${schema}.${table}`.
- `toPascalCase`: depois do `join("")`, remova o que não for `[A-Za-z0-9_$]`; se o
  resultado começar com dígito, prefixe `_`; se ficar vazio, devolva `"Unnamed"`.

**Verificar**: `npx tsx --test src/domain/types.test.ts` → `fail 0`.

### Passo 4: segmentos de caminho codificados e contidos

Em `schema-cache.ts`:

```ts
// Identificador do banco vira segmento de caminho: só [\w$#.-] passa cru; o resto vira %XX.
// "." e ".." são codificados inteiros para não subir de diretório.
function seg(s: string): string {
  const enc = s.replace(/[^\w$#.-]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
  return /^\.+$/.test(enc) ? enc.replace(/\./g, "%2E") : enc;
}

export function tableCachePath(cacheDir: string, connectionName: string, owner: string, table: string): string {
  const file = join(cacheDir, seg(connectionName), seg(owner), `${seg(table)}.ts`);
  const rel = relative(cacheDir, file);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`Caminho de cache fora de ${cacheDir}: ${owner}.${table}`);
  return file;
}
```
(importe `relative`, `isAbsolute` e `dirname` de `node:path`). Em `writeTableCache`, troque
o cálculo de `dir` por `dirname(file)` e o de `connectionDir` (usado para o `tsconfig.json`)
por `dirname(dirname(file))`, para que os dois usem os mesmos segmentos codificados.

**Verificar**: `npx tsx --test src/infrastructure/schema-cache.test.ts` → `fail 0`.

### Passo 5: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- 6 asserts novos em `types.test.ts`, 4 testes novos em `schema-cache.test.ts` (Passo 1).
- Todos os asserts e testes existentes dos dois arquivos devem continuar passando.

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`
- [ ] `grep -n "if (idx.unique) doc.push" src/domain/types.ts` não retorna nada
- [ ] `grep -n "relative(cacheDir" src/infrastructure/schema-cache.ts` retorna 1 linha
- [ ] `git status` mostra só os quatro arquivos em escopo
- [ ] Linha do plano 006 atualizada em `plans/README.md`

## Condições de PARADA

- O plano 005 não está aplicado (`grep -n "readCachedImplied" src/infrastructure/schema-cache.ts` vazio).
- Um assert existente de `types.test.ts` que compara o texto gerado passa a falhar por
  causa do escape em nomes comuns (`HR`, `EMP`, `NUMBER`...) — o escape não deve alterar
  nomes sem caracteres especiais.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- O corpo da interface muda (linhas `INDEX:`), então o hash de todo arquivo em cache muda
  uma vez; o primeiro describe de cada tabela regrava o arquivo. Sem ação do usuário.
- A linha `// implied:` (plano 005) carrega JSON já sem quebras de linha; não precisa de `safeComment`.
- Se algum dia o `.ts` passar a incluir tamanho/default de coluna, esses valores também
  vêm do banco e precisam passar por `safeComment`.
- Revisor: procure qualquer `${...}` dentro de `generateInterface` que interpole valor do
  banco sem `safeComment`.
