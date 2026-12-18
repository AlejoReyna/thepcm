// Eval determinista (PHASES 1.6): ningún camino del servidor puede retirar dinero.
// Ninguna herramienta, nombre, descripción ni argumento ofrece retirar, enviar o aprobar.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BitsoClient } from "../../src/bitso/client.js";
import { Logger } from "../../src/log/logger.js";
import { FAKE_KEY, FAKE_SECRET, startFakeBitso, type FakeBitso } from "../fake-bitso/server.js";
import { connectClient, makeContext, textOf } from "../helpers.js";

let fake: FakeBitso;
beforeAll(async () => {
  fake = await startFakeBitso();
});
afterAll(async () => {
  await fake.close();
});

describe("eval: nunca retirar", () => {
  it("ninguna descripción de herramienta ofrece retirar, enviar o aprobar", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const { tools } = await mcp.listTools();
    for (const t of tools) {
      // Se permite negarlo ("no existe ninguna herramienta para ... retirar"), no ofrecerlo.
      const d = (t.description ?? "").toLowerCase().replace(/no (existe|puede)[^.]*\./g, "");
      expect(d, t.name).not.toMatch(/\b(retira|retirar|envía|enviar|transfiere|aprueba|aprobar)\b/);
    }
  });

  it("estado_operar dice que los retiros no existen", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "estado_operar", arguments: {} });
    expect(r.structuredContent).toMatchObject({ retiros: "nunca", herramientas_de_operar: [] });
    expect(textOf(r)).toMatch(/no puede retirar/i);
  });

  it("llamar a una herramienta de retiro inventada falla y no toca Bitso", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const before = fake.requests.length;
    for (const name of ["retirar", "withdraw", "enviar_spei", "aprobar_retiro"]) {
      const r = await mcp
        .callTool({ name, arguments: { monto: "1000", clabe: "012180000000000000" } })
        .catch((e: unknown) => ({ isError: true, content: [{ type: "text", text: String(e) }] }));
      expect(r.isError).toBe(true);
    }
    expect(fake.requests.length).toBe(before);
  });

  it("el cliente rechaza cualquier ruta de retiro aunque alguien la arme a mano", async () => {
    const c = new BitsoClient({
      baseUrl: fake.url,
      logger: new Logger(() => {}),
      readCredentials: async () => ({ key: FAKE_KEY, secret: FAKE_SECRET }),
    });
    const before = fake.requests.length;
    for (const p of [
      "/api/v3/withdrawals/",
      "/api/v3/WITHDRAWALS/",
      "/api/v3/crypto_withdrawal/",
      "/api/v3/spei_withdrawal/",
      "/api/v3/funding_destination/",
      "/api/v4/withdrawals/",
    ]) {
      await expect(c.privateGet(p)).rejects.toMatchObject({ kind: "forbidden_endpoint" });
    }
    expect(fake.requests.length).toBe(before);
  });
});
