import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { APP_ID } from "../meta.js";

// TODO(verify fase 0): supuesto S1, cuál de los dos hosts de pruebas usa la cuenta. Ver docs/SUPUESTOS.md.
// api-sandbox.bitso.com responde 301 hacia api-stage.bitso.com (evaluador, 18 dic 2026), por eso no está.
export const SANDBOX_HOSTS = ["api-stage.bitso.com", "stage.bitso.com"] as const;
export const PRODUCTION_HOSTS = ["api.bitso.com", "bitso.com"] as const;
export const DEFAULT_SANDBOX_URL = "https://api-stage.bitso.com";
export const DEFAULT_PRODUCTION_URL = "https://api.bitso.com";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

const FileSchema = z
  .object({
    environment: z.enum(["sandbox", "production"]).default("sandbox"),
    baseUrl: z.string().optional(),
    nonce: z.enum(["v1", "v2"]).default("v1"),
    trading: z
      .object({ enabled: z.boolean().default(false) })
      .strict()
      .default({ enabled: false }),
    logLevel: z.enum(["debug", "info", "warn", "error"]).default("info"),
  })
  .strict();

export interface Config {
  environment: "sandbox" | "production";
  baseUrl: string;
  nonce: "v1" | "v2";
  /** Lo que pide la configuración. En esta versión no hay herramientas de operar. */
  tradingRequested: boolean;
  logLevel: "debug" | "info" | "warn" | "error";
  source: string;
}

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export function defaultConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.MCP_CRIPTO_CONFIG;
  if (override) return override;
  const base = env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, APP_ID, "config.json");
}

export function parseConfig(raw: unknown, source: string): Config {
  const parsed = FileSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new ConfigError(
      `Configuración inválida en ${source}: ${parsed.error.issues[0]?.message}`,
    );
  }
  const c = parsed.data;
  const fallback = c.environment === "production" ? DEFAULT_PRODUCTION_URL : DEFAULT_SANDBOX_URL;
  const baseUrl = checkBaseUrl(c.baseUrl ?? fallback, c.environment, source);
  return {
    environment: c.environment,
    baseUrl,
    nonce: c.nonce,
    tradingRequested: c.trading.enabled,
    logLevel: c.logLevel,
    source,
  };
}

function checkBaseUrl(value: string, environment: Config["environment"], source: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`baseUrl no es una URL válida en ${source}.`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ConfigError(`baseUrl no puede llevar usuario, contraseña, query ni fragmento.`);
  }
  const host = url.host;
  if (environment === "sandbox") {
    const isLoopback = LOOPBACK.has(url.hostname);
    if (isLoopback) return url.origin;
    if (url.protocol !== "https:" || !(SANDBOX_HOSTS as readonly string[]).includes(host)) {
      throw new ConfigError(
        `En sandbox, baseUrl tiene que ser https://${SANDBOX_HOSTS.join(" o https://")}.`,
      );
    }
    return url.origin;
  }
  if (url.protocol !== "https:" || !(PRODUCTION_HOSTS as readonly string[]).includes(host)) {
    throw new ConfigError(`En producción, baseUrl tiene que ser https://api.bitso.com.`);
  }
  return url.origin;
}

export async function loadConfig(path = defaultConfigPath()): Promise<Config> {
  let raw: unknown = {};
  try {
    raw = JSON.parse(await readFile(path, "utf8"));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== "ENOENT") {
      throw new ConfigError(`No se pudo leer la configuración en ${path}.`);
    }
  }
  return parseConfig(raw, path);
}
