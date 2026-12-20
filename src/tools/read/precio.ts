import { z } from "zod";
import { envLabel, ok, toolError, type ToolContext, type ToolResult } from "../context.js";
import { BOOK, DATA_NOTICE, dateOrNull, decimalOrNull } from "./data.js";

export const precioInput = {
  libro: z
    .string()
    .regex(BOOK, "El libro va en minúsculas con guion bajo, por ejemplo btc_mxn.")
    .describe("Libro de Bitso, moneda_moneda en minúsculas. Ejemplos: btc_mxn, eth_mxn, usdt_mxn."),
};

export const precioDescription =
  "Muestra el precio actual de un libro de Bitso (por ejemplo btc_mxn): último precio, mejor " +
  'compra, mejor venta, máximo, mínimo y volumen de 24 horas. Úsala para preguntas como "¿a ' +
  'cuánto está el bitcoin?". No necesita llave. Solo lectura.';

const FIELDS = ["last", "bid", "ask", "high", "low", "vwap", "volume"] as const;
const NAMES: Record<(typeof FIELDS)[number], string> = {
  last: "ultimo",
  bid: "mejor_compra",
  ask: "mejor_venta",
  high: "maximo_24h",
  low: "minimo_24h",
  vwap: "promedio_ponderado_24h",
  volume: "volumen_24h",
};

export async function precio(ctx: ToolContext, args: { libro: string }): Promise<ToolResult> {
  try {
    // Supuesto S3, confirmado en stage por el evaluador (18 dic 2026): el ticker es público. Ver docs/SUPUESTOS.md.
    const payload = await ctx.client.publicGet<Record<string, unknown>>("/api/v3/ticker/", {
      book: args.libro,
    });
    const datos: Record<string, string> = {};
    for (const f of FIELDS) {
      const v = decimalOrNull(payload?.[f]);
      if (v !== null) datos[NAMES[f]] = v;
    }
    if (datos.ultimo === undefined) {
      return {
        content: [{ type: "text", text: "Bitso respondió un precio con formato inesperado." }],
        isError: true,
      };
    }
    const fecha = dateOrNull(payload?.created_at);
    const text = [
      `Precio de ${args.libro} en ${envLabel(ctx.config)}${fecha ? ` (${fecha})` : ""}:`,
      ...Object.entries(datos).map(([k, v]) => `- ${k.replaceAll("_", " ")}: ${v}`),
      DATA_NOTICE,
    ].join("\n");
    return ok(text, { entorno: ctx.config.environment, libro: args.libro, fecha, ...datos });
  } catch (err) {
    return toolError(err, ctx.logger);
  }
}
