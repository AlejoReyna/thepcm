import type { Clock } from "./clock.js";
import { BitsoApiError } from "./errors.js";

// Límites publicados por Bitso: 300 llamadas privadas por minuto por cuenta y 60 públicas por
// minuto por IP. Usamos el 80% para dejar margen a otras apps de la persona.
// TODO(verify fase 0): supuesto S6, límites y duración del bloqueo. Ver docs/SUPUESTOS.md.
export const PRIVATE_LIMIT_PER_MIN = 240;
export const PUBLIC_LIMIT_PER_MIN = 48;

// Al pasarse, Bitso bloquea un minuto. Esperamos un minuto completo más un segundo de margen.
export const RATE_LIMIT_PAUSE_MS = 61_000;

/** Ventana deslizante de un minuto, con su propio contador. */
export class SlidingWindowLimiter {
  private stamps: number[] = [];

  constructor(
    private readonly limit: number,
    private readonly clock: Clock,
    private readonly windowMs = 60_000,
    private readonly maxWaitMs = 5_000,
  ) {}

  private prune(now: number): void {
    while (this.stamps.length > 0 && (this.stamps[0] ?? 0) <= now - this.windowMs) {
      this.stamps.shift();
    }
  }

  /**
   * Espera un poco si hace falta; si la espera sería larga, falla sin llamar a Bitso. Después de
   * esperar vuelve a revisar el cupo: si varias llamadas esperaban, solo entran las que caben.
   */
  async acquire(): Promise<void> {
    for (;;) {
      const now = this.clock.now();
      this.prune(now);
      if (this.stamps.length < this.limit) {
        this.stamps.push(now);
        return;
      }
      const wait = (this.stamps[0] ?? now) + this.windowMs - now;
      if (wait > this.maxWaitMs) {
        throw new BitsoApiError("rate_limited", undefined, undefined, wait);
      }
      await this.clock.sleep(wait);
    }
  }

  get used(): number {
    this.prune(this.clock.now());
    return this.stamps.length;
  }
}

/** Pausa compartida: tras un 420/0801 nada sale hacia Bitso hasta que pase el minuto. */
export class RateLimitGate {
  private blockedUntil = 0;

  constructor(private readonly clock: Clock) {}

  block(ms = RATE_LIMIT_PAUSE_MS): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.clock.now() + ms);
  }

  remainingMs(): number {
    return Math.max(0, this.blockedUntil - this.clock.now());
  }

  check(): void {
    const remaining = this.remainingMs();
    if (remaining > 0) throw new BitsoApiError("rate_limited", "0801", 420, remaining);
  }
}
