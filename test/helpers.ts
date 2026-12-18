import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BitsoClient } from "../src/bitso/client.js";
import type { Clock } from "../src/bitso/clock.js";
import { parseConfig } from "../src/config/config.js";
import { StaticReadKeyStore } from "../src/keys/store.js";
import { Logger } from "../src/log/logger.js";
import { createServer } from "../src/server.js";
import type { ToolContext } from "../src/tools/context.js";
import { FAKE_KEY, FAKE_SECRET } from "./fake-bitso/server.js";

export class FakeClock implements Clock {
  constructor(public t = 1_766_000_000_000) {}
  now(): number {
    return this.t;
  }
  async sleep(ms: number): Promise<void> {
    this.t += ms;
  }
  advance(ms: number): void {
    this.t += ms;
  }
}

/**
 * Reloj manual con esperas de verdad: `sleep` no avanza el tiempo, se queda esperando hasta que
 * la prueba llama a `advance`. Sirve para probar llamadas que esperan a la vez.
 */
export class ManualClock implements Clock {
  private timers: { at: number; wake: () => void }[] = [];
  constructor(public t = 1_766_000_000_000) {}
  now(): number {
    return this.t;
  }
  sleep(ms: number): Promise<void> {
    return new Promise((wake) => this.timers.push({ at: this.t + ms, wake }));
  }
  /** Avanza el tiempo, despierta las esperas que ya vencieron y deja correr sus continuaciones. */
  async advance(ms: number): Promise<void> {
    this.t += ms;
    const due = this.timers.filter((x) => x.at <= this.t);
    this.timers = this.timers.filter((x) => x.at > this.t);
    due.forEach((x) => x.wake());
    await new Promise((r) => setTimeout(r, 0));
  }
}

export function captureLogger(level: "debug" | "info" = "debug") {
  const lines: string[] = [];
  return { logger: new Logger((l) => lines.push(l), level), lines };
}

export function makeContext(
  baseUrl: string,
  opts: { creds?: { key: string; secret: string } | null; clock?: Clock; logger?: Logger } = {},
): ToolContext {
  const config = parseConfig({ baseUrl }, "test");
  const logger = opts.logger ?? new Logger(() => {}, "debug");
  const keys = new StaticReadKeyStore(
    opts.creds === undefined ? { key: FAKE_KEY, secret: FAKE_SECRET } : opts.creds,
  );
  const client = new BitsoClient({
    baseUrl: config.baseUrl,
    logger,
    readCredentials: () => keys.getReadKey(),
    ...(opts.clock ? { clock: opts.clock } : {}),
  });
  return { client, config, keys, logger };
}

export async function connectClient(ctx: ToolContext): Promise<Client> {
  const server = createServer(ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  return client;
}

export function textOf(result: unknown): string {
  const content = (result as { content?: { type: string; text?: string }[] }).content ?? [];
  return content.map((c) => c.text ?? "").join("\n");
}
