export const FLAG_PRODUCCION: string;
export const HOST_PRODUCCION: string;
export const URL_PRODUCCION: string;
export const HOSTS_PRUEBA: string[];
export const AVISO_PRODUCCION: string;
export function pedidoProduccion(argv: string[]): boolean;
export function revisarServidor(
  base: string,
  opciones: { produccion: boolean },
): { host: string; local: boolean };
export function preguntarEnTerminal(texto: string): string | null;
export function confirmarProduccion(opciones?: {
  preguntar?: (texto: string) => string | null;
}): boolean;
export function enviar(llamada: {
  base: string;
  metodo: string;
  ruta: string;
  headers: Record<string, string>;
  cuerpo?: string;
  produccion: boolean;
  fetchFn?: (url: string, init: Record<string, unknown>) => Promise<Response>;
}): Promise<Response>;
