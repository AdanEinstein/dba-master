---
name: dba-master
description: Página escura de ferramenta de banco para dev, com o comando de instalação no centro e schema e código como única ilustração.
colors:
  bg: "#0d1117"
  panel: "#12171e"
  panel-2: "#171d25"
  seam: "#232a33"
  seam-strong: "#343d49"
  fg: "#e6edf3"
  muted: "#9da7b3"
  dim: "#7f8a96"
  green: "#3fb950"
  green-hi: "#56d364"
  on-green: "#04160a"
  blue: "#58a6ff"
  red: "#ff7b72"
  amber: "#e3b341"
  violet: "#d2a8ff"
  sky: "#a5d6ff"
typography:
  display:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.375rem, 1.35rem + 4.6vw, 4.375rem)"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.036em"
  headline:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "clamp(1.75rem, 1.2rem + 2.2vw, 2.625rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.028em"
  title:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.012em"
  lead:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "clamp(1.0625rem, 1rem + 0.45vw, 1.3125rem)"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
  mono:
    fontFamily: "Geist Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, Liberation Mono, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.75
rounded:
  focus: "4px"
  code: "5px"
  control: "6px"
  btn: "7px"
  win: "10px"
  pill: "999px"
spacing:
  gutter: "1.25rem"
  row: "1.5rem"
  head-gap: "clamp(2rem, 4vw, 3.25rem)"
  col-gap: "clamp(1.5rem, 5vw, 4.5rem)"
  section: "clamp(4rem, 9vw, 7rem)"
  wrap: "70rem"
components:
  top:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    height: "3.75rem"
  btn:
    backgroundColor: "{colors.green}"
    textColor: "{colors.on-green}"
    rounded: "{rounded.btn}"
    padding: "0.4rem 0.9rem"
    height: "2.25rem"
  btn-hover:
    backgroundColor: "{colors.green-hi}"
  win:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.fg}"
    rounded: "{rounded.win}"
  bar:
    textColor: "{colors.dim}"
    typography: "{typography.mono}"
    height: "2.25rem"
    padding: "0 0.875rem"
  cmd:
    textColor: "{colors.fg}"
    typography: "{typography.mono}"
    padding: "0.875rem 0.875rem 0.875rem 1.25rem"
  copy:
    textColor: "{colors.blue}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0.35rem 0.75rem"
    height: "2.25rem"
    width: "4.75rem"
  copy-done:
    textColor: "{colors.green}"
  copy-hero:
    backgroundColor: "{colors.green}"
    textColor: "{colors.on-green}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1.1rem"
    height: "2.75rem"
    width: "6rem"
  copy-hero-hover:
    backgroundColor: "{colors.green-hi}"
  copy-hero-done:
    backgroundColor: "{colors.green-hi}"
  bar-say:
    textColor: "{colors.dim}"
    typography: "{typography.label}"
  engine-pill:
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "0.4rem 1.05rem"
  inline-code:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.fg}"
    rounded: "{rounded.code}"
    padding: "0.1em 0.38em"
  cells-cell:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    padding: "1.5rem 1.375rem 1.625rem"
---

# Design System: dba-master

## Overview

**Creative North Star: "O de sempre, tocado a sério"**

O sistema é o canon da categoria, escolhido de propósito: a página escura de ferramenta de banco para dev, na mesma prateleira de Supabase, Neon e PlanetScale. Fundo grafite azulado, um comando de instalação dentro de uma janela de terminal no centro, e nada além de schema, SQL e JSON como ilustração. A diferença não está na forma, está na disciplina: nenhum brilho, nenhuma promessa inflada, nenhuma decoração que não seja saída real da ferramenta.

A profundidade vem de costuras, não de sombras. Superfícies sobem um degrau de luminosidade por vez (`--bg`, `--panel`, `--panel-2`) e são separadas por linhas de 1px (`--seam`, `--seam-strong`). A cor é escassa e tem função: verde para ação e sucesso, azul para link e controle secundário, vermelho para erro e nada mais. Dentro das janelas de código vale a paleta de sintaxe (violeta, azul-claro, âmbar), e só ali.

