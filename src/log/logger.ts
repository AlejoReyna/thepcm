export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

// Campos que siempre se borran, sin importar su valor.
const REDACTED_FIELD =
  /^(key|apikey|api_key|secret|apisecret|api_secret|signature|firma|authorization|password|token|headers)$/i;

// Cabecera de autenticación de Bitso: "Bitso <llave>:<nonce>:<firma>".
const AUTH_HEADER = /Bitso\s+[^\s:"']+:\d+:[0-9a-f]+/gi;

export const REDACTED = "[REDACTED]";

export type LogSink = (line: string) => void;

const stderrSink: LogSink = (line) => {
  // stdout es del protocolo MCP: los logs van siempre a stderr.
  process.stderr.write(line + "\n");
};

export class Logger {
  private readonly secrets = new Set<string>();

  constructor(
    private readonly sink: LogSink = stderrSink,
    private readonly minLevel: LogLevel = "info",
  ) {}

  /** Registra un valor que nunca debe aparecer en un log (llave, secreto). */
  registerSecret(value: string | undefined): void {
    if (value && value.length >= 4) this.secrets.add(value);
  }

  redactString(text: string): string {
    let out = text.replace(AUTH_HEADER, `Bitso ${REDACTED}`);
    for (const secret of this.secrets) out = out.split(secret).join(REDACTED);
    return out;
  }

  redact(value: unknown, depth = 0): unknown {
    if (depth > 6) return "[…]";
    if (typeof value === "string") return this.redactString(value);
    if (value instanceof Error) {
      const code = (value as { code?: unknown }).code;
      return {
        name: value.name,
        message: this.redactString(value.message),
        ...(typeof code === "string" ? { code } : {}),
      };
    }
    if (Array.isArray(value)) return value.map((v) => this.redact(v, depth + 1));
    if (value && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = REDACTED_FIELD.test(k) ? REDACTED : this.redact(v, depth + 1);
      }
      return out;
    }
    return value;
  }

  log(level: LogLevel, msg: string, fields: Record<string, unknown> = {}): void {
    if (LEVELS[level] < LEVELS[this.minLevel]) return;
    const entry = { ts: new Date().toISOString(), level, msg, ...fields };
    // Segunda pasada sobre la línea completa, por si algo se coló en una estructura rara.
    this.sink(this.redactString(JSON.stringify(this.redact(entry))));
  }

  debug(msg: string, fields?: Record<string, unknown>): void {
    this.log("debug", msg, fields);
  }
  info(msg: string, fields?: Record<string, unknown>): void {
    this.log("info", msg, fields);
  }
  warn(msg: string, fields?: Record<string, unknown>): void {
    this.log("warn", msg, fields);
  }
  error(msg: string, fields?: Record<string, unknown>): void {
    this.log("error", msg, fields);
  }
}
