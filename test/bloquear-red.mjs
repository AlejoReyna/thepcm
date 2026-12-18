// Se carga con `node --import` en las pruebas que corren los scripts de fase-0 como proceso hijo.
// Cualquier intento de llamar a `fetch` corta el proceso con código 99 y deja una línea en stderr,
// así ninguna prueba puede llegar a la red, y menos a producción, aunque un candado fallara.
import process from "node:process";

globalThis.fetch = async (url, init) => {
  process.stderr.write(`FETCH-BLOQUEADO ${init?.method ?? "GET"} ${String(url)}\n`);
  process.exit(99);
};
