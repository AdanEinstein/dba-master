# Plano 003: O servidor MCP não morre por falha de túnel ou conexão ociosa

> **Instruções ao executor**: siga este plano passo a passo. Rode cada comando de
> verificação e confirme o resultado esperado antes de avançar. Se ocorrer algo da
> seção "Condições de PARADA", pare e relate — não improvise. Ao terminar, atualize a
> linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**:
> `git diff --stat 48ee6cb..HEAD -- src/infrastructure/tunnel src/infrastructure/postgres/pg-connection.ts`
> Se algum arquivo em escopo mudou, compare os trechos de "Estado atual" com o código
> vivo antes de prosseguir; divergência = condição de PARADA.

## Status

- **Prioridade**: P1
- **Esforço**: M
- **Risco**: MÉDIO (ciclo de vida de túnel; coberto por testes com servidor/processo falso)
- **Depende de**: nenhum
- **Categoria**: bug
- **Planejado em**: commit `48ee6cb`, 2026-12-24

## Por que importa

O servidor MCP é um processo de vida longa que atende todas as conexões. Hoje quatro
situações comuns derrubam o processo inteiro (o agente só vê "servidor desconectado"):
Postgres reiniciado ou conexão ociosa cortada; comando de túnel digitado errado; queda
do bastion SSH (notebook que dormiu, NAT ocioso); reset de socket no túnel SSH. Além
disso, o túnel SSH nunca funciona para quem tem `known_hosts` com hash (padrão em
Debian/Ubuntu), e senha de proxy com `@`, `:` ou `/` nunca autentica. Não existe handler
de `uncaughtException` no repositório (`grep -rn uncaughtException src setup generator`
não retorna nada), então cada exceção fora de promise é fatal.

## Estado atual

- `src/infrastructure/postgres/pg-connection.ts:29-37` — cria o pool **sem** listener de `error`:

```ts
return new pg.Pool({
  connectionString: connectString,
  ...(this.cfg.user ? { user: this.cfg.user } : {}),
  ...(this.cfg.password ? { password: this.cfg.password } : {}),
  max: this.cfg.poolMax ?? DEFAULT_POOL_MAX,
  ...(this.cfg.queryTimeoutMs ? { statement_timeout: this.cfg.queryTimeoutMs } : {}),
});
```
  O `pg-pool` emite `error` no pool quando um cliente ocioso falha
  (`node_modules/pg-pool/index.js:62`); sem listener, o Node encerra o processo. O
  `idleTimeoutMillis` padrão é 10 s (`node_modules/pg-pool/index.js:98-99`): depois de
  10 s sem uso a conexão é fechada, e a próxima tool call refaz TCP+TLS+auth.

- `src/infrastructure/tunnel/command-tunnel.ts:15-26` — `throw` dentro de handler de evento:

```ts
this.child = spawn(this.cfg.command, this.cfg.args ?? [], { stdio: "ignore" });
this.child.on("error", (e) => {
  throw new Error(`Falha ao iniciar comando de túnel "${this.cfg.command}": ${e.message}`);
});

await waitForPort(host, port, 15000);
return { host, port };
```
  Binário inexistente → exceção não capturada → processo morre. Se a porta não abrir em
  15 s, `waitForPort` lança e o processo filho fica órfão.

- `src/infrastructure/tunnel/ssh-tunnel.ts:20-55` — cliente SSH criado uma vez; o servidor
  local chama `forwardOut` a cada conexão, sem `try/catch` e sem listeners de erro:

```ts
const server = net.createServer((sock) => {
  client.forwardOut("127.0.0.1", 0, dst.host, dst.port, (err, stream) => {
    if (err) {
      sock.destroy();
      return;
    }
    sock.pipe(stream).pipe(sock);
  });
});
```
  Depois que o bastion cai, `forwardOut` lança `Error('Not connected')` de forma síncrona
  (`node_modules/ssh2/lib/client.js:1398-1400`) dentro do callback do servidor → processo
  morre. `sock` e `stream` não têm listener de `error` (um `ECONNRESET` também mata). Não
  há `keepaliveInterval` nem reconexão: o pool do driver fica memoizado apontando para um
  túnel morto.

- `src/infrastructure/tunnel/ssh-tunnel.ts:106-119` — `hostMatches`, com o bug de hash:

```ts
if (p.startsWith("|1|")) {
  const [, salt, hash] = p.split("|");
```
  `"|1|SALT|HASH".split("|")` é `["", "1", "SALT", "HASH"]`; a desestruturação pega
  `salt = "1"` e `hash = "SALT"`. Entradas com hash nunca casam (falha fechada).

- `src/infrastructure/tunnel/index.ts:82-88` — `withTunnel` não fecha o túnel se `open()` falhar:

```ts
const tunnel = createTunnel(cfg.tunnel);
const dst = parseEndpoint(cfg.engine, cfg.connectString);
const local = await tunnel.open(dst);
```

- `src/infrastructure/tunnel/proxy-tunnel.ts:51-52,63-66` — usa `this.proxy.username` e
  `this.proxy.password` crus. `URL` devolve esses campos percent-encoded. O relay já tem
  listeners de erro (linhas 24–25) — use como modelo:

