#!/usr/bin/env node
// Prueba cómo se portan las cotizaciones de conversión de Bitso (API v4) en el entorno de pruebas.
//
// Fase 1 (siempre): pide dos cotizaciones seguidas, consulta una sin ejecutar, espera a que caduque
//   y la intenta ejecutar. Si Bitso respeta la caducidad, esta fase NO convierte nada.
// Fase 2 (solo con --ejecutar): hace UNA conversión real en el entorno de pruebas con el monto más chico,
//   para ver si una cotización nueva anula la anterior, los estados por los que pasa y qué pasa al
//   ejecutar dos veces la misma cotización.
//
// Imprime solo tiempos, estados HTTP, estados de la conversión y códigos de error.
// Nunca imprime la llave, el secreto, saldos ni montos.
//
// Uso:
//   export BITSO_BASE_URL=https://api-sandbox.bitso.com   # o https://stage.bitso.com
//   export BITSO_API_KEY=...
//   read -s BITSO_API_SECRET && export BITSO_API_SECRET
//   node probar-cotizaciones.mjs              # fase 1
//   node probar-cotizaciones.mjs --ejecutar   # fase 1 + fase 2
//
// Opcional: BITSO_DE (mxn), BITSO_A (btc), BITSO_GASTAR (10), BITSO_NONCE=v1 si el host rechaza el nonce v2.
// Requiere Node 18 o más nuevo. Sin dependencias.

import crypto from "node:crypto";

const KEY = process.env.BITSO_API_KEY || "";
const SECRET = process.env.BITSO_API_SECRET || "";
const BASE = (process.env.BITSO_BASE_URL || "https://api-sandbox.bitso.com").replace(/\/+$/, "");
const DE = (process.env.BITSO_DE || "mxn").toLowerCase();
const A = (process.env.BITSO_A || "btc").toLowerCase();
const GASTAR = process.env.BITSO_GASTAR || "10";
const NONCE_V1 = process.env.BITSO_NONCE === "v1";
const EJECUTAR = process.argv.includes("--ejecutar");

if (!KEY || !SECRET) {
  console.error("Faltan BITSO_API_KEY y/o BITSO_API_SECRET en el entorno.");
  process.exit(2);
}

let host;
try {
  host = new URL(BASE).host;
} catch {
  console.error("BITSO_BASE_URL no es una URL válida.");
  process.exit(2);
}
// Esta prueba puede convertir dinero, así que solo corre contra hosts de pruebas. No hay forma de saltarse esto.
const HOSTS_PRUEBA = ["api-sandbox.bitso.com", "stage.bitso.com", "sandbox.bitso.com"];
if (!HOSTS_PRUEBA.includes(host) && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
  console.error(`El host ${host} no es de pruebas. Esta prueba solo corre en: ${HOSTS_PRUEBA.join(", ")}.`);
  process.exit(2);
}
if (!/^\d+(\.\d+)?$/.test(GASTAR) || Number(GASTAR) <= 0) {
  console.error("BITSO_GASTAR tiene que ser un número positivo.");
  process.exit(2);
}

const SIGNIFICADO = {
  "0201": "credenciales inválidas",
  "0202": "la llave no tiene permiso para este método",
  "0206": "nonce con formato inválido (prueba BITSO_NONCE=v1)",
  "0207": "nonce inválido (menor que uno ya usado)",
  "0213": "IP no permitida para esta llave",
  "0215": "firma incorrecta",
  "0345": "cotización caducada o inválida",
  "0367": "no se pudo generar la cotización en este momento",
  "0373": "la petición caducó",
  "0379": "saldo insuficiente",
  "0801": "límite de llamadas",
  "0802": "demasiados intentos",
  "1401": "no se encontró un recurso con ese id",
};

// ---------- firma ----------
let ultimoMs = 0;
function nonce() {
  const ms = Math.max(Date.now(), ultimoMs + 1);
  ultimoMs = ms;
  if (NONCE_V1) return String(ms);
  // Nonce v2: 13 dígitos de epoch en ms + 6 dígitos de sal.
  return `${ms}${String(crypto.randomInt(0, 1_000_000)).padStart(6, "0")}`;
}

async function llamar(metodo, ruta, cuerpoObj) {
  const cuerpo = cuerpoObj ? JSON.stringify(cuerpoObj) : "";
  const n = nonce();
  const firma = crypto.createHmac("sha256", SECRET).update(`${n}${metodo}${ruta}${cuerpo}`).digest("hex");
  const headers = { Authorization: `Bitso ${KEY}:${n}:${firma}` };
  if (cuerpo) headers["Content-Type"] = "application/json";
  const t0 = Date.now();
  let status = 0;
  let json = null;
  try {
    const res = await fetch(BASE + ruta, {
      method: metodo,
      headers,
      body: cuerpo || undefined,
      signal: AbortSignal.timeout(20000),
    });
    status = res.status;
    const texto = await res.text();
    try { json = JSON.parse(texto); } catch { json = null; }
  } catch (e) {
    return { ok: false, status: "red", codigo: e.name || "error", mensaje: "", t0, t1: Date.now(), payload: null };
  }
  const t1 = Date.now();
  const ok = json?.success === true;
  const codigo = json?.error?.code ? String(json.error.code) : "-";
  const mensaje = typeof json?.error?.message === "string" ? json.error.message.slice(0, 120) : "";
  return { ok, status, codigo, mensaje, t0, t1, payload: ok ? json.payload : null };
}

function linea(etiqueta, r) {
  const sig = SIGNIFICADO[r.codigo] ? ` (${SIGNIFICADO[r.codigo]})` : "";
  const msg = r.mensaje ? `  mensaje de Bitso: "${r.mensaje}"` : "";
  console.log(`  ${etiqueta}: HTTP ${r.status}, ${r.ok ? "success" : "error"}, código ${r.codigo}${sig}${msg}`);
}

