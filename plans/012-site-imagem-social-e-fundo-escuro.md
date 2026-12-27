# Plano 012: Site tem imagem de compartilhamento e não pisca branco ao carregar

> **Instruções ao executor**: siga passo a passo, rode cada verificação e confirme o
> resultado antes de avançar. Se ocorrer uma condição de PARADA, pare e reporte. Ao
> terminar, atualize a linha deste plano em `plans/README.md`.
>
> **Checagem de drift (rode primeiro)**: `git status --short docs/`. Os arquivos do site
> ainda não estavam commitados quando este plano foi escrito; compare os trechos de
> "Estado atual" com o código antes de editar e trate divergência como PARADA.

## Status

- **Prioridade**: P2
- **Esforço**: S
- **Risco**: LOW
- **Depende de**: nenhum
- **Categoria**: perf / docs (SEO)
- **Planejado em**: commit `fa7fbf1` + site não commitado em `docs/`, 2026-12-27

## Por que importa

O site em `docs/` (GitHub Pages) declara `og:image` apontando para
`assets/og.png`, mas o arquivo não existe: todo link colado em Slack, WhatsApp,
LinkedIn ou X sai sem prévia, e a página foi feita justamente para divulgar o projeto.
Além disso o HTML não declara esquema de cor: em rede lenta o navegador pinta fundo
branco até o CSS chegar e só então vira escuro.

## Estado atual

- `docs/index.html` — página pt-BR. Linhas do `<head>`:
  ```html
  <meta name="theme-color" content="#0d1117">
  ...
  <meta property="og:image" content="https://adaneinstein.github.io/dba-master/assets/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  ```
- `docs/en/index.html` — página em inglês, mesmo `<head>`, mesma URL de `og:image`.
- `docs/assets/` — contém `site.css`, `favicon.svg`, `fonts/`. Não há `og.png`.
- `docs/assets/site.css` — define `color-scheme: dark` em `:root`, mas isso só vale
  depois que o CSS externo carrega.
- Servidor local: `.claude/launch.json` tem a configuração `site`
  (`python3 -m http.server 4173 --directory docs`).

Medição de base (Chrome, viewport 390x844, CPU 4x, Slow 4G, servidor local):
Lighthouse acessibilidade 100, boas práticas 100, SEO 100; LCP 262 ms; CLS 0,00.
Este plano não pode piorar nenhum desses números.

## Comandos

| Propósito | Comando | Esperado |
|---|---|---|
| Servir o site | `python3 -m http.server 4173 --directory docs` | responde em `http://localhost:4173/` |
| Capturar tela | `~/.claude/skills/impeccable/scripts/impeccable shot <url> --viewport 1200x630 --out <dir>` | PNG de 1200x630 |
| Conferir arquivo | `file docs/assets/og.png` | `PNG image data, 1200 x 630` |

## Escopo

**Dentro** (únicos arquivos a alterar ou criar):
- `docs/index.html`
- `docs/en/index.html`
- `docs/assets/og.png` (criar)
- `docs/assets/og-en.png` (criar)

**Fora** (não tocar):
- `docs/assets/site.css` — o visual está aprovado.
- Qualquer `.md` em `docs/` — é a documentação de referência, não o site.
- `src/`, `setup/`, `generator/` — o servidor MCP não faz parte deste plano.

## Passos

### Passo 1: declarar o esquema de cor no HTML

Nos dois arquivos HTML, logo depois da linha `<meta name="theme-color" content="#0d1117">`,
acrescente:

```html
<meta name="color-scheme" content="dark">
```

**Verificar**: `grep -c 'name="color-scheme"' docs/index.html docs/en/index.html` → `1` em cada.

### Passo 2: gerar as imagens de compartilhamento

Com o servidor local no ar, capture a primeira tela de cada idioma em 1200x630 e salve
como `docs/assets/og.png` (de `http://localhost:4173/`) e `docs/assets/og-en.png`
(de `http://localhost:4173/en/`). A captura deve mostrar o título, a frase de apoio e o
bloco de terminal com o comando `npx -y dba-master@latest install` já visível (espere a
animação de digitação terminar, cerca de 1 s).

**Verificar**: `file docs/assets/og.png docs/assets/og-en.png` → ambos `1200 x 630`;
cada arquivo com menos de 300 kB (`ls -la`). Abra as duas imagens e confirme que o
comando aparece inteiro.

### Passo 3: apontar a página em inglês para a imagem em inglês

Em `docs/en/index.html`, troque o valor de `og:image` para
`https://adaneinstein.github.io/dba-master/assets/og-en.png`. A página pt-BR continua
em `assets/og.png`.

**Verificar**: `grep -c 'assets/og-en.png' docs/en/index.html` → `1`;
`grep -c 'assets/og.png' docs/index.html` → `1`.

## Critérios de pronto

- `curl -sI http://localhost:4173/assets/og.png | head -1` → `200`.
- `curl -sI http://localhost:4173/assets/og-en.png | head -1` → `200`.
- Lighthouse (mobile) continua 100 em acessibilidade, boas práticas e SEO.

## Condições de PARADA

- A captura sair com o bloco de terminal vazio: a animação não terminou; não commite a
  imagem, repita com espera maior e reporte se persistir.
- Qualquer imagem passar de 300 kB: reporte em vez de trocar formato por conta própria.

## Manutenção

Se o título, a frase de apoio ou o comando do hero mudarem, as duas imagens ficam
desatualizadas e precisam ser capturadas de novo.

## Considerado e rejeitado nesta auditoria

- **Embutir o CSS no HTML** para tirar a única requisição que bloqueia a renderização:
  ganho de uma ida e volta de rede na primeira visita, ao custo de duas cópias de ~400
  linhas de CSS sem build para mantê-las iguais. Não compensa.
- **Cabeçalhos de cache mais longos**: o GitHub Pages fixa `max-age=600`; não é
  configurável.
- **`sitemap.xml`**: duas páginas que já se referenciam por `hreflang` e link visível.
- **`tabindex` nos blocos `<pre>`**: Chrome e Firefox já tornam focável a região que
  rola; acrescentaria sete paradas de tabulação em desktop, onde nada rola.
- **Fonte de fallback com métricas ajustadas**: CLS medido em 0,00 com as fontes em
  `preload`.
