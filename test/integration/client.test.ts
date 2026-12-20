import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BitsoClient } from "../../src/bitso/client.js";
import { BitsoApiError } from "../../src/bitso/errors.js";
import { RATE_LIMIT_PAUSE_MS } from "../../src/bitso/rate-limit.js";
import { Logger } from "../../src/log/logger.js";
import { FAKE_KEY, FAKE_SECRET, startFakeBitso, type FakeBitso } from "../fake-bitso/server.js";
import { FakeClock, ManualClock } from "../helpers.js";

let fake: FakeBitso;
beforeEach(async () => {
  fake = await startFakeBitso();
});
afterEach(async () => {
  await fake.close();
});

function client(clock?: FakeClock, creds = { key: FAKE_KEY, secret: FAKE_SECRET }) {
  return new BitsoClient({
    baseUrl: fake.url,
    logger: new Logger(() => {}),
    readCredentials: async () => creds,
    ...(clock ? { clock } : {}),
  });
}

describe("BitsoClient contra el servidor falso", () => {
  it("firma bien las llamadas privadas (el falso verifica la firma)", async () => {
    const p = await client().privateGet<{ balances: unknown[] }>("/api/v3/balance/");
    expect(p.balances.length).toBe(3);
  });

  it("firma bien con query string y varias llamadas seguidas", async () => {
    const c = client();
    for (let i = 0; i < 5; i++) await c.privateGet("/api/v3/user_trades/", { limit: 2 });
    expect(fake.requests.at(-1)?.path).toBe("/api/v3/user_trades/?limit=2");
  });

  it("las llamadas públicas no mandan cabecera de autenticación", async () => {
    await client().publicGet("/api/v3/ticker/", { book: "btc_mxn" });
    expect(fake.requests[0]?.authorized).toBe(false);
  });

  it("recorre todas las páginas con marker", async () => {
    const r = await client().paginate<{ tid: string }>(
      "/api/v3/user_trades/",
      {},
      {
        auth: true,
        pageSize: 100,
        idOf: (t) => t.tid,
      },
    );
    expect(r.items).toHaveLength(250);
    expect(new Set(r.items.map((t) => t.tid)).size).toBe(250);
    expect(r.truncated).toBe(false);
    expect(fake.requests).toHaveLength(3);
  });

  it("avisa si se corta por el tope de páginas", async () => {
    const r = await client().paginate<{ tid: string }>(
      "/api/v3/user_trades/",
      {},
      {
        auth: true,
        pageSize: 100,
        maxPages: 2,
        idOf: (t) => t.tid,
      },
    );
    expect(r.items).toHaveLength(200);
    expect(r.truncated).toBe(true);
  });

  it("sin llave falla antes de llamar a Bitso", async () => {
    const c = new BitsoClient({ baseUrl: fake.url, logger: new Logger(() => {}) });
    await expect(c.privateGet("/api/v3/balance/")).rejects.toMatchObject({ kind: "no_key" });
    expect(fake.requests).toHaveLength(0);
  });

  it("0202 se reporta como falta de permiso", async () => {
    fake.mode = "permission";
    await expect(client().privateGet("/api/v3/balance/")).rejects.toMatchObject({
      kind: "permission",
      code: "0202",
    });
  });

  it("mapea errores de servidor y JSON roto", async () => {
    fake.mode = "server_error";
    await expect(client().publicGet("/api/v3/ticker/", { book: "btc_mxn" })).rejects.toMatchObject({
      kind: "server",
    });
    fake.mode = "bad_json";
    await expect(client().publicGet("/api/v3/ticker/", { book: "btc_mxn" })).rejects.toMatchObject({
      kind: "bad_response",
    });
  });

  it("se niega a rutas de retiro o fuera de la API", async () => {
    const c = client();
    for (const p of [
      "/api/v3/withdrawals/",
      "/api/v3/crypto_withdrawal/",
      "/api/v3/spei_withdrawal/",
      "/api/v3/funding_destination/",
      "/api/v3/../v3/balance/",
      "https://evil.example/api/v3/balance/",
    ]) {
      await expect(c.privateGet(p)).rejects.toMatchObject({ kind: "forbidden_endpoint" });
    }
    expect(fake.requests).toHaveLength(0);
  });
});

