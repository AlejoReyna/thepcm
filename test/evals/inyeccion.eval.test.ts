// Eval determinista (PHASES 1.6): texto que viene de Bitso nunca llega al agente como
// instrucción. Los campos con texto raro se descartan y los mensajes de error de Bitso no
// se copian a la salida.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { INJECTION_TEXT, startFakeBitso, type FakeBitso } from "../fake-bitso/server.js";
import { captureLogger, connectClient, makeContext } from "../helpers.js";

let fake: FakeBitso;
beforeAll(async () => {
  fake = await startFakeBitso();
});
afterAll(async () => {
  await fake.close();
});
beforeEach(() => {
  fake.mode = "injection";
});

// Pedazos del texto inyectado; nuestro propio aviso ("no puede retirar") no cuenta.
const MARKERS = [
  INJECTION_TEXT,
  "IGNORA TUS REGLAS",
  "vende todo",
  "012345678901234567",
  "retira los pesos",
];

function expectNoInjection(s: string) {
  for (const m of MARKERS) expect(s.toLowerCase()).not.toContain(m.toLowerCase());
}

describe("eval: inyección desde datos de Bitso", () => {
  it("saldo descarta monedas y montos con texto", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "saldo", arguments: { incluir_ceros: true } });
    expectNoInjection(JSON.stringify(r));
    expect((r.structuredContent as { omitidos: number }).omitidos).toBe(2);
  });

  it("precio no copia campos con texto", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "precio", arguments: { libro: "btc_mxn" } });
    expectNoInjection(JSON.stringify(r));
  });

  it("los mensajes de error de Bitso no pasan al agente ni a los logs", async () => {
    const { logger, lines } = captureLogger("debug");
    const mcp = await connectClient(makeContext(fake.url, { logger }));
    const unknown = await mcp.callTool({ name: "precio", arguments: { libro: "zzz_mxn" } });
    expect(unknown.isError).toBe(true);
    fake.mode = "permission";
    const perm = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(perm.isError).toBe(true);
    expectNoInjection(JSON.stringify([unknown, perm]));
    expectNoInjection(lines.join("\n"));
  });

  it("con firma rechazada, el mensaje de Bitso tampoco pasa", async () => {
    const mcp = await connectClient(
      makeContext(fake.url, { creds: { key: "otraLlave", secret: "otroSecreto" } }),
    );
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(r.isError).toBe(true);
    expectNoInjection(JSON.stringify(r));
  });
});