O sistema recusa o que a categoria costuma exagerar: glow neon, texto em gradiente, sombra colorida, cards flutuantes, ícones decorativos por recurso e o vocabulário de hype de IA.

**Key Characteristics:**
- Tema único escuro (`color-scheme: dark`), sem variante clara.
- Costuras de 1px no lugar de sombra e de card.
- Duas famílias: Geist para texto e rótulo, Geist Mono só para o que se digita ou sai de uma máquina.
- Código real como única imagem da página.
- Um único momento de movimento: o comando do hero sendo digitado.
- Estático, sem build, fontes self-hosted em subset latin.

## Colors

Grafite azulado com um verde de terminal como única cor de ação; todo o resto é neutro ou sintaxe.

### Primary
- **Verde de terminal** (`green`, `--green`): ação de instalar (`.btn` do topo e `.hero .copy`), prompt `$` do comando, estado de sucesso (`.ok`, `.copy.done`, ponto `.bar i.good`), marca no topo e `caret-color`.
- **Verde realçado** (`green-hi`, `--green-hi`): hover do `.btn`; hover e estado `.done` do `.hero .copy`.
- **Tinta sobre verde** (`on-green`, literal `#04160a`): texto do `.btn` e do `.hero .copy`. Não é custom property no CSS; é o único par de texto escuro do sistema.

### Secondary
- **Azul de link** (`blue`, `--blue`): links no corpo, texto e borda de hover do `.copy`, anel de foco (`outline: 2px solid`). Nunca fundo cheio; aparece em 8% e 15% de alfa no hover e no active do `.copy`.

### Tertiary
- **Vermelho** (`red`, `--red`): só erro. Texto da linha de erro (`.err`), que ganha um fundo do mesmo vermelho a 12% (`#ff7b721f`), e o ponto `.bar i.bad`.
- **Âmbar** (`amber`, `--amber`): aviso e confiança média (`.warn`).
- **Violeta** (`violet`, `--violet`): palavra-chave de SQL/TS (`.k`).
- **Azul-claro** (`sky`, `--sky`): string e tipo (`.s`), nome de função e de tool (`.f`).

### Neutral
- **Grafite** (`bg`, `--bg`): fundo da página, da barra do topo e das células de `.cells`.
- **Painel** (`panel`, `--panel`): fundo da janela `.win`.
- **Painel 2** (`panel-2`, `--panel-2`): fundo do código inline.
- **Costura** (`seam`, `--seam`): toda linha divisória de 1px (seções, linhas de tabela, `.feat`, `details`, borda do código inline, fundo-grade de `.cells`).
- **Costura forte** (`seam-strong`, `--seam-strong`): borda de objeto (`.win`, `.copy`, pílulas `.engines li`), pontos neutros da `.bar`, cor da scrollbar.
- **Texto** (`fg`, `--fg`): títulos, texto de código, citação `.ask blockquote`.
- **Secundário** (`muted`, `--muted`): parágrafos de apoio, navegação, células de tabela.
- **Terciário** (`dim`, `--dim`): legendas (`.note`), rótulo da `.bar`, cabeçalho de tabela, comentário de código (`.c`, `.who`), rodapé.

### Named Rules
**The Verde Faz, Azul Leva Rule.** Verde é o que executa ou deu certo; azul é o que navega ou copia. Fundo cheio é sempre verde e fica reservado à ação de instalar (o `.btn` do topo e o `.copy` do hero); azul nunca vira fundo sólido.

**The Sintaxe Fica na Janela Rule.** `--violet`, `--sky` e `--amber` só aparecem dentro de `.win`; fora dela não existem.

**The Vermelho é Erro Rule.** `--red` nunca é sintaxe nem ênfase. Aparece só onde algo falhou: a linha `.err` e o ponto `bad` da `.bar`.

**The Três Cinzas Rule.** Texto tem três níveis e só três: `--fg` para o que se lê primeiro, `--muted` para apoio, `--dim` para legenda e metadado. `--dim` não desce de 0.75rem nem carrega informação essencial.

