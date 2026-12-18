import type { BitsoClient } from "../bitso/client.js";
import type { Config } from "../config/config.js";
import type { ReadKeyStore } from "../keys/store.js";
import type { Logger } from "../log/logger.js";
import { BitsoApiError } from "../bitso/errors.js";

export interface ToolContext {
  client: BitsoClient;
  config: Config;
  keys: ReadKeyStore;
  logger: Logger;
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function ok(text: string, structured: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text }], structuredContent: structured };
}

export function toolError(err: unknown, logger: Logger): ToolResult {
  if (err instanceof BitsoApiError) {
    return { content: [{ type: "text", text: err.toAgentText() }], isError: true };
  }
  logger.error("unexpected tool error", { error: err });
  return {
    content: [{ type: "text", text: "Error interno del servidor. Revisa los logs locales." }],
    isError: true,
  };
}

export function envLabel(config: Config): string {
  return config.environment === "sandbox" ? "sandbox (dinero de prueba)" : "producción";
}
