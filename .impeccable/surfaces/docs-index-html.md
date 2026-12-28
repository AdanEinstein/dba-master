---
version: 1
slug: "docs-index-html"
primary_target: "docs/index.html"
related_targets: ["docs/en/index.html"]
---

# Surface brief: landing page (docs/index.html, docs/en/index.html)

- **Scope:** página única de divulgação no GitHub Pages, pt-BR em `/` e inglês em `/en/`.
- **Mode:** Persuade.
- **Audience:** dev que já usa agente de IA (Claude Code, Cursor, Copilot) contra banco real, muitas vezes legado.
- **Job:** entender em segundos o que é, acreditar que o agente para de chutar schema, copiar `npx -y dba-master@latest install`.
- **Proof:** transcrição sintética (rotulada) de antes/depois; resposta colunar real; `.ts` de cache; guarda read-only. Sem depoimentos ou números inventados.
- **Constraints:** sem hype de IA; sem build; leve; WCAG 2.2 AA; canon escolhido pelo usuário, na prateleira de Supabase, Neon e PlanetScale.

## Direction contract

- **THESIS:** A página padrão de ferramenta de banco para dev, tocada a sério: fundo quase preto, comando de instalação no centro e o banner do instalador como identidade, schema e código como única ilustração. Recusa o brilho neon e a promessa inflada de IA.
- **OWN-WORLD:** Cores do banner do instalador (`setup/banner.ts`): gradiente linear do vermelho `#ff0000` ao azul `#0000ff`, usado no logotipo em blocos, na régua, nos dois botões de instalar e na marca. Neutros quase pretos tingidos de violeta (`#0b0b11`, painéis um degrau acima, costuras de 1px), texto `#ececf4`, secundário `#a6a6b8`, link e foco `#93a0ff`, verde só para sucesso, coral só para erro. Geist para texto, Geist Mono para comando, SQL e JSON. Janelas de código com barra de título e costuras, nunca sombra colorida.
- **STORY:** O visitante lê que o agente passa a enxergar o schema real, vê o agente errar sem a ferramenta e acertar com ela, confere engines, tools e segurança, e copia o comando.
- **FIRST VIEWPORT:** Navegação fina no topo; título centralizado em até três linhas; uma frase de apoio; bloco de terminal de 760px com `npx -y dba-master@latest install` e botão copiar; fileira com os quatro bancos.
- **FORM:** canon (categoria padrão), seed: none (pinned) — "O de sempre: página escura de ferramenta de dev, com terminal no centro", ao lado de "Supabase, Neon, PlanetScale".
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