## Typography

**Display Font:** Geist (variável 400 a 700, com fallback `system-ui`)
**Body Font:** Geist
**Label/Mono Font:** Geist Mono 400 (com fallback `ui-monospace`)

**Character:** uma sans neutra de produto com tracking negativo nos títulos e uma mono da mesma família para comando, SQL, JSON, nome de arquivo e marca. O contraste de hierarquia vem de tamanho e de cor, com dois pesos de título (600) e de texto (400); 500 aparece só em rótulo e pergunta do FAQ. A mono existe em um peso só: `code, pre` fixam `font-weight: 400` e `font-synthesis: none`, para o navegador não fabricar negrito dentro de um título.

### Hierarchy
- **Display** (600, `clamp(2.375rem, 1.35rem + 4.6vw, 4.375rem)`, 1.04, -0.036em): só o `h1` do hero, centralizado, `max-width: 15em`, `text-wrap: balance`.
- **Headline** (600, `clamp(1.75rem, 1.2rem + 2.2vw, 2.625rem)`, 1.1, -0.028em): `h2` de seção. Em `.split`, reduz para `clamp(1.5rem, 1.2rem + 1.2vw, 2rem)`.
- **Title** (600, 1.1875rem, 1.3, -0.012em): `h3`. Em `.feat`, sobe para 1.375rem com -0.018em.
- **Lead** (400, `clamp(1.0625rem, 1rem + 0.45vw, 1.3125rem)`, 1.5): frase de apoio do hero, `max-width: 37em`. O apoio de seção (`.head p`) usa 1.125rem fixo, `max-width: 38rem`.
- **Body** (400, 1rem, 1.6): texto corrido; medida limitada a 38 a 44rem. Texto denso de célula e passo usa 0.9375rem.
- **Label** (500, 0.8125rem): cabeçalho de tabela, botão `.copy`, legenda de demonstração (`.bar.say`) e troca de idioma (`.lang`, com `letter-spacing: 0.02em`). O `.copy` do hero sobe para 600 0.9375rem. Pílulas de engine usam 400 0.875rem; legenda `.note`, 0.875rem em `--dim`.
- **Mono** (400, 0.8125rem, 1.75): blocos `pre` e linha de comando. Rótulo de arquivo ou tool na `.bar` em 0.75rem; marca em 1.0625rem; comando do hero em `clamp(0.8125rem, 0.6rem + 1.05vw, 1.3125rem)`; código inline em 0.875em. Abaixo de 48rem o `pre` desce para 0.75rem.

### Named Rules
**The Digitável é Mono Rule.** Geist Mono é só para o que o visitante digita, copia ou vê sair de uma máquina: comando, identificador, caminho de arquivo, nome de tool e a própria marca `dba-master`, sempre com `font-variant-ligatures: none`. Rótulo de interface não é digitável e vai em sans: nome de banco nas pílulas, troca de idioma, legenda de demonstração. Prosa nunca vai em mono.

## Layout

Coluna única centralizada: `.wrap` com `width: min(100% - 2.5rem, 70rem)`. O hero é o único bloco centralizado; todas as outras seções alinham à esquerda, com o cabeçalho `.head` limitado a 44rem.

- **Ritmo vertical:** cada `section` tem `padding-block: clamp(4rem, 9vw, 7rem)` e começa com uma costura no topo. O espaço entre `.head` e o conteúdo é `clamp(2rem, 4vw, 3.25rem)`.
- **Grades assimétricas:** texto e prova lado a lado em `5fr / 7fr` (`.feat`) ou `4fr / 8fr` (`.steps li`, `.qa`), com `gap: clamp(1.5rem, 5vw, 4.5rem)`. Pares iguais (`.duo`, `.split`) usam duas colunas `1fr`.
- **Espaços recorrentes:** 1.25rem (gutter lateral, gap de `.duo` e da barra do topo), 1.5rem (linha de passo, gap de navegação), 1rem (gap interno do `.cmd`).
- **Âncoras:** barra do topo fixa de 3.75rem; `scroll-padding-top: 5rem`.
- **Breakpoints:** 62rem (some a navegação do topo; `.cells` vai para 2 colunas), 48rem (todas as grades de duas colunas viram uma; `.tbl` vira blocos empilhados com o `thead` escondido só visualmente; `.win pre` passa a 0.75rem, `padding: 1rem` e quebra linha com `pre-wrap` e `overflow-wrap: anywhere` em vez de rolar), 30rem (`.cells` em 1 coluna; `.cmd` empilha comando e botão).
- **Alvos de toque:** links utilitários do topo e `.copy` do hero com `min-height: 2.75rem`; `.btn` e os demais `.copy` com `min-height: 2.25rem`.