const espera = (ms) => new Promise((res) => setTimeout(res, Math.max(0, ms)));

async function cotizar(etiqueta) {
  const r = await llamar("POST", "/api/v4/currency_conversions", {
    from_currency: DE,
    to_currency: A,
    spend_amount: GASTAR,
  });
  linea(etiqueta, r);
  if (!r.ok || !r.payload?.id) return null;
  const p = r.payload;
  const vida = Number(p.expires) - Number(p.created);
  const desfase = Number(p.created) - Math.round((r.t0 + r.t1) / 2);
  console.log(`    vida según Bitso (expires - created): ${vida} ms; desfase de tu reloj contra Bitso: ~${desfase} ms; viaje: ${r.t1 - r.t0} ms`);
  return { id: String(p.id), created: Number(p.created), expires: Number(p.expires), desfase };
}

async function seguirConversion(oid, desdeMs) {
  console.log("  Estados de la conversión (ms desde que se mandó a ejecutar):");
  let anterior = "";
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    const r = await llamar("GET", `/api/v4/currency_conversions/${encodeURIComponent(oid)}`);
    const estado = r.ok ? String(r.payload?.status ?? "(sin status)") : `error ${r.codigo}`;
    if (estado !== anterior) {
      console.log(`    +${Date.now() - desdeMs} ms: ${estado}${!r.ok && SIGNIFICADO[r.codigo] ? ` (${SIGNIFICADO[r.codigo]})` : ""}`);
      anterior = estado;
    }
    if (estado === "completed" || estado === "failed") return estado;
    await espera(400);
  }
  console.log("    No llegó a completed ni failed en 60 s.");
  return anterior;
}

async function ejecutar(etiqueta, q) {
  const r = await llamar("PUT", `/api/v4/currency_conversions/${encodeURIComponent(q.id)}`);
  linea(etiqueta, r);
  return { r, oid: r.ok && r.payload?.oid ? String(r.payload.oid) : null };
}

// ---------- prueba ----------
console.log(`Host: ${host}  |  conversión de prueba: ${DE} -> ${A}  |  nonce ${NONCE_V1 ? "v1" : "v2"}`);
console.log("No se muestran llaves, saldos ni montos.\n");

console.log("FASE 1: vida de la cotización y qué pasa al ejecutarla caducada");
const qa = await cotizar("Cotización A");
if (!qa) {
  console.log("\nNo se pudo cotizar. Revisa el código de arriba (0202 = permiso; 0379 = saldo; 02xx = llave u host).");
  process.exit(1);
}
const qb = await cotizar("Cotización B (pedida justo después)");
if (qb) console.log(`    ¿B tiene otro id que A? ${qb.id !== qa.id ? "sí" : "NO, es la misma"}`);

const consultaSinEjecutar = await llamar("GET", `/api/v4/currency_conversions/${encodeURIComponent(qa.id)}`);
linea("Consultar A con GET antes de ejecutarla", consultaSinEjecutar);
if (consultaSinEjecutar.ok) console.log(`    status que devuelve: ${consultaSinEjecutar.payload?.status ?? "(sin status)"}`);

const falsa = await llamar("PUT", "/api/v4/currency_conversions/cotizacionInexistente0");
linea("Ejecutar un id que no existe (para comparar)", falsa);

// Esperar a que A caduque según el reloj de Bitso, más 3 s de margen.
const esperarMs = qa.expires - (Date.now() + qa.desfase) + 3000;
console.log(`  Esperando ${Math.round(esperarMs / 1000)} s a que A caduque...`);
await espera(esperarMs);
const caducada = await ejecutar("Ejecutar A ya caducada", qa);
if (caducada.oid) {
  console.log("  OJO: Bitso aceptó una cotización caducada. Siguiendo esa conversión:");
  await seguirConversion(caducada.oid, caducada.r.t0);
}

if (!EJECUTAR) {
  console.log("\nFase 2 omitida. Para hacer una conversión real en el entorno de pruebas: node probar-cotizaciones.mjs --ejecutar");
  process.exit(0);
}

console.log("\nFASE 2: una conversión real en el entorno de pruebas");
const qc = await cotizar("Cotización C");
await espera(1000);
const qd = await cotizar("Cotización D (renovación, 1 s después)");
if (!qc || !qd) {
  console.log("  No se pudieron pedir las dos cotizaciones; fase 2 detenida sin ejecutar nada.");
  process.exit(1);
}

let usada = qc;
let ej = await ejecutar("Ejecutar C (la anterior, aún vigente)", qc);
if (!ej.oid) {
  console.log("  C fue rechazada: una cotización nueva parece anular la anterior. Ejecutando D en su lugar.");
  usada = qd;
  ej = await ejecutar("Ejecutar D", qd);
} else {
  console.log("  C se aceptó aunque D era más nueva: renovar NO anula la cotización anterior.");
}

if (ej.oid) {
  const final = await seguirConversion(ej.oid, ej.r.t0);
  console.log(`  Estado final: ${final}`);
  const doble = await llamar("PUT", `/api/v4/currency_conversions/${encodeURIComponent(usada.id)}`);
  linea("Ejecutar la misma cotización otra vez", doble);
  if (doble.ok) {
    console.log("  OJO: Bitso aceptó ejecutar dos veces la misma cotización. Siguiendo la segunda:");
    await seguirConversion(String(doble.payload?.oid ?? ""), doble.t0);
  }
} else {
  console.log("  Ninguna cotización se ejecutó.");
}
