import { describe, expect, it } from "vitest";
import { captureLogger } from "../helpers.js";

describe("Logger", () => {
  it("borra campos sensibles, secretos registrados y cabeceras de Bitso", () => {
    const { logger, lines } = captureLogger();
    logger.registerSecret("miSecretoSuperLargo");
    logger.info("x", {
      authorization: "Bitso abc:123:deadbeef",
      nested: { secret: "s", note: "valor miSecretoSuperLargo aquí" },
      header: "Bitso llaveX:1700000000000:" + "a".repeat(64),
      error: new Error("falló con miSecretoSuperLargo"),
    });
    const out = lines.join("\n");
    expect(out).not.toContain("miSecretoSuperLargo");
    expect(out).not.toContain("llaveX");
    expect(out).not.toContain("deadbeef");
    expect(out).toContain("[REDACTED]");
  });
  it("respeta el nivel mínimo", () => {
    const { logger, lines } = captureLogger("info");
    logger.debug("no");
    logger.info("sí");
    expect(lines).toHaveLength(1);
  });
});
