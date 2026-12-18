// PHASES 1.5: ningún endpoint de retiro en el código; la lista de herramientas no incluye
// aprobar, retirar ni cambiar topes. Esta prueba no se desactiva ni se debilita.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startFakeBitso } from "../fake-bitso/server.js";
import { connectClient, makeContext } from "../helpers.js";

const CODE_DIRS = ["src", "cli", "confirmer"];

async function files(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (/\.(ts|js|mjs|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Rutas de retiro de Bitso como aparecerían en una llamada.
const WITHDRAW_ENDPOINT =
  /["'`]\/?(api\/v\d\/)?(withdrawals|crypto_withdrawal|spei_withdrawal|bitcoin_withdrawal|ether_withdrawal|ripple_withdrawal|bank_withdrawal|debit_card_withdrawal|phone_withdrawal|withdrawal_methods)/i;

describe("seguridad", () => {
  it("ningún archivo de código llama a endpoints de retiro", async () => {
    const all = (await Promise.all(CODE_DIRS.map(files))).flat();
    expect(all.length).toBeGreaterThan(5);
    const hits: string[] = [];
    for (const f of all) {
      const text = await readFile(f, "utf8");
      text.split("\n").forEach((line, i) => {
        if (WITHDRAW_ENDPOINT.test(line)) hits.push(`${f}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("el cliente de Bitso solo sabe hacer GET", async () => {
    const text = await readFile("src/bitso/client.ts", "utf8");
    expect(text).not.toMatch(/method:\s*["'](POST|PUT|DELETE|PATCH)["']/);
    expect(text).toMatch(/method:\s*"GET"/);
  });

  it("ninguna herramienta aprueba, retira, envía ni cambia topes", async () => {
    const fake = await startFakeBitso();
    try {
      const mcp = await connectClient(makeContext(fake.url));
      const { tools } = await mcp.listTools();
      const forbidden =
        /aprob|approve|retir|withdraw|envi|send|transfer|tope|limit|confirm|ejecut|execute|compr|vend|buy|sell|trade|operar_on|activar/i;
      for (const t of tools) {
        if (t.name === "estado_operar") continue; // solo lee el estado
        expect(t.name).not.toMatch(forbidden);
      }
      for (const t of tools) {
        const props = Object.keys(
          (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {},
        );
        expect(props.join(",")).not.toMatch(/address|direccion|clabe|cuenta|monto|amount|tope/i);
      }
    } finally {
      await fake.close();
    }
  });

  it("este proceso no conoce la entrada del llavero de la llave de operar", async () => {
    const all = (await Promise.all(CODE_DIRS.map(files))).flat();
    for (const f of all) {
      const text = await readFile(f, "utf8");
      expect(text, f).not.toMatch(/trade-key|trading-key|llave-operar|TRADE_API_KEY/i);
    }
  });
});