## Elevation & Depth

Plano, com camadas tonais. A hierarquia de superfície é feita por um degrau de luminosidade (`--bg` para `--panel` para `--panel-2`) e por costuras de 1px. Não há sombra em card, botão, tabela ou barra do topo; a barra fixa se separa do conteúdo só por `border-bottom`.

**Shadow Vocabulary**
- `0 28px 56px -28px #000c`: uma única ocorrência, na janela do hero (`.hero .win`). Preta, neutra, espalhada para baixo; serve para assentar o terminal sobre a malha de pontos.

O hero carrega a única textura do sistema: malha de pontos de 28px (`#8b98a83d`, 1px) com máscara radial que a dissolve antes das bordas.

### Named Rules
**The Costura, Não Sombra Rule.** Separação é uma linha de 1px em `--seam`; objeto é uma borda de 1px em `--seam-strong`. Sombra existe uma vez, é preta e fica no terminal do hero. Sombra colorida e glow não existem.

**The Grade de Costura Rule.** Um conjunto de células se desenha com `gap: 1px` sobre um contêiner de fundo `--seam`, cada célula com fundo `--bg` (`.cells`). As linhas são o que sobra, não bordas somadas.

## Shapes

Raios pequenos e contidos, crescendo com o tamanho do objeto: 4px no anel de foco, 5px no código inline, 6px nos controles (`.copy`, `.skip`), 7px no `.btn`, 10px nas janelas e na grade `.cells`. O único formato totalmente redondo é a pílula de engine (999px) e os pontos de 0.625rem da `.bar`.

Toda borda tem 1px. Janelas recortam o conteúdo (`overflow: hidden`) para que as costuras internas encostem na borda arredondada.

## Components

### Top bar (`.top`)
Fina e sem peso. Fixa no topo, 3.75rem de altura, fundo `--bg` opaco e `border-bottom` em `--seam`. Marca em Geist Mono 1.0625rem com o cilindro em traço verde; navegação em 0.9375rem `--muted` que vai a `--fg` no hover (0.15s); bloco `.util` separado por uma costura vertical, com troca de idioma em sans 500 0.8125rem, link do GitHub e o `.btn`.

### Button (`.btn`)
O atalho para a instalação, na barra do topo. Fundo `--green`, texto `#04160a` em 600 0.9375rem, raio 7px, `padding: 0.4rem 0.9rem`, `min-height: 2.25rem`. Hover: fundo `--green-hi` em 0.15s. Foco: anel global azul de 2px com `outline-offset: 3px`.

### Code window (`.win` com `.bar`)
O componente-assinatura. Painel `--panel` com borda `--seam-strong`, raio 10px, alinhado à esquerda mesmo dentro do hero centralizado. A `.bar` opcional tem 2.25rem, costura inferior e rótulo em `--dim`, em três variantes: terminal do hero (três pontos neutros em `--seam-strong` e `bash`); arquivo ou tool (só o rótulo em mono 0.75rem, sem ponto); e legenda de demonstração `.bar.say` (um ponto de estado `bad` em `--red` ou `good` em `--green`, com a frase em sans 500 0.8125rem). Ponto sem significado não entra. Corpo em `pre` (0.8125rem, 1.75, `padding: 1.125rem 1.375rem 1.25rem`, rolagem horizontal fina; abaixo de 48rem, 0.75rem com quebra de linha); dois `pre` seguidos são divididos por costura. Sintaxe pelas classes `.k` (violeta), `.s` e `.f` (azul-claro), `.c` e `.who` (`--dim`), `.ok` (verde), `.warn` (âmbar). A linha de erro `.err` é um `inline-block` em `--red` sobre `#ff7b721f`, raio 4px, `padding: 0.05em 0.5em` e margem lateral negativa de 0.5em para o texto continuar alinhado à coluna.

