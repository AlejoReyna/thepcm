#!/usr/bin/env node
// Detecta qué permisos tiene una llave API de Bitso, sin mover dinero ni crear órdenes.
//
// Bitso no tiene un endpoint que diga los permisos de una llave. Cuando a la llave le falta
// el permiso de un método, Bitso responde HTTP 401 con el código 0202
// ("API key is not authorized to execute the requested method"). Este script hace unas
// lecturas GET y lee solo el estado HTTP y el código de error. Solo existen llamadas GET, en
// cualquier modo: el script no tiene forma de mandar otro método.
//
// Imprime por llamada: método, ruta, estado HTTP y código de error. Nunca imprime la llave,
// el secreto ni el contenido de las respuestas (saldos, órdenes, datos de la cuenta).
//
// Corre contra stage de Bitso (api-stage.bitso.com o stage.bitso.com). Contra producción
// (api.bitso.com) solo corre con `--produccion-solo-lectura`, y solo después de que la persona
// escriba "si" en la terminal. La llave debe tener solo "Ver saldos" y "Ver información de la
// cuenta". Solo Alexis lo corre así; un agente nunca (AGENTS.md, regla 7).
//
// Uso (una llave por corrida):
//   export BITSO_API_KEY=...
//   export BITSO_API_SECRET=...
//   export BITSO_ETIQUETA="solo-lectura"         # opcional, para reconocer la corrida
//   export BITSO_BASE_URL=https://api-stage.bitso.com   # opcional (es el valor por defecto)
//   node detectar-permisos.mjs
//   node detectar-permisos.mjs --produccion-solo-lectura   # cuenta real; el servidor es api.bitso.com
//
// Requiere Node 18 o más nuevo. Sin dependencias.

import crypto from "node:crypto";
import {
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
  process.env.BITSO_BASE_URL || (PRODUCCION ? URL_PRODUCCION : "https://api-stage.bitso.com")
).replace(/\/+$/, "");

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

if (PRODUCCION && !confirmarProduccion()) {
  console.error('No escribiste "si" (o no hay terminal para preguntar). No se llamó a Bitso.');
  process.exit(2);
}

// --- Pruebas. Cada una: permiso que revela, ruta (siempre GET), descripción. ---
const PRUEBAS = [
  ["Ver saldos", "/api/v3/balance/", "Saldo"],
  ["Ver información de la cuenta", "/api/v3/account_status/", "Estado de la cuenta"],
  ["Ver información de la cuenta", "/api/v3/fees/", "Comisiones (permiso por confirmar)"],
  ["Colocar órdenes", "/api/v3/open_orders/", "Órdenes abiertas"],
  ["Colocar órdenes", "/api/v3/user_trades/?limit=1", "Mis trades"],
  ["Hacer retiros", "/api/v3/withdrawals/?limit=1", "Lista de retiros (permiso por confirmar)"],
  ["Hacer retiros", "/api/v3/withdrawal_methods/mxn", "Métodos de retiro MXN (permiso por confirmar)"],
];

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

// Firma de Bitso: HMAC-SHA256(secreto, nonce + MÉTODO + ruta con query), en hex. Siempre GET, sin cuerpo.
function firmar(n, ruta) {
  return crypto.createHmac("sha256", SECRET).update(`${n}GET${ruta}`).digest("hex");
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

async function probar([permiso, ruta, nombre]) {
  const metodo = "GET";
  const n = nonce();
  const headers = { Authorization: `Bitso ${KEY}:${n}:${firmar(n, ruta)}` };
  let status = 0;
  let codigo = "";
  let success;
  try {
    const res = await enviar({ base: BASE, ruta, headers });
    status = res.status;
    const texto = await res.text(); // se lee solo para sacar success y error.code; nunca se imprime
    try {
      const json = JSON.parse(texto);
      success = json?.success;
      codigo = json?.error?.code != null ? String(json.error.code) : "";
    } catch {}
  } catch (e) {
    if (String(e?.message).startsWith("Solo lectura")) throw e; // un candado no es un error de red
    return { permiso, metodo, ruta, nombre, status: "red", codigo: "", veredicto: "SIN RESPUESTA" };
  }
  return { permiso, metodo, ruta, nombre, status, codigo, veredicto: interpretar(status, codigo, success) };
}

console.log(`Host: ${url.hostname}${ETIQUETA ? `   Llave: ${ETIQUETA}` : ""}`);
if (PRODUCCION) console.log("Modo: producción, solo lectura (cuenta real; la persona escribió si).");
console.log("Solo lecturas (GET).");
console.log("No se muestran llaves ni datos de la cuenta.\n");

const resultados = [];
let abortado = false;
for (const p of PRUEBAS) {
  const r = await probar(p);
  resultados.push(r);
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
// Solo se muestran los permisos que tienen una lectura GET: la API no tiene lecturas para los demás.
const PERMISOS = ["Ver saldos", "Ver información de la cuenta", "Colocar órdenes", "Hacer retiros"];
console.log("\nResumen por permiso");
for (const p of PERMISOS) {
  const rs = resultados.filter((r) => r.permiso === p);
  let v;
  if (!rs.length) v = abortado ? "no se probó (falló la autenticación)" : "sin probar";
  else if (rs.some((r) => r.veredicto === "SIN PERMISO") && rs.some((r) => r.veredicto.startsWith("CON PERMISO"))) v = "MIXTO: las llamadas no coinciden, revisar cuál manda este permiso";
  else if (rs.some((r) => r.veredicto === "SIN PERMISO")) v = "no";
  else if (rs.some((r) => r.veredicto.startsWith("CON PERMISO"))) v = "sí";
  else v = "no concluyente";
  console.log(`  ${p.padEnd(30)} ${v}`);
}

if (PRODUCCION) {
  // Todavía no se sabe qué permiso piden las lecturas de órdenes y retiros: si pasó una, es un resultado, no un veredicto.
  const demas = resultados.filter((r) => ["Colocar órdenes", "Hacer retiros"].includes(r.permiso) && r.veredicto.startsWith("CON PERMISO"));
  if (demas.length) {
    console.log("\nUna lectura de órdenes o retiros pasó. Puede que la llave tenga permisos de más. Si solo marcaste Ver saldos y Ver información de la cuenta, esto es un resultado: anótalo y mándalo.");
  }
}

const auth = resultados.filter((r) => r.veredicto === "ERROR DE AUTENTICACIÓN");
if (auth.length && auth.length === resultados.length) {
  console.log("\nFalló la autenticación: revisa llave, secreto, host (stage o producción) y la lista de IPs de la llave.");
}
