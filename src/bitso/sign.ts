import { createHmac, randomInt } from "node:crypto";

/**
 * Firma de Bitso: HMAC-SHA256(secreto, nonce + MÉTODO + ruta con query string + cuerpo), en hex.
 * La ruta es exactamente la que se manda, con su query string.
 */
export function sign(
  secret: string,
  nonce: string,
  method: string,
  requestPath: string,
  body = "",
): string {
  return createHmac("sha256", secret)
    .update(`${nonce}${method.toUpperCase()}${requestPath}${body}`)
    .digest("hex");
}

export function authHeader(key: string, nonce: string, signature: string): string {
  return `Bitso ${key}:${nonce}:${signature}`;
}

/**
 * Nonce que siempre crece.
 * v1: epoch en milisegundos (13 dígitos).
 * v2: epoch en milisegundos + 6 dígitos al azar (19 dígitos).
 * TODO(verify fase 0): supuesto S4, qué formato acepta cada servidor de pruebas. Ver docs/SUPUESTOS.md.
 */
export class NonceSource {
  private last = 0n;

  constructor(
    private readonly mode: "v1" | "v2" = "v1",
    private readonly now: () => number = Date.now,
    private readonly salt: () => number = () => randomInt(0, 1_000_000),
  ) {}

  next(): string {
    const ms = BigInt(Math.floor(this.now()));
    let candidate = this.mode === "v1" ? ms : ms * 1_000_000n + BigInt(this.salt());
    if (candidate <= this.last) candidate = this.last + 1n;
    this.last = candidate;
    return candidate.toString();
  }
}
