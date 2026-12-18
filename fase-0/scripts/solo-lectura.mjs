// Candados compartidos por detectar-permisos.mjs y probar-permisos.mjs.
//
// Modo producción solo lectura (`--produccion-solo-lectura`): usa la cuenta REAL de Bitso
// (api.bitso.com) con una llave que solo tenga "Ver saldos" y "Ver información de la cuenta".
//   - Solo existen llamadas GET. `enviar` se niega a mandar cualquier otro método, o un GET con
//     cuerpo, antes de tocar la red.
//   - Antes de empezar avisa que va a usar la cuenta real y pregunta en la terminal. Solo sigue
//     si la persona escribe "si". La pregunta va por /dev/tty: sin terminal, no corre.
//   - Los scripts imprimen solo método, ruta, estado HTTP y código. Nunca saldos ni datos.
//
// Solo Alexis corre esto contra producción. Un agente no lo corre nunca (AGENTS.md, regla 7).
//
// Sin dependencias. Requiere Node 18 o más nuevo.

import { closeSync, openSync, readSync, writeSync } from "node:fs";

export const FLAG_PRODUCCION = "--produccion-solo-lectura";
export const HOST_PRODUCCION = "api.bitso.com";
export const URL_PRODUCCION = `https://${HOST_PRODUCCION}`;
// Una sola lista fija de hosts de prueba para los scripts que aceptan producción.
export const HOSTS_PRUEBA = ["api-sandbox.bitso.com", "stage.bitso.com", "api-stage.bitso.com"];

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
// Rutas de la API de Bitso como se mandan en una llamada: /api/v3/..., /api/v4/..., /rfq/v1/...
const RUTA_VALIDA = /^\/[a-z]+\/v\d+\/[A-Za-z0-9_\-/?=&.]*$/;

export function pedidoProduccion(argv) {
  return argv.includes(FLAG_PRODUCCION);
}

/**
 * Revisa a qué servidor se va a mandar la llave firmada.
 * Devuelve { host, local } o lanza Error con un mensaje para la persona.
 *  - Con el modo producción: SOLO https://api.bitso.com, sin ruta ni puerto ni usuario.
 *  - Sin el modo: solo los hosts de prueba (y 127.0.0.1 para probar el script con un servidor
 *    falso). api.bitso.com se rechaza y el mensaje dice cómo pedirlo.
 */
export function revisarServidor(base, { produccion }) {
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error("BITSO_BASE_URL no es una URL válida.");
  }
  if (produccion) {
    const limpio =
      url.protocol === "https:" &&
      url.hostname === HOST_PRODUCCION &&
      !url.port &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash;
    if (!limpio) {
      throw new Error(
        `Con ${FLAG_PRODUCCION} el servidor tiene que ser exactamente ${URL_PRODUCCION}.`,
      );
    }
    return { host: url.hostname, local: false };
  }
  const local = LOOPBACK.has(url.hostname);
  if (url.hostname === HOST_PRODUCCION) {
    throw new Error(
      `El host ${HOST_PRODUCCION} es producción. Este script solo lo acepta con ${FLAG_PRODUCCION}.`,
    );
  }
  if (!HOSTS_PRUEBA.includes(url.hostname) && !local) {
    throw new Error(
      `El host ${url.hostname} no es el sandbox ni stage de Bitso. Este script no corre contra otro host.`,
    );
  }
  if (url.protocol !== "https:" && !local) throw new Error("Usa https.");
  return { host: url.hostname, local };
}

export const AVISO_PRODUCCION = [
  "",
  "=== CUENTA REAL DE BITSO (producción, solo lectura) ===",
  `Este script va a usar tu cuenta real, en ${URL_PRODUCCION}.`,
  'La llave debe tener SOLO "Ver saldos" y "Ver información de la cuenta".',
  "Si tiene otro permiso, cancela, bórrala en Bitso y crea otra.",
  "Solo manda llamadas GET: no mueve dinero, no crea órdenes, no retira.",
  "El resultado guarda solo método, ruta, estado HTTP y código; nunca saldos ni datos.",
  "",
].join("\n");

/** Pregunta por la terminal (/dev/tty), aunque la salida esté redirigida a un archivo. */
export function preguntarEnTerminal(texto) {
  let fd;
  try {
    fd = openSync("/dev/tty", "r+");
  } catch {
    return null; // sin terminal: no hay a quién preguntar
  }
  try {
    writeSync(fd, texto);
    const buf = Buffer.alloc(1);
    let linea = "";
    while (linea.length < 64) {
      const n = readSync(fd, buf, 0, 1, null);
      if (n === 0 || buf[0] === 0x0a) break;
      linea += String.fromCharCode(buf[0]);
    }
    return linea;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Muestra el aviso y espera "si" (o "sí"). Devuelve true solo con esa respuesta.
 * `preguntar` se puede cambiar solo en pruebas; el valor por defecto lee la terminal.
 */
export function confirmarProduccion({ preguntar = preguntarEnTerminal } = {}) {
  const respuesta = preguntar(`${AVISO_PRODUCCION}¿Sigo con tu cuenta real? Escribe si para seguir: `);
  if (respuesta === null) return false;
  return ["si", "sí"].includes(respuesta.trim().toLowerCase());
}

/**
 * Manda una llamada a Bitso. Único lugar de los scripts de lectura que llama a `fetch`.
 * En modo producción: solo GET, sin cuerpo, solo rutas de la API y sin seguir redirecciones.
 */
export async function enviar({ base, metodo, ruta, headers, cuerpo, produccion, fetchFn = fetch }) {
  if (produccion) {
    if (metodo !== "GET") {
      throw new Error(`Modo producción solo lectura: no se manda ${String(metodo)} ${ruta}.`);
    }
    if (cuerpo) throw new Error(`Modo producción solo lectura: ${ruta} no puede llevar cuerpo.`);
    if (!RUTA_VALIDA.test(ruta)) throw new Error(`Modo producción solo lectura: ruta no válida.`);
    if (new URL(base + ruta).origin !== URL_PRODUCCION) {
      throw new Error("Modo producción solo lectura: la llamada no va a api.bitso.com.");
    }
    return fetchFn(base + ruta, {
      method: "GET",
      headers,
      redirect: "error", // si Bitso redirige, no se manda la firma a otro lado
      signal: AbortSignal.timeout(20000),
    });
  }
  return fetchFn(base + ruta, {
    method: metodo,
    headers,
    body: cuerpo || undefined,
    signal: AbortSignal.timeout(20000),
  });
}
