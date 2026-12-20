// PHASES 1.5: ningún endpoint de retiro en el código; la lista de herramientas no incluye
// aprobar, retirar ni cambiar topes. Esta prueba no se desactiva ni se debilita.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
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

// Regla 1 en todo el repo (PHASES 1.5): ninguna ESCRITURA (POST, PUT, PATCH o DELETE) a un
// endpoint de retiro, en ningún .ts, .js, .mjs, .cjs ni .sh. Las lecturas GET de /withdrawals y
// /fundings se permiten: las usan la fase 0 y la fase 2.
const REPO_CODE = /\.(ts|mts|cts|js|mjs|cjs|sh)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);
// Solo estos archivos, por ruta exacta, traen la lista prohibida a propósito (no se excluye una
// carpeta): esta misma prueba, que la usa de ejemplo.
const LISTA_PROHIBIDA_A_PROPOSITO = new Set(["test/integration/safety.test.ts"]);

const WITHDRAW_PATH =
  /\/(?:api\/v\d+\/)?(?:withdrawals|crypto_withdrawal|spei_withdrawal|bitcoin_withdrawal|ether_withdrawal|ripple_withdrawal|bank_withdrawal|debit_card_withdrawal|phone_withdrawal|withdrawal_methods)\b/i;
const WRITE_METHOD =
  /["'`](?:POST|PUT|PATCH|DELETE)["'`]|\bmethod\s*[:=]\s*["'`](?:POST|PUT|PATCH|DELETE)\b|(?:-X|--request)\s*["']?(?:POST|PUT|PATCH|DELETE)\b|\.(?:post|put|patch|delete)\s*\(/i;
const WINDOW = 3; // líneas antes y después de la ruta donde se busca el método

/** Líneas (desde 1) donde una ruta de retiro va junto a un método de escritura. */
function writeToWithdrawals(text: string): number[] {
  const lines = text.split("\n");
  const hits: number[] = [];
  lines.forEach((line, i) => {
    if (!WITHDRAW_PATH.test(line)) return;
    const near = lines.slice(Math.max(0, i - WINDOW), i + WINDOW + 1).join("\n");
    if (WRITE_METHOD.test(near)) hits.push(i + 1);
  });
  return hits;
}

async function repoFiles(root: string, dir = root): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) out.push(...(await repoFiles(root, p)));
    } else if (REPO_CODE.test(e.name)) {
      const rel = relative(root, p).split(sep).join("/");
      if (!LISTA_PROHIBIDA_A_PROPOSITO.has(rel)) out.push(rel);
    }
  }
  return out;
}

async function scanRepo(root: string): Promise<{ scanned: string[]; hits: string[] }> {
  const scanned = await repoFiles(root);
  const hits: string[] = [];
  for (const rel of scanned) {
    for (const line of writeToWithdrawals(await readFile(join(root, rel), "utf8"))) {
      hits.push(`${rel}:${line}`);
    }
  }
  return { scanned, hits };
}

describe("regla 1 en todo el repo: sin escrituras a endpoints de retiro", () => {
  it("ningún .ts, .js, .mjs, .cjs ni .sh escribe a un endpoint de retiro", async () => {
    const { scanned, hits } = await scanRepo(resolve("."));
    // La prueba de verdad revisa más que src/, cli/ y confirmer/.
    for (const f of [
      "src/bitso/client.ts",
      "fase-0/scripts/detectar-permisos.mjs",
      "fase-0/scripts/probar-permisos.mjs",
      "fase-0/scripts/probar-cotizaciones.mjs",
      "fase-0/correr-fase-0.sh",
      "scripts/phase-check.mjs",
      "test/integration/client.test.ts",
    ]) {
      expect(scanned, f).toContain(f);
    }
    expect(scanned.some((f) => f.startsWith("node_modules/") || f.startsWith(".git/"))).toBe(false);
    expect(hits).toEqual([]);
  });

  it("falla si alguien vuelve a poner un POST a retiros en un script de fase-0", async () => {
    const root = await mkdtemp(join(tmpdir(), "repo-falso-"));
    try {
      const poner = async (rel: string, text: string) => {
        await mkdir(dirname(join(root, rel)), { recursive: true });
        await writeFile(join(root, rel), text);
      };
      // El caso exacto que quitó la auditoría.
      await poner(
        "fase-0/scripts/detectar-permisos.mjs",
        'const PRUEBAS = [\n  ["Hacer retiros", "POST", "/api/v3/withdrawals", RETIRO_INVALIDO, "Retiro de 0 MXN"],\n];\n',
      );
      // Otras formas de escribir a retiros.
      await poner(
        "fase-0/scripts/otro.mjs",
        'await fetch(BASE + "/api/v3/spei_withdrawal", {\n  method: "PUT",\n});\n',
      );
      await poner("fase-0/escribir.sh", 'curl -X DELETE "$BASE/api/v3/crypto_withdrawal/abc"\n');
      await poner("src/viejo.ts", 'client.post(\n  "/api/v4/withdrawals",\n  body,\n);\n');
      await poner(
        "test/integration/otro.test.ts",
        'x("PATCH", "/api/v3/withdrawal_methods/mxn");\n',
      ); // no es la ruta exacta excluida
      const { hits } = await scanRepo(root);
      expect(hits.sort()).toEqual(
        [
          "fase-0/escribir.sh:1",
          "fase-0/scripts/detectar-permisos.mjs:2",
          "fase-0/scripts/otro.mjs:1",
          "src/viejo.ts:2",
          "test/integration/otro.test.ts:1",
        ].sort(),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("deja pasar las lecturas GET de retiros y fondeos, y no mira node_modules, dist ni .git", async () => {
    const root = await mkdtemp(join(tmpdir(), "repo-falso-"));
    try {
      const poner = async (rel: string, text: string) => {
        await mkdir(dirname(join(root, rel)), { recursive: true });
        await writeFile(join(root, rel), text);
      };
      await poner(
        "fase-0/scripts/ok.mjs",
        '["Hacer retiros", "GET", "/api/v3/withdrawals/?limit=1", null, "Lista"],\n',
      );
      await poner(
        "fase-0/scripts/ok2.mjs",
        'const r = await enviar({ base, ruta: "/api/v3/withdrawal_methods/mxn", headers });\n',
      );
      await poner(
        "src/fondeos.ts",
        'await client.privateGet("/api/v3/fundings/", { limit: 1 });\n',
      );
      await poner("node_modules/x/index.js", 'f("POST", "/api/v3/withdrawals");\n');
      await poner("dist/a.js", 'f("POST", "/api/v3/withdrawals");\n');
      await poner(".git/hooks/x.sh", "curl -X POST /api/v3/withdrawals\n");
      // Excluido por ruta exacta, no por carpeta: el mismo texto en otro archivo de test sí cuenta.
      await poner("test/integration/safety.test.ts", 'f("POST", "/api/v3/withdrawals");\n');
      expect((await scanRepo(root)).hits).toEqual([]);
      await poner("test/integration/safety2.test.ts", 'f("POST", "/api/v3/withdrawals");\n');
      expect((await scanRepo(root)).hits).toEqual(["test/integration/safety2.test.ts:1"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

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
