import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, parseConfig } from "../../src/config/config.js";

describe("config", () => {
  it("sin archivo usa el sandbox y operar apagado", async () => {
    const c = await loadConfig(join(tmpdir(), "no-existe-" + Date.now(), "config.json"));
    expect(c.environment).toBe("sandbox");
    expect(c.baseUrl).toBe("https://api-stage.bitso.com");
    expect(c.tradingRequested).toBe(false);
  });
  it("acepta los dos hosts de stage", () => {
    expect(parseConfig({ baseUrl: "https://stage.bitso.com/" }, "t").baseUrl).toBe(
      "https://stage.bitso.com",
    );
    expect(parseConfig({ baseUrl: "https://api-stage.bitso.com" }, "t").baseUrl).toBe(
      "https://api-stage.bitso.com",
    );
  });
  it("ya no acepta el host viejo de sandbox", () => {
    expect(() => parseConfig({ baseUrl: "https://api-sandbox.bitso.com" }, "t")).toThrow(
      ConfigError,
    );
    expect(() => parseConfig({ baseUrl: "https://sandbox.bitso.com" }, "t")).toThrow(ConfigError);
  });
  it("no deja apuntar el sandbox a producción ni a otro host", () => {
    expect(() => parseConfig({ baseUrl: "https://api.bitso.com" }, "t")).toThrow(ConfigError);
    expect(() => parseConfig({ baseUrl: "https://evil.example" }, "t")).toThrow(ConfigError);
    expect(() => parseConfig({ baseUrl: "http://api-stage.bitso.com" }, "t")).toThrow(ConfigError);
  });
  it("producción solo con environment explícito y https", () => {
    const c = parseConfig({ environment: "production" }, "t");
    expect(c.baseUrl).toBe("https://api.bitso.com");
    expect(() =>
      parseConfig({ environment: "production", baseUrl: "https://stage.bitso.com" }, "t"),
    ).toThrow(ConfigError);
  });
  it("en producción solo vale https://api.bitso.com, y el mensaje dice lo mismo", () => {
    expect(
      parseConfig({ environment: "production", baseUrl: "https://api.bitso.com/" }, "t").baseUrl,
    ).toBe("https://api.bitso.com");
    for (const baseUrl of ["https://bitso.com", "http://api.bitso.com", "https://www.bitso.com"]) {
      expect(() => parseConfig({ environment: "production", baseUrl }, "t"), baseUrl).toThrow(
        /https:\/\/api\.bitso\.com/,
      );
    }
  });
  it("rechaza claves desconocidas, como una llave en el archivo", () => {
    expect(() => parseConfig({ apiKey: "x" }, "t")).toThrow(ConfigError);
    expect(() => parseConfig({ trading: { enabled: true, autoApprove: true } }, "t")).toThrow(
      ConfigError,
    );
  });
  it("lee un archivo real", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cfg-"));
    const p = join(dir, "config.json");
    await writeFile(p, JSON.stringify({ trading: { enabled: true } }));
    expect((await loadConfig(p)).tradingRequested).toBe(true);
  });
});
