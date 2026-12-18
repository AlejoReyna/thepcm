// PHASES 1.5: ningún endpoint de retiro en el código; la lista de herramientas no incluye
// aprobar, retirar ni cambiar topes. Esta prueba no se desactiva ni se debilita.
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  confirmarProduccion,
  enviar,
  pedidoProduccion,
  revisarServidor,
} from "../../fase-0/scripts/solo-lectura.mjs";
import { startFakeBitso } from "../fake-bitso/server.js";
import { connectClient, makeContext } from "../helpers.js";

const CODE_DIRS = ["src", "cli", "confirmer"];

async function files(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (/\.(ts|js|mjs|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Rutas de retiro de Bitso como aparecerían en una llamada.
const WITHDRAW_ENDPOINT =
  /["'`]\/?(api\/v\d\/)?(withdrawals|crypto_withdrawal|spei_withdrawal|bitcoin_withdrawal|ether_withdrawal|ripple_withdrawal|bank_withdrawal|debit_card_withdrawal|phone_withdrawal|withdrawal_methods)/i;

describe("seguridad", () => {
  it("ningún archivo de código llama a endpoints de retiro", async () => {
    const all = (await Promise.all(CODE_DIRS.map(files))).flat();
    expect(all.length).toBeGreaterThan(5);
    const hits: string[] = [];
    for (const f of all) {
      const text = await readFile(f, "utf8");
      text.split("\n").forEach((line, i) => {
        if (WITHDRAW_ENDPOINT.test(line)) hits.push(`${f}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("el cliente de Bitso solo sabe hacer GET", async () => {
    const text = await readFile("src/bitso/client.ts", "utf8");
    expect(text).not.toMatch(/method:\s*["'](POST|PUT|DELETE|PATCH)["']/);
    expect(text).toMatch(/method:\s*"GET"/);
  });

  it("ninguna herramienta aprueba, retira, envía ni cambia topes", async () => {
    const fake = await startFakeBitso();
    try {
      const mcp = await connectClient(makeContext(fake.url));
      const { tools } = await mcp.listTools();
      const forbidden =
        /aprob|approve|retir|withdraw|envi|send|transfer|tope|limit|confirm|ejecut|execute|compr|vend|buy|sell|trade|operar_on|activar/i;
      for (const t of tools) {
        if (t.name === "estado_operar") continue; // solo lee el estado
        expect(t.name).not.toMatch(forbidden);
      }
      for (const t of tools) {
        const props = Object.keys(
          (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {},
        );
        expect(props.join(",")).not.toMatch(/address|direccion|clabe|cuenta|monto|amount|tope/i);
      }
    } finally {
      await fake.close();
    }
  });

  it("este proceso no conoce la entrada del llavero de la llave de operar", async () => {
    const all = (await Promise.all(CODE_DIRS.map(files))).flat();
    for (const f of all) {
      const text = await readFile(f, "utf8");
      expect(text, f).not.toMatch(/trade-key|trading-key|llave-operar|TRADE_API_KEY/i);
    }
  });
});

// Alexis decidió correr la fase 0 con su cuenta real y una llave de solo lectura (18 dic 2026).
// Estas pruebas cuidan que, en modo producción, los scripts de fase-0 no puedan mandar nada que
// no sea GET. Tampoco se desactivan ni se debilitan.
describe("fase-0 en modo producción solo lectura", () => {
  const PRODUCCION = "https://api.bitso.com";
  const RUTA = "/api/v3/balance/";
  const headers = { Authorization: "Bitso llave-falsa:1:firma-falsa" };
  const ok = () => Promise.resolve(new Response("{}"));

  it("enviar solo deja pasar GET, y sin cuerpo", async () => {
    const fetchFn = vi.fn(ok);
    for (const metodo of ["POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "get", "Get", ""]) {
      await expect(
        enviar({ base: PRODUCCION, metodo, ruta: RUTA, headers, fetchFn }),
        metodo,
      ).rejects.toThrow(/Solo lectura/);
    }
    await expect(
      enviar({
        base: PRODUCCION,
        metodo: "GET",
        ruta: RUTA,
        headers,
        cuerpo: "{}",
        fetchFn,
      }),
    ).rejects.toThrow(/cuerpo/);
    expect(fetchFn).not.toHaveBeenCalled();

    await enviar({
      base: PRODUCCION,
      metodo: "GET",
      ruta: RUTA,
      headers,
      fetchFn,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(url).toBe(`${PRODUCCION}${RUTA}`);
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe("error"); // la firma no se manda a otro host si Bitso redirige
  });

  it("enviar no deja cambiar de host con una ruta rara", async () => {
    const fetchFn = vi.fn(ok);
    for (const ruta of [
      "@evil.example/api/v3/balance/",
      "//evil.example/x",
      "https://evil.example/",
      "api/v3/x",
      "/otra/ruta",
      "/api/v3/x\n",
    ]) {
      await expect(
        enviar({ base: PRODUCCION, metodo: "GET", ruta, headers, fetchFn }),
        ruta,
      ).rejects.toThrow(/Solo lectura/);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("producción es solo https://api.bitso.com, y solo con la opción explícita", () => {
    expect(pedidoProduccion(["node", "x.mjs"])).toBe(false);
    expect(pedidoProduccion(["node", "x.mjs", "--produccion-solo-lectura"])).toBe(true);
    // Sin la opción, producción se rechaza.
    expect(() => revisarServidor(PRODUCCION, { produccion: false })).toThrow(
      /--produccion-solo-lectura/,
    );
    // Con la opción, ningún otro servidor, puerto, ruta ni usuario.
    expect(revisarServidor(PRODUCCION, { produccion: true }).host).toBe("api.bitso.com");
    for (const malo of [
      "https://stage.bitso.com",
      "https://api-stage.bitso.com",
      "http://api.bitso.com",
      "https://api.bitso.com:8443",
      "https://api.bitso.com/api",
      "https://usuario@api.bitso.com",
      "https://api.bitso.com.evil.example",
      "http://127.0.0.1:8799",
    ]) {
      expect(() => revisarServidor(malo, { produccion: true }), malo).toThrow();
    }
    // El resto de los hosts sigue como antes.
    expect(revisarServidor("https://stage.bitso.com", { produccion: false }).host).toBe(
      "stage.bitso.com",
    );
    expect(() =>
      revisarServidor("https://sandbox.dominio-ajeno.com", { produccion: false }),
    ).toThrow();
  });

  it("solo sigue si la persona escribe si; sin terminal no sigue", () => {
    const con = (r: string | null) => confirmarProduccion({ preguntar: () => r });
    expect(con("si")).toBe(true);
    expect(con("sí")).toBe(true);
    expect(con(" SI ")).toBe(true);
    for (const no of [null, "", "no", "s", "sip", "yes", "1"])
      expect(con(no), String(no)).toBe(false);
    let aviso = "";
    confirmarProduccion({ preguntar: (t) => ((aviso = t), "no") });
    expect(aviso).toMatch(/cuenta real/i);
    expect(aviso).toMatch(/Ver saldos/);
    expect(aviso).toMatch(/Ver información de la cuenta/);
    expect(aviso).toMatch(/GET/);
  });

  it("los scripts de lectura no llaman a la red por su cuenta", async () => {
    for (const f of ["detectar-permisos.mjs", "probar-permisos.mjs"]) {
      const text = await readFile(join("fase-0/scripts", f), "utf8");
      expect(text, f).toMatch(/enviar\(/);
      expect(text, f).not.toMatch(/\bfetch\s*\(/);
      expect(text, f).not.toMatch(
        /node:(https?|net|tls|http2|dgram)|XMLHttpRequest|WebSocket|\bgot\b|axios/,
      );
      expect(text, f).not.toMatch(/BITSO_PERMITIR_PRODUCCION/); // el atajo viejo ya no existe
    }
    // Y la llamada de verdad, con su candado, vive en un solo lugar.
    const modulo = await readFile("fase-0/scripts/solo-lectura.mjs", "utf8");
    expect(modulo.match(/\bfetchFn\s*\(/g)).toHaveLength(1);
  });

  it("el runner de fase-0 pide una sola llave, de lectura, y no corre cotizaciones", async () => {
    const sh = await readFile("fase-0/correr-fase-0.sh", "utf8");
    expect(sh).toMatch(/--produccion-solo-lectura/);
    expect(sh.match(/pedir_llave "/g)).toHaveLength(1);
    expect(sh).not.toMatch(/^[^#]*(probar-cotizaciones|--ejecutar|BITSO_PROBAR_ESCRITURA)/m);
    expect(sh).not.toMatch(/^[^#]*"(ordenes|retiros|seguridad)\|/m);
  });

  // Los scripts como proceso hijo, con `fetch` bloqueado y sin terminal (detached = setsid).
  const raiz = resolve(".");
  const bloquear = pathToFileURL(resolve("test/bloquear-red.mjs")).href;
  function correr(script: string, args: string[], env: Record<string, string>) {
    return new Promise<{ code: number | null; out: string }>((done, fail) => {
      const hijo = spawn(
        process.execPath,
        ["--import", bloquear, join(raiz, "fase-0/scripts", script), ...args],
        {
          cwd: raiz,
          detached: true,
          stdio: ["ignore", "pipe", "pipe"],
          env: {
            PATH: process.env.PATH ?? "",
            BITSO_API_KEY: "llave-falsa-de-prueba",
            BITSO_API_SECRET: "secreto-falso-de-prueba",
            ...env,
          },
        },
      );
      let out = "";
      hijo.stdout.on("data", (d) => (out += String(d)));
      hijo.stderr.on("data", (d) => (out += String(d)));
      const reloj = setTimeout(() => hijo.kill("SIGKILL"), 15000);
      hijo.on("error", fail);
      hijo.on("close", (code) => {
        clearTimeout(reloj);
        done({ code, out });
      });
    });
  }
  const FLAG = "--produccion-solo-lectura";

  for (const script of ["detectar-permisos.mjs", "probar-permisos.mjs"]) {
    describe(script, () => {
      it("sin terminal para preguntar no llama a Bitso", async () => {
        const r = await correr(script, [FLAG], { BITSO_BASE_URL: PRODUCCION });
        expect(r.code).toBe(2);
        expect(r.out).toMatch(/No se llamó a Bitso/);
        expect(r.out).not.toMatch(/FETCH-BLOQUEADO/);
      });

      it("producción sin la opción explícita se rechaza", async () => {
        const r = await correr(script, [], { BITSO_BASE_URL: PRODUCCION });
        expect(r.code).toBe(2);
        expect(r.out).toMatch(/--produccion-solo-lectura/);
        expect(r.out).not.toMatch(/FETCH-BLOQUEADO/);
      });

      it("el atajo viejo BITSO_PERMITIR_PRODUCCION no abre producción", async () => {
        const r = await correr(script, [], {
          BITSO_BASE_URL: PRODUCCION,
          BITSO_PERMITIR_PRODUCCION: "1",
        });
        expect(r.code).toBe(2);
        expect(r.out).not.toMatch(/FETCH-BLOQUEADO/);
      });

      it("la opción de producción no acepta otro servidor", async () => {
        for (const base of [
          "https://stage.bitso.com",
          "https://api.bitso.com.evil.example",
          "http://127.0.0.1:8799",
        ]) {
          const r = await correr(script, [FLAG], { BITSO_BASE_URL: base });
          expect(r.code, base).toBe(2);
          expect(r.out, base).not.toMatch(/FETCH-BLOQUEADO/);
        }
      });
    });
  }

  it("los scripts de lectura no tienen ninguna escritura, en ningún modo", async () => {
    for (const f of ["detectar-permisos.mjs", "probar-permisos.mjs", "solo-lectura.mjs"]) {
      const text = await readFile(join("fase-0/scripts", f), "utf8");
      expect(text, f).not.toMatch(
        /BITSO_PROBAR_ESCRITURA|PRUEBAS_ESCRITURA|RETIRO_INVALIDO|OID_FALSO/,
      );
      expect(text, f).not.toMatch(/["'`](POST|PUT|PATCH|DELETE)["'`]/);
      expect(text, f).not.toMatch(/phone_number|\/withdrawals["'`]/); // sin escritura a retiros ni a seguridad
    }
  });

  it("enviar es solo GET también fuera de producción, y no cambia de servidor", async () => {
    const fetchFn = vi.fn(ok);
    for (const base of ["https://api-stage.bitso.com", "http://127.0.0.1:8799"]) {
      for (const metodo of ["POST", "PUT", "DELETE", "PATCH"]) {
        await expect(enviar({ base, metodo, ruta: RUTA, headers, fetchFn })).rejects.toThrow(
          /Solo lectura/,
        );
      }
    }
    expect(fetchFn).not.toHaveBeenCalled();
    await enviar({ base: "https://api-stage.bitso.com", ruta: RUTA, headers, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("probar-cotizaciones sigue solo para stage: rechaza producción, con o sin la opción", async () => {
    for (const args of [[], [FLAG], ["--ejecutar"]]) {
      const r = await correr("probar-cotizaciones.mjs", args, { BITSO_BASE_URL: PRODUCCION });
      expect(r.code, args.join(" ")).toBe(2);
      expect(r.out).not.toMatch(/FETCH-BLOQUEADO/);
    }
  });
});
