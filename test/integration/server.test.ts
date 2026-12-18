import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_KEY, FAKE_SECRET, startFakeBitso, type FakeBitso } from "../fake-bitso/server.js";
import { connectClient, makeContext, textOf } from "../helpers.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let fake: FakeBitso;
beforeEach(async () => {
  fake = await startFakeBitso();
});
afterEach(async () => {
  await fake.close();
});

describe("servidor MCP", () => {
  it("expone solo saldo, precio y estado_operar", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["estado_operar", "precio", "saldo"]);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(true);
  });

  it("saldo devuelve los saldos distintos de cero", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { saldos: { moneda: string; total: string }[] };
    expect(s.saldos).toEqual([
      { moneda: "mxn", total: "1520.50", disponible: "1500.00", bloqueado: "20.50" },
      { moneda: "btc", total: "0.01250000", disponible: "0.01250000", bloqueado: "0.00000000" },
    ]);
    const all = await mcp.callTool({ name: "saldo", arguments: { incluir_ceros: true } });
    expect((all.structuredContent as { saldos: unknown[] }).saldos).toHaveLength(3);
  });

  it("precio devuelve los números tal como vienen", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "precio", arguments: { libro: "btc_mxn" } });
    expect(r.structuredContent).toMatchObject({ libro: "btc_mxn", ultimo: "1850000.00" });
    expect(textOf(r)).toContain("1850000.00");
  });

  it("precio rechaza un libro mal formado sin llamar a Bitso", async () => {
    const mcp = await connectClient(makeContext(fake.url));
    const r = await mcp.callTool({ name: "precio", arguments: { libro: "BTC/MXN&x=1" } });
    expect(r.isError).toBe(true);
    expect(fake.requests).toHaveLength(0);
  });

  it("PHASES 1.4: arranca y responde sin llave de operar ni llave de lectura", async () => {
    const mcp = await connectClient(makeContext(fake.url, { creds: null }));
    const estado = await mcp.callTool({ name: "estado_operar", arguments: {} });
    expect(estado.structuredContent).toMatchObject({ operar: "apagado", llave_lectura: "falta" });
    const precio = await mcp.callTool({ name: "precio", arguments: { libro: "eth_mxn" } });
    expect(precio.isError).toBeFalsy();
    const saldo = await mcp.callTool({ name: "saldo", arguments: {} });
    expect(saldo.isError).toBe(true);
    expect(textOf(saldo)).toContain("configurar");
  });

  it("PHASES 1.4: el proceso real arranca por stdio sin llave de operar", async () => {
    const dir = await mkdtemp(join(tmpdir(), "srv-"));
    const cfg = join(dir, "config.json");
    await writeFile(cfg, JSON.stringify({ baseUrl: fake.url }));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "cli/index.ts"],
      env: {
        PATH: process.env.PATH ?? "",
        MCP_CRIPTO_CONFIG: cfg,
        MCP_CRIPTO_KEYS_FROM_ENV: "1",
        BITSO_READ_API_KEY: FAKE_KEY,
        BITSO_READ_API_SECRET: FAKE_SECRET,
      },
      stderr: "pipe",
    });
    const client = new Client({ name: "stdio-test", version: "0" });
    await client.connect(transport);
    const r = await client.callTool({ name: "saldo", arguments: {} });
    expect(r.isError).toBeFalsy();
    const e = await client.callTool({ name: "estado_operar", arguments: {} });
    expect(e.structuredContent).toMatchObject({ operar: "apagado", llave_lectura: "configurada" });
    await client.close();
  }, 30_000);

  it("--help dice que no está afiliado a Bitso", async () => {
    const out = await new Promise<string>((resolve) => {
      const p = spawn(process.execPath, ["--import", "tsx", "cli/index.ts", "--help"]);
      let s = "";
      p.stdout.on("data", (d) => (s += d));
      p.on("close", () => resolve(s));
    });
    expect(out).toContain("no está afiliado");
    expect(out).toContain("nunca retira");
  }, 30_000);
});
