import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { hostMatches } from "./ssh-tunnel.js";
import { CommandTunnel } from "./command-tunnel.js";

// Falhas de transporte não podem derrubar o servidor MCP (processo de vida longa).

function hashed(target: string): string {
  const salt = randomBytes(20);
  const hash = createHmac("sha1", salt).update(target).digest("base64");
  return `|1|${salt.toString("base64")}|${hash}`;
}

test("hostMatches: entrada com hash do known_hosts casa host e porta", () => {
  const pattern = hashed("bastion.example.com");
  assert.equal(hostMatches(pattern, "bastion.example.com", 22), true);
  assert.equal(hostMatches(pattern, "outro.example.com", 22), false);
  assert.equal(hostMatches(hashed("[bastion.example.com]:2222"), "bastion.example.com", 2222), true);
});

test("CommandTunnel: binário inexistente rejeita em vez de derrubar o processo", async () => {
  const tunnel = new CommandTunnel({ type: "command", command: "dba-master-binario-inexistente", listenPort: 1 });
  const start = Date.now();
  await assert.rejects(tunnel.open({ host: "x", port: 1 }), /Falha ao iniciar comando de túnel/);
  assert.ok(Date.now() - start < 5000, "a rejeição deve ser imediata, sem esperar o timeout da porta");
});

test("CommandTunnel: comando que sai na hora rejeita", async () => {
  const tunnel = new CommandTunnel({ type: "command", command: process.execPath, args: ["-e", ""], listenPort: 1 });
  await assert.rejects(tunnel.open({ host: "x", port: 1 }), /antes de abrir a porta/);
});
