import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { renderLogo } from "./banner.js";

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
const sha = (lines: string[]) => createHash("sha256").update(lines.join("\n")).digest("hex");

// Os hashes são da saída do cfonts 3.3.1 (font "block", transitionGradient), que este
// módulo substituiu: o banner tem de continuar idêntico byte a byte.
test("renderLogo reproduz o banner que o cfonts gerava", () => {
  assert.equal(sha(renderLogo(["red", "blue"], 80)), "53fb41529e7f5fcd238bca395e810cde793255ebd774bf84fab8c282ba522582");
  assert.equal(sha(renderLogo(["red", "blue"], 200)), "e42c3bbf8ad67bbdbe0b848532451c9f33ddcb7abbcd953b14cbad4400e17f0a");
  assert.equal(sha(renderLogo(["red", "magenta"], 80)), "a2706f207beebe71c82d9f969aaf217ee7778527d47593b0a0f88848758ce1e4");
});

test("renderLogo quebra entre letras e pinta do vermelho ao azul", () => {
  const wide = renderLogo(["red", "blue"], 200).filter(Boolean);
  assert.equal(wide.length, 6);
  assert.equal(strip(wide[0]), " ██████╗  ██████╗   █████╗         ███╗   ███╗  █████╗  ███████╗ ████████╗ ███████╗ ██████╗ ");
  assert.ok(wide[0].startsWith(" \x1b[38;2;255;0;0m█"));
  assert.ok(wide[0].endsWith("\x1b[38;2;0;0;255m \x1b[39m"));

  // 80 colunas: "DBA-MAST" em cima, "ER" embaixo, nenhuma linha passa da largura.
  const narrow = renderLogo(["red", "blue"], 80).filter(Boolean);
  assert.equal(narrow.length, 12);
  assert.equal(strip(narrow[6]), " ███████╗ ██████╗ ");
  assert.ok(narrow.every((l) => strip(l).length <= 80));
});