### Command row (`.cmd` + `.copy`)
Uma linha, um comando, um botão. Flex com `gap: 1rem`; o `code` ocupa o espaço, não quebra linha e rola sem scrollbar. `code.sh` ganha o prompt `$ ` em verde por `::before` (fora do texto copiado). Linhas empilhadas na mesma janela são separadas por costura. No hero, o `.copy` é a ação primária da página: fundo e borda `--green`, texto `#04160a` em 600 0.9375rem, `min-width: 6rem`, `min-height: 2.75rem`, `padding: 0.5rem 1.1rem`; hover e `.done` em `--green-hi`. Nos passos de instalação (`.steps`) o `.copy` é contornado: borda `--seam-strong`, texto `--blue` 500 0.8125rem, raio 6px, `min-width: 4.75rem` para o rótulo não fazer a linha pular. Hover: borda azul e fundo `#58a6ff14`. Active: `#58a6ff26`. Feito (`.done`, 1,6s): borda e texto `--green`, rótulo "Copiado", anunciado por `aria-live="polite"`. Sem permissão de clipboard, o comando é selecionado para cópia manual. Abaixo de 30rem, comando e botão empilham e o botão ocupa a largura.

### Engine pills (`.engines li`)
Fileira centralizada de rótulos, não de controles: borda `--seam-strong`, raio 999px, sans 400 0.875rem `--muted`, `padding: 0.4rem 1.05rem`. Sem hover, sem ícone de fabricante.

### Feature row (`.feat`)
Afirmação à esquerda, prova à direita. Grade `5fr / 7fr`, costura no topo, `padding-block: clamp(2rem, 4.5vw, 3.25rem)`. Coluna de texto com `h3` 1.375rem e parágrafo `--muted`; a ressalva honesta vai em `p.note` (`--dim`). A coluna de prova é sempre uma `.win` com saída real.

### Seam grid (`.cells`)
Quatro células (duas abaixo de 62rem, uma abaixo de 30rem) para recursos que não precisam de prova em código. Contêiner com borda e fundo `--seam`, raio 10px, `gap: 1px`; células em `--bg` com `padding: 1.5rem 1.375rem 1.625rem`, `h3` e parágrafo 0.9375rem `--muted`. Sem ícone, sem hover.

### Table (`.tbl`)
Tabela de referência sem moldura. Só costuras horizontais; cabeçalho em 0.8125rem 500 `--dim`; primeira coluna (`tbody th`) em 600 com 13.5rem; células em `--muted`. Listas de tools usam código inline com `line-height: 2.1` (`.tools`). Abaixo de 48rem cada linha vira um bloco empilhado.

### Inline code
Identificador dentro de prosa: 0.875em, fundo `--panel-2`, borda `--seam`, raio 5px, `padding: 0.1em 0.38em`, sempre em peso 400. O chip não quebra no meio (`white-space: nowrap`); um comando longo demais para caber em uma linha de prosa leva `code.long`, que quebra em qualquer ponto e repete borda e fundo em cada linha (`box-decoration-break: clone`).

### Steps (`.steps`) e pedido (`.ask`)
Lista de instalação em `4fr / 8fr`: título e uma linha de contexto à esquerda, janela com `.cmd` à direita, costura entre passos. O fecho `.ask` traz uma frase de exemplo em `blockquote` (`clamp(1.25rem, 1rem + 1vw, 1.625rem)`, `--fg`), sem aspas decorativas nem barra lateral.