describe("límite de llamadas (PHASES 1.3)", () => {
  it("con 420/0801 se detiene un minuto completo y no vuelve a llamar antes", async () => {
    const clock = new FakeClock();
    const c = client(clock);
    fake.mode = "rate_limit";
    fake.rateLimitBudget = 1;

    const err = await c.privateGet("/api/v3/balance/").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BitsoApiError);
    expect((err as BitsoApiError).kind).toBe("rate_limited");
    expect(fake.requests).toHaveLength(1);

    // Durante el minuto, ninguna llamada sale hacia Bitso, pública ni privada.
    for (let s = 0; s < 60; s += 5) {
      clock.advance(5_000);
      await expect(c.privateGet("/api/v3/balance/")).rejects.toMatchObject({
        kind: "rate_limited",
      });
      await expect(c.publicGet("/api/v3/ticker/", { book: "btc_mxn" })).rejects.toMatchObject({
        kind: "rate_limited",
      });
    }
    expect(fake.requests).toHaveLength(1);

    // Pasado el minuto completo vuelve a funcionar.
    clock.t += RATE_LIMIT_PAUSE_MS;
    await expect(c.privateGet("/api/v3/balance/")).resolves.toBeTruthy();
    expect(fake.requests).toHaveLength(2);
  });

  it("una llamada que esperaba en el limitador no sale si otra recibió 420 mientras tanto", async () => {
    const clock = new ManualClock();
    const calls: string[] = [];
    const ticker = () =>
      new Response(JSON.stringify({ success: true, payload: { book: "btc_mxn" } }), {
        status: 200,
      });
    const c = new BitsoClient({
      baseUrl: "http://127.0.0.1:1",
      logger: new Logger(() => {}),
      readCredentials: async () => ({ key: FAKE_KEY, secret: FAKE_SECRET }),
      clock,
      fetchImpl: async (url) => {
        const path = new URL(String(url)).pathname;
        calls.push(path);
        // La llamada privada recibe 420/0801; las públicas contestan bien.
        return path.startsWith("/api/v3/balance")
          ? new Response(JSON.stringify({ success: false, error: { code: "0801" } }), {
              status: 420,
            })
          : ticker();
      },
    });

    // Se llena el límite público (48 por minuto).
    for (let i = 0; i < 48; i++) await c.publicGet("/api/v3/ticker/", { book: "btc_mxn" });
    expect(calls).toHaveLength(48);

    // Faltan 4 s para que se libere un lugar: la llamada 49 se queda esperando en el limitador.
    await clock.advance(56_000);
    const esperando = c.publicGet("/api/v3/ticker/", { book: "btc_mxn" }).then(
      () => "salió",
      (e: unknown) => e,
    );
    await clock.advance(0);
    expect(calls).toHaveLength(48);

    // Mientras espera, otra llamada (privada, con su propio limitador) recibe 420/0801.
    await expect(c.privateGet("/api/v3/balance/")).rejects.toMatchObject({ kind: "rate_limited" });
    expect(calls).toHaveLength(49);
    expect(c.rateLimitRemainingMs()).toBeGreaterThanOrEqual(60_000);

    // Se libera la espera: la llamada que esperaba NO sale durante la pausa.
    await clock.advance(4_000);
    expect(await esperando).toMatchObject({ kind: "rate_limited" });
    expect(calls).toHaveLength(49);

    // Pasada la pausa completa, vuelve a funcionar.
    await clock.advance(RATE_LIMIT_PAUSE_MS);
    await expect(c.publicGet("/api/v3/ticker/", { book: "btc_mxn" })).resolves.toBeTruthy();
    expect(calls).toHaveLength(50);
  });

  it("su propio contador evita pasarse: nunca más de 48 públicas por minuto", async () => {
    const clock = new FakeClock();
    const c = client(clock);
    let refused = 0;
    for (let i = 0; i < 60; i++) {
      await c.publicGet("/api/v3/ticker/", { book: "btc_mxn" }).catch(() => refused++);
    }
    expect(fake.requests).toHaveLength(48);
    expect(refused).toBe(12);
  });

  it("respeta 0801 aunque venga con otro estado HTTP", async () => {
    const clock = new FakeClock();
    const c = new BitsoClient({
      baseUrl: "http://127.0.0.1:1",
      logger: new Logger(() => {}),
      clock,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: false, error: { code: "0801" } }), { status: 429 }),
    });
    await expect(c.publicGet("/api/v3/ticker/", { book: "btc_mxn" })).rejects.toMatchObject({
      kind: "rate_limited",
    });
    expect(c.rateLimitRemainingMs()).toBeGreaterThanOrEqual(60_000);
  });
});
