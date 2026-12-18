#!/usr/bin/env node
// Detecta qué permisos tiene una llave API de Bitso, sin mover dinero ni crear órdenes.
//
// Bitso no tiene un endpoint que diga los permisos de una llave. Cuando a la llave le falta
// el permiso de un método, Bitso responde HTTP 401 con el código 0202
// ("API key is not authorized to execute the requested method"). Este script hace una
// llamada inofensiva por permiso y lee solo el estado HTTP y el código de error.
//
// Imprime por llamada: método, ruta, estado HTTP y código de error. Nunca imprime la llave,
// el secreto ni el contenido de las respuestas (saldos, órdenes, datos de la cuenta).
//
// Corre contra el sandbox o stage de Bitso. Contra producción (api.bitso.com) solo corre con
// `--produccion-solo-lectura`, y solo después de que la persona escriba "si" en la terminal.
// En ese modo solo existen llamadas GET: el script se niega a mandar cualquier otro método y
// no acepta BITSO_PROBAR_ESCRITURA. La llave debe tener solo "Ver saldos" y "Ver información de
// la cuenta". Solo Alexis lo corre así; un agente nunca (AGENTS.md, regla 7).
//
// Uso (una llave por corrida):
//   export BITSO_API_KEY=...
//   export BITSO_API_SECRET=...
//   export BITSO_ETIQUETA="solo-lectura"         # opcional, para reconocer la corrida
//   export BITSO_BASE_URL=https://api-sandbox.bitso.com   # opcional (es el valor por defecto)
//   node detectar-permisos.mjs
//   node detectar-permisos.mjs --produccion-solo-lectura   # cuenta real; el servidor es api.bitso.com
//
// Nivel 2, opcional: export BITSO_PROBAR_ESCRITURA=1 agrega tres llamadas a métodos de escritura
// con datos inválidos a propósito (cancelar una orden que no existe, un retiro de 0 MXN a una
// CLABE de 3 dígitos, y un teléfono "0"). Ninguna puede crear nada; sirven para ver si Bitso
// revisa el permiso antes que los datos. Lee el README antes de activarlo.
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
const ETIQUETA = (process.env.BITSO_ETIQUETA || "").slice(0, 40);
const PRODUCCION = pedidoProduccion(process.argv);
const BASE = (
  process.env.BITSO_BASE_URL || (PRODUCCION ? URL_PRODUCCION : "https://api-sandbox.bitso.com")
).replace(/\/+$/, "");
const ESCRITURA = process.env.BITSO_PROBAR_ESCRITURA === "1";

if (!KEY || !SECRET) {
  console.error("Faltan BITSO_API_KEY y/o BITSO_API_SECRET en el entorno.");
  process.exit(2);
}

