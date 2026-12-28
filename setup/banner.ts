// Banner do DBA-Master com animação de entrada, compartilhado pelos 3 fluxos
// da TUI (install/uninstall/configure). Sem dependência: glifos embutidos +
// ANSI truecolor + timers da stdlib.
//
// Sequência da entrada: revela o logo linha a linha → varre uma régua com
// gradiente da esquerda p/ direita → digita a tagline (typewriter, dim).

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ESC = "\x1b[";
const HIDE_CURSOR = `${ESC}?25l`;
const SHOW_CURSOR = `${ESC}?25h`;
const RESET_FG = `${ESC}39m`;
const dim = (s: string) => `${ESC}2m${s}${ESC}22m`;

const REVEAL_DELAY_MS = 40; // por linha do logo
const RULE_DELAY_MS = 6; // por caractere da régua
const TYPE_DELAY_MS = 14; // por caractere da tagline

const TAGLINE = "Introspecção de banco para agentes de IA · Oracle · PostgreSQL · MySQL · SQL Server";

const LOGO = "DBA-MASTER";
const LOGO_ROWS = 6;

// ponytail: só as 9 letras de LOGO, em blocos de 6 linhas. Trocar o texto do
// banner exige desenhar as letras novas aqui.
const GLYPHS: Record<string, readonly string[]> = {
  D: ["██████╗ ", "██╔══██╗", "██║  ██║", "██║  ██║", "██████╔╝", "╚═════╝ "],
  B: ["██████╗ ", "██╔══██╗", "██████╔╝", "██╔══██╗", "██████╔╝", "╚═════╝ "],
  A: [" █████╗ ", "██╔══██╗", "███████║", "██╔══██║", "██║  ██║", "╚═╝  ╚═╝"],
  "-": ["      ", "      ", "█████╗", "╚════╝", "      ", "      "],
  M: ["███╗   ███╗", "████╗ ████║", "██╔████╔██║", "██║╚██╔╝██║", "██║ ╚═╝ ██║", "╚═╝     ╚═╝"],
  S: ["███████╗", "██╔════╝", "███████╗", "╚════██║", "███████║", "╚══════╝"],
  T: ["████████╗", "╚══██╔══╝", "   ██║   ", "   ██║   ", "   ██║   ", "   ╚═╝   "],
  E: ["███████╗", "██╔════╝", "█████╗  ", "██╔══╝  ", "███████╗", "╚══════╝"],
  R: ["██████╗ ", "██╔══██╗", "██████╔╝", "██╔══██╗", "██║  ██║", "╚═╝  ╚═╝"],
};

export interface BannerStyle {
  gradient: [string, string];
}

function toRgb(color: string): [number, number, number] {
  if (color.startsWith("#")) {
    const h = color.replace("#", "");
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const colors: Record<string, [number, number, number]> = {
    red: [255, 0, 0],
    green: [0, 255, 0],
    blue: [0, 0, 255],
    yellow: [255, 255, 0],
    cyan: [0, 255, 255],
    magenta: [255, 0, 255],
    white: [255, 255, 255],
    black: [0, 0, 0],
    gray: [128, 128, 128],
    grey: [128, 128, 128]
  };
  return colors[color.toLowerCase()] || [255, 255, 255];
}

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

/** Sequência ANSI da cor na coluna `i` de `width`, interpolada entre duas cores. */
function gradientAt(i: number, width: number, c0: string, c1: string, snap: (n: number) => number): string {
  const from = toRgb(c0);
  const to = toRgb(c1);
  const t = width <= 1 ? 0 : i / (width - 1);
  const [r, g, b] = from.map((v, k) => snap(v + (to[k] - v) * t));
  return `${ESC}38;2;${r};${g};${b}m`;
}

/** Régua "───" com gradiente interpolado entre duas cores, como array de células. */
function gradientRuleCells(width: number, c0: string, c1: string): string[] {
  return Array.from({ length: width }, (_, i) => `${gradientAt(i, width, c0, c1, Math.round)}─`);
}

/**
 * Logo em blocos com gradiente por coluna: uma string por linha de terminal,
 * com uma linha vazia entre blocos e duas antes e depois. Quando a próxima
 * letra não cabe em `cols`, o logo continua num bloco abaixo.
 */
export function renderLogo(gradient: [string, string], cols: number): string[] {
  const blocks: string[][] = [[]];
  let used = 0;
  for (const ch of LOGO) {
    const w = GLYPHS[ch][0].length + 1; // +1: espaço antes de cada letra
    if (used + w > cols && used > 0) {
      blocks.push([]);
      used = 0;
    }
    blocks[blocks.length - 1].push(ch);
    used += w;
  }

  const rows = blocks.map((letters) =>
    Array.from({ length: LOGO_ROWS }, (_, r) => letters.map((ch) => " " + GLYPHS[ch][r]).join("")),
  );
  // O gradiente cobre o bloco mais largo; blocos menores usam as mesmas colunas.
  const width = Math.max(...rows.map((block) => block[0].length)) - 1;
  const paint = (row: string) =>
    " " +
    [...row.slice(1)]
      .map((c, i) => `${gradientAt(i, width, gradient[0], gradient[1], Math.floor)}${c}${RESET_FG}`)
      .join("");

  const out = ["", ""];
  rows.forEach((block, i) => {
    if (i > 0) out.push("");
    out.push(...block.map(paint));
  });
  out.push("", "");
  return out;
}

/** Renderiza "DBA-MASTER" + régua + tagline. Com TTY, anima; sem TTY, sai de uma vez. */
export async function showBanner(style: BannerStyle): Promise<void> {
  const array = renderLogo(style.gradient, process.stdout.columns || 80);

  const width = Math.max(1, ...array.map((l) => strip(l).length));
  const rule = gradientRuleCells(width, style.gradient[0], style.gradient[1]);
  const pad = " ".repeat(Math.max(0, Math.floor((width - TAGLINE.length) / 2)));

  const out = (s: string) => process.stdout.write(s);

  // Sem terminal interativo (CI, pipe, redirect): tudo de uma vez, sem delays.
  if (!process.stdout.isTTY) {
    out(array.join("\n") + "\n");
    out(rule.join("") + RESET_FG + "\n");
    out(dim(pad + TAGLINE) + "\n");
    return;
  }

  out(HIDE_CURSOR);
  try {
    for (const line of array) {
      out(line + "\n");
      if (line) await sleep(REVEAL_DELAY_MS);
    }
    for (const cell of rule) {
      out(cell);
      await sleep(RULE_DELAY_MS);
    }
    out(RESET_FG + "\n");
    for (const ch of pad + TAGLINE) {
      out(dim(ch));
      await sleep(TYPE_DELAY_MS);
    }
    out("\n");
  } finally {
    out(SHOW_CURSOR); // restaura o cursor mesmo se interrompido
  }
}