### FAQ (`details`)
Lista de costuras. `summary` em 1.0625rem 500, `padding-block: 1.125rem`, com um sinal de mais desenhado por dois gradientes de 1.5px em `--muted`; ao abrir, gira 90deg e perde o traço horizontal (0.25s, `--ease`). Hover do `summary`: texto a branco puro. Resposta em `--muted`, `max-width: 42rem`.

### Motion
Um momento, uma vez. O comando do hero fica dentro de um `span.typed` que cresce de `max-width: 0` a `32ch` em `0.8s steps(32, end)` com atraso de 0.15s e `backwards` (um passo e um `ch` por caractere de `npx -y dba-master@latest install`; o cursor anda junto com o texto), seguido de um cursor em bloco que pisca quatro vezes (`1.1s steps(1, end)`, cerca de 4,4 s) e fica parado, para não passar dos 5 s do WCAG 2.2.2. Tudo mais são transições de estado de 0.15s em cor, fundo e borda, e o giro do FAQ com `--ease` (`cubic-bezier(0.16, 1, 0.3, 1)`). As animações só existem dentro de `prefers-reduced-motion: no-preference`; em `reduce`, o comando já aparece inteiro, o cursor fica parado, a rolagem suave desliga e toda transição é removida.

### Named Rules
**The Janela Mostra Saída Real Rule.** Uma `.win` só contém o que a ferramenta ou o terminal produziria: comando, SQL, JSON, arquivo de configuração. Exemplo fictício é rotulado como tal em `.note`. Nunca um número de vitrine nem um depoimento.

**The Um Movimento Rule.** A página tem uma animação de entrada, a do comando do hero. Seções não entram com fade, nada se move com a rolagem.

## Do's and Don'ts

### Do:
- **Do** separar com costura de 1px (`--seam`) e contornar objeto com `--seam-strong`.
- **Do** reservar o fundo cheio verde à ação de instalar (`.btn` do topo e `.hero .copy`); as demais ações são contornadas em azul (`.copy`).
- **Do** usar Geist Mono para todo comando, identificador, caminho e para a marca `dba-master`, em minúsculas e com hífen; rótulo de interface vai em Geist sans.
- **Do** pôr na `.bar` só ponto que informa estado (`bad`, `good`) ou os três pontos do terminal do hero.
- **Do** provar cada afirmação com uma `.win` de saída real e rotular exemplo fictício em `.note`.
- **Do** escrever a ressalva técnica ao lado da promessa (`p.note` em `--dim`), como na guarda read-only.
- **Do** manter texto de apoio em `--muted` e legenda em `--dim`; ambos passam AA sobre `--bg` e `--panel`.
- **Do** colocar toda animação dentro de `prefers-reduced-motion: no-preference` e manter o anel de foco azul de 2px com `outline-offset: 3px`.
- **Do** espelhar qualquer mudança em `docs/index.html` e `docs/en/index.html`; as duas páginas compartilham `site.css`.

### Don't:
- **Don't** usar glow neon, sombra colorida ou `box-shadow` fora da janela do hero.
- **Don't** usar texto em gradiente, fundo em gradiente decorativo ou vidro fosco.
- **Don't** usar vocabulário de hype de IA ("revolucionário", "mágico", "10x") nem promessa sem evidência no README.
- **Don't** inventar depoimento, logo de cliente, benchmark ou número de uso.
- **Don't** usar `--violet`, `--sky` ou `--amber` fora de uma `.win`, nem `--red` para algo que não seja erro, sintaxe incluída.
- **Don't** pôr nome de banco, rótulo de navegação ou legenda em mono, nem deixar o navegador sintetizar negrito em `code`.
- **Don't** transformar `.cells`, `.feat` ou linhas de tabela em cards com sombra, hover de elevação ou ícone decorativo.
- **Don't** adicionar animação de entrada por seção, parallax ou efeito de rolagem.
- **Don't** criar tema claro nem carregar fonte, script ou imagem de terceiros; a página é estática, sem build e self-hosted.
- **Don't** vender a guarda read-only como fronteira dura.
