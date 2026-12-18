import { z } from "zod";
import { envLabel, ok, toolError, type ToolContext, type ToolResult } from "../context.js";
import { CURRENCY, DATA_NOTICE, decimalOrNull } from "./data.js";

export const saldoInput = {
  incluir_ceros: z
    .boolean()
    .optional()
    .describe("Si es true, también lista las monedas con saldo cero. Por defecto, false."),
};

export const saldoDescription =
  "Muestra los saldos de la cuenta de Bitso de la persona, moneda por moneda: total, disponible " +
  'y bloqueado (en órdenes). Úsala para preguntas como "¿cuánto tengo?" o "¿cuánto bitcoin ' +
  'tengo?". No convierte a pesos. Solo lectura.';

interface RawBalance {
  currency?: unknown;
  total?: unknown;
  available?: unknown;
  locked?: unknown;
}

export async function saldo(
  ctx: ToolContext,
  args: { incluir_ceros?: boolean | undefined },
): Promise<ToolResult> {
  try {
    // TODO(verify fase 0): permiso que pide /balance (supuesto S2: solo "Ver saldos"). Ver docs/SUPUESTOS.md.
    const payload = await ctx.client.privateGet<{ balances?: unknown }>("/api/v3/balance/");
    const raw = Array.isArray(payload?.balances) ? (payload.balances as RawBalance[]) : [];
    const saldos: { moneda: string; total: string; disponible: string; bloqueado: string }[] = [];
    let omitidos = 0;
    for (const b of raw) {
      const moneda = typeof b.currency === "string" ? b.currency.toLowerCase() : "";
      const total = decimalOrNull(b.total);
      const disponible = decimalOrNull(b.available);
      const bloqueado = decimalOrNull(b.locked);
      if (!CURRENCY.test(moneda) || total === null || disponible === null || bloqueado === null) {
        omitidos++;
        continue;
      }
      if (!args.incluir_ceros && /^0*(\.0*)?$/.test(total)) continue;
      saldos.push({ moneda, total, disponible, bloqueado });
    }
    const lines = saldos.map(
      (s) =>
        `- ${s.moneda}: total ${s.total}, disponible ${s.disponible}, bloqueado ${s.bloqueado}`,
    );
    const text = [
      `Saldos en ${envLabel(ctx.config)}:`,
      ...(lines.length ? lines : ["- Sin saldos distintos de cero."]),
      ...(omitidos ? [`(${omitidos} registro(s) con formato inesperado se omitieron.)`] : []),
      DATA_NOTICE,
    ].join("\n");
    return ok(text, { entorno: ctx.config.environment, saldos, omitidos });
  } catch (err) {
    return toolError(err, ctx.logger);
  }
}