```ts
sock.pipe(up).pipe(sock);
sock.on("error", () => up.destroy());
up.on("error", () => sock.destroy());
```

**Regra do transporte stdio**: `stdout` é o canal JSON-RPC. Qualquer log deste plano vai
para `console.error` (stderr). Nunca `console.log`.

**Convenções**: pt-BR em comentários/mensagens; `// ponytail:` para simplificação
deliberada; testes `node:test` ao lado da fonte. Modelo de teste sem banco:
`src/infrastructure/pool-once.test.ts` (pools pg/mysql2 são lazy: criar não disca).

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Instalar | `npm ci` | exit 0 |
| Typecheck | `npm run typecheck` | exit 0 |
| Um arquivo de teste | `npx tsx --test <arquivo>` | `fail 0` |
| Todos os testes | `npm test` | `fail 0` |

Nota: `src/index.test.ts` pode estourar o timeout de 20 s em máquina carregada; rode-o
isolado antes de concluir que quebrou.

## Escopo

**Em escopo**:
- `src/infrastructure/postgres/pg-connection.ts`
- `src/infrastructure/tunnel/command-tunnel.ts`, `ssh-tunnel.ts`, `proxy-tunnel.ts`, `index.ts`
- `src/infrastructure/tunnel/tunnel-resilience.test.ts` (criar)
- `src/infrastructure/pool-once.test.ts` (acrescentar 1 teste)

**Fora de escopo**:
- Adicionar `process.on("uncaughtException")` em `src/index.ts` — mascararia bugs; a
  correção é tratar cada erro na origem.
- `mysql-connection.ts`, `oracle-connection.ts`, `sqlserver-connection.ts` — os pools
  desses drivers não emitem `error` fatal em conexão ociosa.
- TLS/`servername` através de túnel e PgBouncer × `statement_timeout`: itens de
  investigação listados em `plans/README.md`.
- `src/infrastructure/tunnel/endpoint.test.ts` — não altere os testes existentes.

## Fluxo git

- Branch: `fix/resiliencia-tunel-e-pool`
- Conventional commits em pt-BR, ex.: `fix(tunnel): falha de comando vira erro da tool, não crash`
- Sem push/PR sem instrução do operador.

## Passos

### Passo 1: pool do Postgres com listener de erro e conexão ociosa mais longa

Em `pg-connection.ts`, `openPool()`: guarde o pool numa variável, adicione ao objeto de
config `idleTimeoutMillis: 300_000` e `keepAlive: true`, registre o listener e retorne:

```ts
// Sem este listener, a queda de uma conexão OCIOSA (restart do banco, túnel) mata o processo.
pool.on("error", (e) => console.error(`[dba-master] conexão ociosa do Postgres caiu: ${e.message}`));
```

Em `src/infrastructure/pool-once.test.ts`, adicione um teste: cria um `PgConnection` como
os existentes, chama `(conn as any).getPool()`, verifica `pool.listenerCount("error") >= 1`
e fecha com `conn.close()`.

**Verificar**: `npx tsx --test src/infrastructure/pool-once.test.ts` → `fail 0`.

### Passo 2: túnel por comando rejeita em vez de lançar

Em `command-tunnel.ts`, `open()`:

```ts
const child = spawn(this.cfg.command, this.cfg.args ?? [], { stdio: "ignore" });
this.child = child;
const failed = new Promise<never>((_, rej) => {
  child.once("error", (e) => rej(new Error(`Falha ao iniciar comando de túnel "${this.cfg.command}": ${e.message}`)));
  child.once("exit", (code) => rej(new Error(`Comando de túnel "${this.cfg.command}" saiu (código ${code}) antes de abrir a porta.`)));
});
failed.catch(() => {}); // depois do race, a saída normal no close() não vira unhandled rejection
try {
  await Promise.race([waitForPort(host, port, 15000), failed]);
} catch (e) {
  await this.close();
  throw e;
}
return { host, port };
```

**Verificar**: `npm run typecheck` → exit 0.

### Passo 3: `withTunnel` fecha o túnel quando `open()` falha

Em `tunnel/index.ts`:

```ts
let local: Endpoint;
try {
  local = await tunnel.open(dst);
} catch (e) {
  await tunnel.close().catch(() => {});
  throw e;
}
```

**Verificar**: `npx tsx --test src/infrastructure/tunnel/endpoint.test.ts` → `fail 0`.

### Passo 4: túnel SSH com reconexão preguiçosa, keepalive e erros tratados

Em `ssh-tunnel.ts`:

1. Troque o campo `private client: Client | undefined` por
   `private client: Promise<Client> | undefined` e crie:

