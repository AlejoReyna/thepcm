export type BitsoErrorKind =
  | "no_key"
  | "auth"
  | "permission"
  | "rate_limited"
  | "invalid_input"
  | "not_found"
  | "server"
  | "network"
  | "bad_response"
  | "forbidden_endpoint"
  | "unknown";

// Códigos de Bitso que importan en la fase 1. El mensaje de Bitso nunca se guarda ni se
// muestra: puede traer texto de terceros. Solo se usa el código.
const CODE_KIND: Record<string, BitsoErrorKind> = {
  "0201": "auth", // llave inválida
  // TODO(verify fase 0): supuesto S5, 0202 es falta de permiso. Ver docs/SUPUESTOS.md.
  "0202": "permission", // la llave no tiene el permiso del método
  "0203": "auth",
  "0204": "auth",
  "0205": "auth", // firma inválida
  "0206": "auth", // nonce con formato inválido
  "0207": "auth", // nonce menor que uno ya usado
  "0213": "auth",
  "0215": "auth",
  "0801": "rate_limited",
};

// Mensajes propios, en español, sin datos de la cuenta ni texto de Bitso.
const MESSAGES: Record<BitsoErrorKind, string> = {
  no_key:
    "No hay llave de lectura configurada. La persona tiene que correr el comando `configurar` en su terminal.",
  auth: "Bitso rechazó la autenticación: la llave, el secreto, el servidor (sandbox o producción) o el reloj no coinciden.",
  permission:
    "La llave de lectura no tiene el permiso que pide esta consulta. Hay que revisar los permisos de la llave en Bitso.",
  rate_limited:
    "Bitso limitó las llamadas. El servidor se detiene un minuto completo antes de volver a llamar.",
  invalid_input: "Bitso rechazó los datos de la consulta.",
  not_found: "Bitso no encontró lo que se pidió.",
  server: "Bitso respondió con un error de su lado. Se puede intentar más tarde.",
  network: "No se pudo conectar con Bitso (red o tiempo de espera).",
  bad_response: "Bitso respondió algo que no se pudo leer.",
  forbidden_endpoint: "Este servidor no tiene permitido llamar a ese endpoint.",
  unknown: "Bitso respondió con un error no reconocido.",
};

export class BitsoApiError extends Error {
  override readonly name = "BitsoApiError";

  constructor(
    readonly kind: BitsoErrorKind,
    readonly code?: string,
    readonly httpStatus?: number,
    readonly retryAfterMs?: number,
  ) {
    super(MESSAGES[kind]);
  }

  /** Texto seguro para el agente. */
  toAgentText(): string {
    const parts = [this.message];
    if (this.code) parts.push(`(código de Bitso ${this.code})`);
    if (this.kind === "rate_limited" && this.retryAfterMs !== undefined) {
      parts.push(`Faltan unos ${Math.ceil(this.retryAfterMs / 1000)} segundos.`);
    }
    return parts.join(" ");
  }
}

const SAFE_CODE = /^\d{4}$/;

export function classify(httpStatus: number, rawCode: unknown): BitsoApiError {
  const code = typeof rawCode === "string" && SAFE_CODE.test(rawCode) ? rawCode : undefined;
  if (httpStatus === 420 || code === "0801") {
    return new BitsoApiError("rate_limited", code ?? "0801", httpStatus);
  }
  if (code && CODE_KIND[code]) return new BitsoApiError(CODE_KIND[code], code, httpStatus);
  if (code?.startsWith("03")) return new BitsoApiError("invalid_input", code, httpStatus);
  if (httpStatus === 404) return new BitsoApiError("not_found", code, httpStatus);
  if (httpStatus === 401) return new BitsoApiError("auth", code, httpStatus);
  if (httpStatus >= 500) return new BitsoApiError("server", code, httpStatus);
  if (httpStatus >= 400) return new BitsoApiError("invalid_input", code, httpStatus);
  return new BitsoApiError("unknown", code, httpStatus);
}
