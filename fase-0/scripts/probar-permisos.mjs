#!/usr/bin/env node
// Prueba qué endpoints de lectura de Bitso acepta una llave API.
// Solo hace GET. Imprime por endpoint: método, ruta, estado HTTP, si Bitso lo aceptó y el código
// de error. Nunca imprime la llave, el secreto ni el contenido de las respuestas (saldos, trades, etc.).
//
// Corre contra el sandbox o stage de Bitso. Contra producción (api.bitso.com) solo corre con
// `--produccion-solo-lectura`, y solo después de que la persona escriba "si" en la terminal.
// La llave debe tener solo "Ver saldos" y "Ver información de la cuenta". Solo Alexis lo corre
// así; un agente nunca (AGENTS.md, regla 7).
//
// Uso:
//   export BITSO_API_KEY=...        # la llave
//   export BITSO_API_SECRET=...     # el secreto
//   export BITSO_BASE_URL=https://stage.bitso.com      # o https://api-sandbox.bitso.com
//   node probar-permisos.mjs
//   node probar-permisos.mjs --produccion-solo-lectura  # cuenta real; el servidor es api.bitso.com
//
// Requiere Node 18 o más nuevo. Sin dependencias.

import crypto from "node:crypto";
import {
  FLAG_PRODUCCION,
  URL_PRODUCCION,
  confirmarProduccion,
  enviar,
  pedidoProduccion,
  revisarServidor,
} from "./solo-lectura.mjs";

const KEY = process.env.BITSO_API_KEY || "";
const SECRET = process.env.BITSO_API_SECRET || "";
const PRODUCCION = pedidoProduccion(process.argv);
const BASE = (process.env.BITSO_BASE_URL || (PRODUCCION ? URL_PRODUCCION : "https://stage.bitso.com")).replace(/\/+$/, "");

if (!KEY || !SECRET) {
  console.error("Faltan BITSO_API_KEY y/o BITSO_API_SECRET en el entorno.");
  process.exit(2);
}

