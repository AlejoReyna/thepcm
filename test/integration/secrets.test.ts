// PHASES 1.2: tras forzar errores de red y de firma, la llave y el secreto no aparecen en
// ningún log, mensaje de error ni salida de herramienta.
import { afterEach, describe, expect, it } from "vitest";
import { FAKE_KEY, FAKE_SECRET, startFakeBitso, type FakeBitso } from "../fake-bitso/server.js";
import { captureLogger, connectClient, makeContext, textOf } from "../helpers.js";

const KEY = "llaveLecturaPrueba0001";
const SECRET = "secretoLecturaPrueba0002XYZ";

let fake: FakeBitso | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

function assertClean(haystack: string) {
  expect(haystack).not.toContain(KEY);
  expect(haystack).not.toContain(SECRET);
  expect(haystack).not.toContain(FAKE_SECRET);
  expect(haystack).not.toMatch(/Bitso [^\s[]+:\d+:[0-9a-f]{64}/);
}

describe("secretos fuera de logs y salidas", () => {
  it("error de firma (la llave no es la que espera Bitso)", async () => {
    fake = await startFakeBitso();
    const { logger, lines } = captureLogger("debug");
    const ctx = makeContext(fake.url, { creds: { key: KEY, secret: SECRET }, logger });
    const mcp = await connectClient(ctx);
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(r.isError).toBe(true);
    assertClean(lines.join("\n") + textOf(r) + JSON.stringify(r));
    expect(lines.length).toBeGreaterThan(0);
  });

  it("firma inválida con la llave correcta y secreto equivocado", async () => {
    fake = await startFakeBitso();
    const { logger, lines } = captureLogger("debug");
    const ctx = makeContext(fake.url, { creds: { key: FAKE_KEY, secret: SECRET }, logger });
    const mcp = await connectClient(ctx);
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(textOf(r)).toContain("autenticación");
    const all = lines.join("\n") + JSON.stringify(r);
    assertClean(all);
    expect(all).not.toContain(FAKE_KEY);
  });

  it("error de red (puerto cerrado)", async () => {
    const { logger, lines } = captureLogger("debug");
    const ctx = makeContext("http://127.0.0.1:9", { creds: { key: KEY, secret: SECRET }, logger });
    const mcp = await connectClient(ctx);
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(textOf(r)).toContain("No se pudo conectar");
    assertClean(lines.join("\n") + JSON.stringify(r));
  });

  it("error de red con un fetch que mete la cabecera en el mensaje", async () => {
    const { logger, lines } = captureLogger("debug");
    const ctx = makeContext("http://127.0.0.1:9", { creds: { key: KEY, secret: SECRET }, logger });
    const { BitsoClient } = await import("../../src/bitso/client.js");
    const client = new BitsoClient({
      baseUrl: "http://127.0.0.1:9",
      logger,
      readCredentials: async () => ({ key: KEY, secret: SECRET }),
      fetchImpl: async (_url, init) => {
        const h = (init?.headers ?? {}) as Record<string, string>;
        throw new Error(`socket hang up; headers=${JSON.stringify(h)}; secret=${SECRET}`);
      },
    });
    const mcp = await connectClient({ ...ctx, client });
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    assertClean(lines.join("\n") + JSON.stringify(r));
  });

  it("errores de servidor, JSON roto y límite de llamadas", async () => {
    fake = await startFakeBitso({ key: KEY, secret: SECRET });
    const { logger, lines } = captureLogger("debug");
    const ctx = makeContext(fake.url, { creds: { key: KEY, secret: SECRET }, logger });
    const mcp = await connectClient(ctx);
    const outputs: string[] = [];
    for (const mode of ["server_error", "bad_json", "permission", "rate_limit"] as const) {
      fake.mode = mode;
      outputs.push(JSON.stringify(await mcp.callTool({ name: "saldo", arguments: {} })));
    }
    assertClean(lines.join("\n") + outputs.join("\n"));
  });
});
