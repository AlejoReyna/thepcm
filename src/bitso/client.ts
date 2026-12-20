import type { Logger } from "../log/logger.js";
import { systemClock, type Clock } from "./clock.js";
import { BitsoApiError, classify } from "./errors.js";
import {
  PRIVATE_LIMIT_PER_MIN,
  PUBLIC_LIMIT_PER_MIN,
  RateLimitGate,
  SlidingWindowLimiter,
} from "./rate-limit.js";
import { authHeader, NonceSource, sign } from "./sign.js";

export interface Credentials {
  key: string;
  secret: string;
}

export interface ClientOptions {
  baseUrl: string;
  logger: Logger;
  /** Devuelve la llave de lectura, o null si no hay. Nunca la de operar. */
  readCredentials?: () => Promise<Credentials | null>;
  clock?: Clock;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  nonceMode?: "v1" | "v2";
}

export type Query = Record<string, string | number | undefined>;

// Defensa extra a la regla "nunca hay retiros": el cliente se niega a llamar a cualquier ruta
// de retiros o de fondeo, aunque alguien la escriba en el código.
const FORBIDDEN_PATH = /withdraw|retir|funding_destination|spei|crypto_withdrawal/i;

// Solo rutas de la API de Bitso, sin "..", sin esquema ni host.
const SAFE_PATH = /^\/api\/v[34]\/[a-z0-9_/]*$/;

/**
 * Cliente de solo lectura. En esta versión solo existe GET: el servidor MCP no tiene forma de
 * mandar un POST, PUT ni DELETE a Bitso.
 */
export class BitsoClient {
  private readonly clock: Clock;
  private readonly fetchImpl: typeof fetch;
  private readonly nonce: NonceSource;
  private readonly publicLimiter: SlidingWindowLimiter;
  private readonly privateLimiter: SlidingWindowLimiter;
  private readonly gate: RateLimitGate;
  private readonly baseUrl: string;

  constructor(private readonly opts: ClientOptions) {
    this.clock = opts.clock ?? systemClock;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.nonce = new NonceSource(opts.nonceMode ?? "v1", () => this.clock.now());
    this.publicLimiter = new SlidingWindowLimiter(PUBLIC_LIMIT_PER_MIN, this.clock);
    this.privateLimiter = new SlidingWindowLimiter(PRIVATE_LIMIT_PER_MIN, this.clock);
    this.gate = new RateLimitGate(this.clock);
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
  }

  /** Milisegundos que faltan para que termine una pausa por límite de llamadas. */
  rateLimitRemainingMs(): number {
    return this.gate.remainingMs();
  }

  publicGet<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>(path, query, false);
  }

  privateGet<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>(path, query, true);
  }

  /**
   * Recorre todas las páginas con `marker`, hasta que una página venga incompleta o se llegue
   * al tope de páginas. `truncated` dice si quedó algo sin leer.
   */
  async paginate<T>(
    path: string,
    query: Query,
    opts: { idOf: (item: T) => string; auth: boolean; pageSize?: number; maxPages?: number },
  ): Promise<{ items: T[]; truncated: boolean }> {
    const pageSize = opts.pageSize ?? 100;
    const maxPages = opts.maxPages ?? 50;
    const items: T[] = [];
    let marker: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const q: Query = { ...query, limit: pageSize, ...(marker ? { marker } : {}) };
      const batch = await this.request<T[]>(path, q, opts.auth);
      if (!Array.isArray(batch)) throw new BitsoApiError("bad_response");
      items.push(...batch);
      if (batch.length < pageSize) return { items, truncated: false };
      const last = batch[batch.length - 1];
      const next = last === undefined ? undefined : opts.idOf(last);
      if (!next || next === marker) return { items, truncated: false };
      marker = next;
    }
    return { items, truncated: true };
  }

  private buildPath(path: string, query?: Query): string {
    if (!SAFE_PATH.test(path) || path.includes("..")) {
      throw new BitsoApiError("forbidden_endpoint");
    }
    if (FORBIDDEN_PATH.test(path)) throw new BitsoApiError("forbidden_endpoint");
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined) params.append(k, String(v));
    }
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
  }

  private async request<T>(path: string, query: Query | undefined, auth: boolean): Promise<T> {
    const requestPath = this.buildPath(path, query);
    const log = this.opts.logger;

    this.gate.check();
    await (auth ? this.privateLimiter : this.publicLimiter).acquire();

    const headers: Record<string, string> = { Accept: "application/json" };
    if (auth) {
      const creds = this.opts.readCredentials ? await this.opts.readCredentials() : null;
      if (!creds) throw new BitsoApiError("no_key");
      log.registerSecret(creds.key);
      log.registerSecret(creds.secret);
      const nonce = this.nonce.next();
      headers.Authorization = authHeader(
        creds.key,
        nonce,
        sign(creds.secret, nonce, "GET", requestPath),
      );
    }

    // Mientras esperaba el limitador o la llave, otra llamada pudo recibir 420/0801 y abrir la
    // pausa de un minuto. Se revisa de nuevo justo antes de salir hacia Bitso.
    this.gate.check();

    const started = this.clock.now();
    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl + requestPath, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000),
      });
    } catch (err) {
      log.warn("bitso request failed", { path, kind: "network", error: err });
      throw new BitsoApiError("network");
    }

    const text = await res.text().catch(() => "");
    let body: { success?: unknown; payload?: unknown; error?: { code?: unknown } } | undefined;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    log.debug("bitso request", { path, status: res.status, ms: this.clock.now() - started });

    const code = body?.error?.code;
    if (res.status === 420 || code === "0801") {
      this.gate.block();
      log.warn("bitso rate limit: pausing one minute", { path, status: res.status });
      throw new BitsoApiError("rate_limited", "0801", res.status, this.gate.remainingMs());
    }
    if (!res.ok || body?.success !== true) {
      if (body === undefined && res.ok)
        throw new BitsoApiError("bad_response", undefined, res.status);
      const err = classify(res.status, code);
      log.warn("bitso error", { path, status: res.status, code: err.code, kind: err.kind });
      throw err;
    }
    return body.payload as T;
  }
}
