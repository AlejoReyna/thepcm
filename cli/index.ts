#!/usr/bin/env node
import { runStdio } from "../src/server.js";
import { APP_ID, APP_VERSION, NOT_AFFILIATED } from "../src/meta.js";
import { configurar } from "./configurar.js";

const HELP = `${APP_ID} ${APP_VERSION}

Servidor MCP local de solo lectura para tu cuenta de Bitso.
${NOT_AFFILIATED}

Uso:
  ${APP_ID}                 arranca el servidor MCP por stdio (lo usa tu cliente de MCP)
  ${APP_ID} configurar      guarda la llave de lectura en el llavero del sistema
  ${APP_ID} configurar --quitar   borra la llave de lectura del llavero
  ${APP_ID} --help          esta ayuda

Configuración: ~/.config/${APP_ID}/config.json (sandbox por defecto).
Este servidor nunca retira ni envía dinero.`;

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === "--help" || cmd === "-h" || cmd === "ayuda") {
    console.log(HELP);
    return 0;
  }
  if (cmd === "--version") {
    console.log(APP_VERSION);
    return 0;
  }
  if (cmd === "configurar") return configurar(rest);
  if (cmd === undefined || cmd === "serve") {
    await runStdio();
    return -1; // sigue vivo atendiendo stdio
  }
  console.error(`Comando desconocido: ${cmd}\n\n${HELP}`);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code >= 0) process.exitCode = code;
  },
  (err: unknown) => {
    const message = err instanceof Error ? err.message : "error";
    console.error(message);
    process.exitCode = 1;
  },
);