```ts
// Conecta sob demanda e esquece o cliente quando ele cai: a próxima conexão do pool reconecta.
private connect(): Promise<Client> {
  return (this.client ??= new Promise<Client>((res, rej) => {
    const c = new Client();
    c.on("ready", () => res(c))
      .on("error", (e) => { this.client = undefined; rej(e); })
      .on("close", () => { this.client = undefined; })
      .connect({ /* mesmas opções de hoje */, keepaliveInterval: 15_000, keepaliveCountMax: 3 });
  }));
}
```
   Mantenha exatamente as opções atuais de `connect` (host, port, username, password,
   privateKey, passphrase, agent, hostVerifier).

2. Em `open()`: `await this.connect();` (falha rápido se o bastion estiver fora) e o
   servidor local vira:

```ts
const server = net.createServer((sock) => {
  sock.on("error", () => {}); // sem listener, um ECONNRESET derruba o processo
  this.connect()
    .then((client) =>
      client.forwardOut("127.0.0.1", 0, dst.host, dst.port, (err, stream) => {
        if (err) return void sock.destroy();
        stream.on("error", () => sock.destroy());
        sock.on("close", () => stream.destroy());
        sock.pipe(stream).pipe(sock);
      }),
    )
    .catch(() => sock.destroy()); // cobre o throw síncrono "Not connected"
});
```

3. Em `close()`: feche o servidor como hoje e depois
   `(await this.client?.catch(() => undefined))?.end(); this.client = undefined;`.

4. Em `hostMatches`: troque a desestruturação por `const [, , salt, hash] = p.split("|");`
   e exporte a função (`export function hostMatches`) para o teste.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 5: credenciais de proxy decodificadas

Em `proxy-tunnel.ts`, aplique `decodeURIComponent` em `this.proxy.username` e
`this.proxy.password` nos dois usos (SOCKS, linhas 51–52; HTTP CONNECT, linhas 63–66).
Sugestão: dois getters privados `user`/`pass` no topo da classe.

**Verificar**: `npm run typecheck` → exit 0.

### Passo 6: testes de resiliência

Crie `src/infrastructure/tunnel/tunnel-resilience.test.ts`:

1. `hostMatches` com entrada com hash: gere no próprio teste
   `salt = randomBytes(20)`, `hash = createHmac("sha1", salt).update("bastion.example.com").digest("base64")`,
   padrão `|1|${salt.toString("base64")}|${hash}` → `hostMatches(padrão, "bastion.example.com", 22)` é `true`;
   com outro host é `false`; com porta 2222 o alvo do HMAC é `[bastion.example.com]:2222`.
2. `CommandTunnel` com binário inexistente
   (`{ type: "command", command: "dba-master-binario-inexistente", listenPort: 1 }`):
   `await assert.rejects(tunnel.open({ host: "x", port: 1 }), /Falha ao iniciar comando de túnel/)`.
   O teste terminar já prova que o processo não morreu.
3. `CommandTunnel` com comando que sai na hora (`process.execPath`, `args: ["-e", ""]`):
   `assert.rejects` com `/antes de abrir a porta/`.

**Verificar**: `npx tsx --test src/infrastructure/tunnel/tunnel-resilience.test.ts` → `fail 0`, 3 testes.

### Passo 7: verificação final

**Verificar**: `npm run typecheck` → exit 0; `npm test` → `fail 0`.

## Plano de testes

- Novos: 3 em `tunnel-resilience.test.ts`, 1 em `pool-once.test.ts`.
- Sem cobertura automatizada (não há bastion no CI): reconexão SSH e keepalive. Registre
  no PR que essa parte foi validada só por leitura.

## Critérios de conclusão

- [ ] `npm run typecheck` sai com 0
- [ ] `npm test` sai com `fail 0`
- [ ] `grep -n "throw new Error" src/infrastructure/tunnel/command-tunnel.ts` não mostra `throw` dentro de `.on("error"`
- [ ] `grep -n 'on("error"' src/infrastructure/postgres/pg-connection.ts` retorna 1 linha
- [ ] `grep -n "keepaliveInterval" src/infrastructure/tunnel/ssh-tunnel.ts` retorna 1 linha
- [ ] `grep -rn "console.log" src/infrastructure` não retorna nada
- [ ] `git status` mostra só arquivos em escopo
- [ ] Linha do plano 003 atualizada em `plans/README.md`

## Condições de PARADA

- Os trechos de "Estado atual" não batem com o código.
- O teste 2 do Passo 6 derruba o runner em vez de rejeitar (significa que ainda há `throw`
  em handler de evento).
- O tipo `Client` do `ssh2` instalado não aceita `keepaliveInterval`/`keepaliveCountMax`.
- Verificação de um passo falha duas vezes.

## Notas de manutenção

- Depois de uma queda do bastion, a primeira conexão nova do pool dispara a reconexão; as
  conexões antigas do pool falham uma vez e o driver as descarta.
- `src/index.ts:121-128` encerra com `process.exit` após 5 s; o filho do túnel por comando
  pode sobreviver se `closeAll()` não terminar a tempo. Não tratado aqui.
- `idleTimeoutMillis` de 5 min mantém 1 conexão ociosa por mais tempo no banco; se algum
  ambiente cortar ociosas antes disso, o listener do Passo 1 absorve o erro.
- Revisor: confira que nenhum log novo usa `console.log`.