// --- Hosts: de prueba siempre; api.bitso.com solo con el modo producción solo lectura. ---
let servidor;
try {
  servidor = revisarServidor(BASE, { produccion: PRODUCCION });
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
const url = { hostname: servidor.host };

if (PRODUCCION) {
  // En producción solo existen llamadas GET: no hay escrituras que activar.
  if (ESCRITURA) {
    console.error(`Con ${FLAG_PRODUCCION} no se prueban escrituras (BITSO_PROBAR_ESCRITURA). Quítalo y corre otra vez.`);
    process.exit(2);
  }
  if (!confirmarProduccion()) {
    console.error('No escribiste "si" (o no hay terminal para preguntar). No se llamó a Bitso.');
    process.exit(2);
  }
}

// Un id de orden que no puede existir: prefijo fijo + 16 caracteres al azar.
const OID_FALSO = "permtest" + crypto.randomBytes(8).toString("hex");

// --- Pruebas. Cada una: permiso que revela, método, ruta, cuerpo (o null), descripción. ---
const PRUEBAS_LECTURA = [
  ["Ver saldos", "GET", "/api/v3/balance/", null, "Saldo"],
  ["Ver información de la cuenta", "GET", "/api/v3/account_status/", null, "Estado de la cuenta"],
  ["Ver información de la cuenta", "GET", "/api/v3/fees/", null, "Comisiones (permiso por confirmar)"],
  ["Colocar órdenes", "GET", "/api/v3/open_orders/", null, "Órdenes abiertas"],
  ["Colocar órdenes", "GET", "/api/v3/user_trades/?limit=1", null, "Mis trades"],
  ["Hacer retiros", "GET", "/api/v3/withdrawals/?limit=1", null, "Lista de retiros (permiso por confirmar)"],
  ["Hacer retiros", "GET", "/api/v3/withdrawal_methods/mxn", null, "Métodos de retiro MXN (permiso por confirmar)"],
];

// Cuerpo de retiro inválido dos veces: monto 0 (Bitso pide mínimo 0.01) y CLABE de 3 dígitos (pide 18).
const RETIRO_INVALIDO = { amount: "0", currency: "mxn", protocol: "clabe", clabe: "123", beneficiary: "Prueba permisos" };

const PRUEBAS_ESCRITURA = [
  ["Colocar órdenes", "DELETE", `/api/v3/orders/${OID_FALSO}`, null, "Cancelar una orden que no existe"],
  ["Hacer retiros", "POST", "/api/v3/withdrawals", RETIRO_INVALIDO, "Retiro de 0 MXN a CLABE inválida"],
  ["Acciones de seguridad", "POST", "/api/v3/phone_number", { phone_number: "0" }, "Teléfono inválido (endpoint no documentado hoy)"],
];

// Candados: si alguien edita las pruebas de escritura, el script se niega a mandarlas.
function revisarCandados(metodo, ruta, cuerpo) {
  if (PRODUCCION && metodo !== "GET") {
    throw new Error(`Modo producción solo lectura: no se manda ${metodo} ${ruta}.`);
  }
  if (metodo === "GET") return;
  if (metodo === "DELETE") {
    if (!ruta.startsWith("/api/v3/orders/permtest") || /\/all\b|[?&,]/.test(ruta)) throw new Error("DELETE no permitido: " + ruta);
    return;
  }
  if (metodo === "POST" && ruta === "/api/v3/withdrawals") {
    if (cuerpo?.amount !== "0" || String(cuerpo?.clabe).length === 18 || cuerpo?.contact_id || cuerpo?.address) {
      throw new Error("El retiro de prueba debe ser de 0 y a una CLABE inválida.");
    }
    return;
  }
  if (metodo === "POST" && ruta === "/api/v3/phone_number") {
    if (cuerpo?.phone_number !== "0") throw new Error("El teléfono de prueba debe ser \"0\".");
    return;
  }
  throw new Error(`Llamada no permitida: ${metodo} ${ruta}`);
}

const SIGNIFICADO = {
  "0201": "credenciales inválidas",
  "0202": "la llave NO tiene permiso para este método",
  "0206": "nonce con tipo inválido",
  "0207": "nonce inválido (menor que uno ya usado)",
  "0208": "requiere autenticación",
  "0209": "requiere 2FA",
  "0213": "IP no permitida para esta llave",
  "0215": "firma incorrecta",
  "0216": "cuenta restringida",
  "0326": "la llave no está activa",
  "0330": "retiros bloqueados en esta cuenta",
};

let ultimoNonce = 0;
function nonce() {
  ultimoNonce = Math.max(Date.now(), ultimoNonce + 1);
  return String(ultimoNonce);
}

// Firma de Bitso: HMAC-SHA256(secreto, nonce + MÉTODO + ruta con query + cuerpo JSON), en hex.
function firmar(n, metodo, ruta, cuerpo) {
  return crypto.createHmac("sha256", SECRET).update(`${n}${metodo}${ruta}${cuerpo}`).digest("hex");
}

// Qué significa la respuesta para el permiso.
function interpretar(status, codigo, success) {
  if (codigo === "0202") return "SIN PERMISO";
  if (codigo.startsWith("02") || codigo === "0326") return "ERROR DE AUTENTICACIÓN";
  if (status >= 200 && status < 300 && success !== false) return "CON PERMISO";
  if (status === 404 && !codigo) return "RUTA NO EXISTE";
  if (codigo === "0901") return "MÉTODO NO SOPORTADO";
  if (status >= 500 || status === 420 || status === 429 || !status) return "NO CONCLUYENTE";
  if (status === 400 || status === 404 || status === 422) return "CON PERMISO (pasó a validar datos)";
  return "NO CONCLUYENTE";
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function probar([permiso, metodo, ruta, cuerpoObj, nombre]) {
  revisarCandados(metodo, ruta, cuerpoObj);
  const cuerpo = cuerpoObj ? JSON.stringify(cuerpoObj) : "";
  const n = nonce();
  const headers = { Authorization: `Bitso ${KEY}:${n}:${firmar(n, metodo, ruta, cuerpo)}` };
  if (cuerpo) headers["Content-Type"] = "application/json";
  let status = 0;
  let codigo = "";
  let success;
  try {
    const res = await enviar({ base: BASE, metodo, ruta, headers, cuerpo, produccion: PRODUCCION });
    status = res.status;
    const texto = await res.text(); // se lee solo para sacar success y error.code; nunca se imprime
    try {
      const json = JSON.parse(texto);
      success = json?.success;
      codigo = json?.error?.code != null ? String(json.error.code) : "";
    } catch {}
  } catch (e) {
    if (String(e?.message).startsWith("Modo producción solo lectura")) throw e; // un candado no es un error de red
    return { permiso, metodo, ruta, nombre, status: "red", codigo: "", veredicto: "SIN RESPUESTA" };
  }
  return { permiso, metodo, ruta, nombre, status, codigo, veredicto: interpretar(status, codigo, success) };
}

console.log(`Host: ${url.hostname}${ETIQUETA ? `   Llave: ${ETIQUETA}` : ""}`);
if (PRODUCCION) console.log("Modo: producción, solo lectura (cuenta real; la persona escribió si).");
console.log(ESCRITURA ? "Lecturas + escrituras inválidas a propósito." : "Solo lecturas (GET).");
console.log("No se muestran llaves ni datos de la cuenta.\n");

// En producción nunca se arma la lista de escrituras, aunque alguien cambie ESCRITURA arriba.
const pruebas = ESCRITURA && !PRODUCCION ? [...PRUEBAS_LECTURA, ...PRUEBAS_ESCRITURA] : PRUEBAS_LECTURA;
const resultados = [];
let abortado = false;
for (const p of pruebas) {
  const r = await probar(p);
  resultados.push(r);
  if (r.metodo === "POST" && r.veredicto === "CON PERMISO") {
    console.log(`\n¡ATENCIÓN! ${r.metodo} ${r.ruta} respondió ${r.status} con éxito. No debía pasar. Revisa la cuenta del sandbox y avísale a quien mantiene este script.`);
  }
  if (r.veredicto === "ERROR DE AUTENTICACIÓN" && r.codigo !== "0202") {
    // Si la autenticación falla, el resto no dice nada de permisos.
    if (resultados.length === 1) { abortado = true; break; }
  }
  await espera(500);
}

console.log("Llamadas");
const anchoRuta = Math.max(...resultados.map((r) => `${r.metodo} ${r.ruta}`.length));
for (const r of resultados) {
  const extra = SIGNIFICADO[r.codigo] ? `  (${SIGNIFICADO[r.codigo]})` : "";
  console.log(`  ${`${r.metodo} ${r.ruta}`.padEnd(anchoRuta)}  HTTP ${String(r.status).padEnd(3)}  código ${(r.codigo || "-").padEnd(5)}  ${r.veredicto}${extra}`);
}

// Resumen por permiso: SIN PERMISO si alguna prueba dio 0202; CON PERMISO si alguna pasó y ninguna dio 0202.
const PERMISOS = ["Ver saldos", "Ver información de la cuenta", "Colocar órdenes", "Hacer retiros", "Acciones de seguridad"];
console.log("\nResumen por permiso");
for (const p of PERMISOS) {
  const rs = resultados.filter((r) => r.permiso === p);
  let v;
  if (!rs.length) v = abortado ? "no se probó (falló la autenticación)" : PRODUCCION ? "sin probar (en producción solo hay lecturas)" : "sin probar (activa BITSO_PROBAR_ESCRITURA=1)";
  else if (rs.some((r) => r.veredicto === "SIN PERMISO") && rs.some((r) => r.veredicto.startsWith("CON PERMISO"))) v = "MIXTO: las llamadas no coinciden, revisar cuál manda este permiso";
  else if (rs.some((r) => r.veredicto === "SIN PERMISO")) v = "no";
  else if (rs.some((r) => r.veredicto.startsWith("CON PERMISO"))) v = "sí";
  else v = "no concluyente";
  console.log(`  ${p.padEnd(30)} ${v}`);
}

if (PRODUCCION) {
  // La llave debe ser solo de lectura. Si alguna lectura de órdenes o de retiros pasó, trae permisos de más.
  const demas = resultados.filter((r) => ["Colocar órdenes", "Hacer retiros"].includes(r.permiso) && r.veredicto.startsWith("CON PERMISO"));
  if (demas.length) {
    console.log("\n¡ATENCIÓN! Esta llave parece tener permisos de más (órdenes o retiros). Bórrala en Bitso y crea otra con solo Ver saldos y Ver información de la cuenta.");
  }
}

const auth = resultados.filter((r) => r.veredicto === "ERROR DE AUTENTICACIÓN");
if (auth.length && auth.length === resultados.length) {
  console.log("\nFalló la autenticación: revisa llave, secreto, host (sandbox o stage) y la lista de IPs de la llave.");
}
