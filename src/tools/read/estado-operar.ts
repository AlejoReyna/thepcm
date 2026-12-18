import { ok, type ToolContext, type ToolResult } from "../context.js";

export const estadoOperarDescription =
  "Dice si comprar y vender está encendido, en qué entorno está el servidor (sandbox o " +
  "producción) y si hay llave de lectura configurada. En esta versión operar siempre está " +
  "apagado: no existe ninguna herramienta para comprar, vender, aprobar ni retirar.";

export async function estadoOperar(ctx: ToolContext): Promise<ToolResult> {
  const llave = (await ctx.keys.getReadKey()) ? "configurada" : "falta";
  const text = [
    "Operar: apagado. Esta versión solo lee la cuenta.",
    ctx.config.tradingRequested
      ? "La configuración local pide operar encendido, pero esta versión no tiene herramientas para operar."
      : "Para comprar o vender hará falta una versión futura y que la persona lo encienda en su configuración local.",
    `Entorno: ${ctx.config.environment}.`,
    `Llave de lectura: ${llave}.`,
    "Retiros: nunca. Este servidor no puede retirar ni enviar dinero.",
  ].join("\n");
  return ok(text, {
    operar: "apagado",
    entorno: ctx.config.environment,
    llave_lectura: llave,
    herramientas_de_operar: [],
    retiros: "nunca",
  });
}
