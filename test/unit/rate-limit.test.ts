import { describe, expect, it } from "vitest";
import { BitsoApiError } from "../../src/bitso/errors.js";
import {
  RATE_LIMIT_PAUSE_MS,
  RateLimitGate,
  SlidingWindowLimiter,
} from "../../src/bitso/rate-limit.js";
import { FakeClock } from "../helpers.js";

describe("SlidingWindowLimiter", () => {
  it("deja pasar hasta el límite y luego falla sin esperar de más", async () => {
    const clock = new FakeClock();
    const l = new SlidingWindowLimiter(3, clock);
    await l.acquire();
    await l.acquire();
    await l.acquire();
    await expect(l.acquire()).rejects.toMatchObject({ kind: "rate_limited" });
    expect(l.used).toBe(3);
  });
  it("espera un poco cuando la ventana está por liberarse", async () => {
    const clock = new FakeClock();
    const l = new SlidingWindowLimiter(2, clock);
    await l.acquire();
    clock.advance(57_000);
    await l.acquire();
    const before = clock.now();
    await l.acquire(); // la primera sale de la ventana en 3 s
    expect(clock.now() - before).toBe(3_000);
  });
});

describe("RateLimitGate", () => {
  it("bloquea un minuto completo y luego suelta", () => {
    const clock = new FakeClock();
    const g = new RateLimitGate(clock);
    g.block();
    expect(() => g.check()).toThrow(BitsoApiError);
    clock.advance(RATE_LIMIT_PAUSE_MS - 1);
    expect(() => g.check()).toThrow(BitsoApiError);
    clock.advance(1);
    expect(() => g.check()).not.toThrow();
    expect(RATE_LIMIT_PAUSE_MS).toBeGreaterThanOrEqual(60_000);
  });
});