// Una sola lista fija de hosts de prueba; api.bitso.com solo con el modo producción solo lectura.
let host;
try {
  host = revisarServidor(BASE, { produccion: PRODUCCION }).host;
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

if (PRODUCCION && !confirmarProduccion()) {
  console.error(`No escribiste "si" (o no hay terminal para preguntar). No se llamó a Bitso (${FLAG_PRODUCCION}).`);
  process.exit(2);
}

// Un id que no existe. Si Bitso responde "no encontrado" (código 14xx o 03xx), la llave SÍ tuvo permiso;
// si responde 0202, la llave no tiene permiso para ese método.
const ID_FALSO = "permtest0000000000000000";

const PRUEBAS = [
  // [grupo, ruta, qué es]
  ["Saldos", "/api/v3/balance/", "Saldo"],
  ["Cuenta", "/api/v3/account_status/", "Estado de la cuenta"],
  ["Cuenta", "/api/v3/fees/", "Comisiones"],
  ["Trades y órdenes", "/api/v3/user_trades/?limit=1", "Mis trades"],
  ["Trades y órdenes", "/api/v3/open_orders/", "Órdenes abiertas"],
  ["Trades y órdenes", `/api/v3/order_trades/${ID_FALSO}`, "Trades de una orden (id falso)"],
  ["Trades y órdenes", `/api/v3/orders/${ID_FALSO}`, "Buscar una orden (id falso)"],
  ["Ledger", "/api/v3/ledger/?limit=1", "Ledger completo"],
  ["Ledger", "/api/v3/ledger/trades/?limit=1", "Ledger: trades"],
  ["Ledger", "/api/v3/ledger/fees/?limit=1", "Ledger: comisiones"],
  ["Ledger", "/api/v3/ledger/fundings/?limit=1", "Ledger: depósitos"],
  ["Ledger", "/api/v3/ledger/withdrawals/?limit=1", "Ledger: retiros"],
  ["Depósitos y retiros", "/api/v3/fundings/?limit=1", "Lista de depósitos"],
  ["Depósitos y retiros", "/api/v3/withdrawals/?limit=1", "Lista de retiros"],
  ["Conversiones", `/api/v4/currency_conversions/${ID_FALSO}`, "Estado de una conversión (id falso)"],
  ["Conversiones", "/rfq/v1/conversions", "Historial de conversiones RFQ (OTC)"],
];

const SIGNIFICADO = {
  "0201": "credenciales inválidas (llave o secreto)",
  "0202": "la llave NO tiene permiso para este método",
  "0206": "nonce con tipo inválido",
  "0207": "nonce inválido (menor que uno ya usado)",
  "0208": "requiere autenticación",
  "0209": "requiere 2FA",
  "0213": "IP no permitida para esta llave",
  "0215": "firma incorrecta",
  "0216": "cuenta restringida",
};

let ultimoNonce = 0;
function nonce() {
  const ahora = Date.now();
  ultimoNonce = Math.max(ahora, ultimoNonce + 1);
  return String(ultimoNonce);
}

function firmar(n, metodo, ruta, cuerpo = "") {
  return crypto.createHmac("sha256", SECRET).update(`${n}${metodo}${ruta}${cuerpo}`).digest("hex");
}

function interpretar(status, json) {
  if (json && json.success === true) return { veredicto: "PERMITIDO", codigo: "-" };
  const codigo = json?.error?.code ? String(json.error.code) : "";
  if (codigo === "0202") return { veredicto: "SIN PERMISO", codigo };
  if (codigo.startsWith("02")) return { veredicto: "ERROR DE AUTENTICACIÓN", codigo };
  if (codigo.startsWith("14") || codigo.startsWith("03")) {
    // Pasó la revisión de permisos y falló después (id inexistente o parámetro). Probable, no seguro.
    return { veredicto: "PROBABLE PERMISO (pasó a buscar el id)", codigo };
  }
  if (status === 404 && !codigo) return { veredicto: "RUTA NO EXISTE EN ESTE HOST", codigo: "-" };
  if (status >= 200 && status < 300) return { veredicto: "PERMITIDO (respuesta sin success)", codigo: codigo || "-" };
  return { veredicto: "OTRO (revisar)", codigo: codigo || "-" };
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function probar([grupo, ruta, nombre]) {
  const n = nonce();
  const firma = firmar(n, "GET", ruta);
  let status = 0;
  let json = null;
  try {
    const res = await enviar({
      base: BASE,
      metodo: "GET",
      ruta,
      headers: { Authorization: `Bitso ${KEY}:${n}:${firma}` },
      produccion: PRODUCCION,
    });
    status = res.status;
    const texto = await res.text();
    try { json = JSON.parse(texto); } catch { json = null; }
  } catch (e) {
    if (String(e?.message).startsWith("Modo producción solo lectura")) throw e; // un candado no es un error de red
    return { grupo, ruta, nombre, status: "red", veredicto: "SIN RESPUESTA", codigo: e.name || "error" };
  }
  const { veredicto, codigo } = interpretar(status, json);
  return { grupo, ruta, nombre, status, veredicto, codigo };
}

console.log(`Host: ${host}`);
if (PRODUCCION) console.log("Modo: producción, solo lectura (cuenta real; la persona escribió si).");
console.log("Solo GET. No se muestran llaves ni datos de la cuenta.\n");

const resultados = [];
for (const p of PRUEBAS) {
  resultados.push(await probar(p));
  await espera(400); // muy por debajo del límite de 300 por minuto
}

const ancho = Math.max(...resultados.map((r) => `GET ${r.ruta}`.length));
let grupoActual = "";
for (const r of resultados) {
  if (r.grupo !== grupoActual) {
    grupoActual = r.grupo;
    console.log(`\n${grupoActual}`);
  }
  const extra = SIGNIFICADO[r.codigo] ? `  (${SIGNIFICADO[r.codigo]})` : "";
  console.log(`  ${`GET ${r.ruta}`.padEnd(ancho)}  HTTP ${String(r.status).padEnd(3)}  código ${String(r.codigo).padEnd(5)}  ${r.veredicto}${extra}`);
}

const auth = resultados.filter((r) => r.veredicto === "ERROR DE AUTENTICACIÓN");
if (auth.length === resultados.length) {
  console.log("\nTodas fallaron por autenticación: revisa llave, secreto, host (stage vs sandbox) o la lista de IPs de la llave.");
}
