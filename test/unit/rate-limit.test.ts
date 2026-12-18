import { describe, expect, it } from "vitest";
import { BitsoApiError } from "../../src/bitso/errors.js";
import {
  RATE_LIMIT_PAUSE_MS,
  RateLimitGate,
  SlidingWindowLimiter,
} from "../../src/bitso/rate-limit.js";
import { FakeClock, ManualClock } from "../helpers.js";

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

describe("SlidingWindowLimiter con llamadas que esperan a la vez (PHASES 1.3)", () => {
  it("varias esperas que despiertan juntas nunca pasan del límite", async () => {
    const clock = new ManualClock();
    const limit = 2;
    const l = new SlidingWindowLimiter(limit, clock); // ventana de 60 s, espera máxima de 5 s
    const granted: number[] = [];
    const take = async () => {
      await l.acquire();
      granted.push(clock.now());
    };

    await take();
    await take();
    await clock.advance(56_000); // las dos primeras siguen dentro de la ventana
    // Cuatro llamadas más: cada una ve el límite lleno y espera 4 s (menos que el máximo).
    const waiting = [take(), take(), take(), take()].map((p) =>
      p.then(
        () => "ok",
        (e: unknown) => e,
      ),
    );
    await clock.advance(0);
    expect(granted).toHaveLength(2); // nadie se coló mientras esperaban
    await clock.advance(4_000); // se libera la ventana: despiertan todas a la vez

    const results = await Promise.all(waiting);
    const ok = results.filter((r) => r === "ok");
    const rejected = results.filter((r) => r instanceof BitsoApiError);
    // Solo caben `limit` llamadas nuevas; las demás vuelven a revisar el cupo y se rechazan.
    expect(ok).toHaveLength(limit);
    expect(rejected).toHaveLength(2);
    for (const r of rejected) expect(r).toMatchObject({ kind: "rate_limited" });

    // En ninguna ventana de 60 s hubo más de `limit` llamadas concedidas.
    for (const start of granted) {
      const inWindow = granted.filter((t) => t >= start && t < start + 60_000);
      expect(inWindow.length).toBeLessThanOrEqual(limit);
    }
    expect(l.used).toBeLessThanOrEqual(limit);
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
