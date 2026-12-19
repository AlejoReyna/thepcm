// Ejecutar en copias temporales ya compiladas. No usa credenciales del entorno.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";

const reports = [];
for (const cwd of ["blaze-xyz-bitso-mcp", "frahman5-bitso-mcp", "codespar-mcp-dev-latam"]) {
  const codespar = cwd.startsWith("codespar");
  const calls = [];
  const key = "FAKE_KEY_ONLY_FOR_AUDIT";
  const secret = "FAKE_SECRET_ONLY_FOR_AUDIT";
  const mock = createServer((req, res) => {
    const h = req.headers;
    const [, nonce = h.nonce, signature = h.signature] = (h.authorization || "").split(":");
    const match = (path) =>
      createHmac("sha256", secret)
        .update(nonce + req.method + path)
        .digest("hex") === signature;
    calls.push({
      method: req.method,
      url: req.url,
      authorization: !!h.authorization,
      nonceLength: nonce?.length,
      fullPath: match(req.url),
      pathOnly: match(req.url.split("?")[0]),
    });
    const fail = calls.length === 1 && !codespar;
    res.writeHead(fail ? 401 : 200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        fail ? { success: false, error: { message: "test" } } : { success: true, payload: [] },
      ),
    );
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const url = "http://127.0.0.1:" + mock.address().port;
  const child = spawn(
    process.execPath,
    [codespar ? "packages/crypto/bitso/dist/index.js" : "dist/src/index.js"],
    {
      cwd,
      env: {
        PATH: process.env.PATH,
        BITSO_API_KEY: key,
        BITSO_API_SECRET: secret,
        BITSO_API_ENDPOINT: url,
        BITSO_BASE_URL: url + "/v3",
      },
    },
  );
  let stderr = "",
    noise = 0;
  child.stderr.on("data", (s) => (stderr += s));
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const send = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  async function rpc(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const { value, done } = await lines.next();
      if (done) throw Error("Proceso terminado");
      let message;
      try {
        message = JSON.parse(value);
      } catch {
        noise++;
        continue;
      }
      if (message.id === id) return message.result ?? message.error;
    }
  }
  const timeout = setTimeout(() => child.kill(), 15000);
  try {
    const init = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      clientInfo: { name: "audit", version: "1" },
      capabilities: {},
    });
    send({ method: "notifications/initialized" });
    const { tools } = await rpc("tools/list", {});
    const results = {};
    for (const [name, args] of Object.entries({
      list_withdrawals: { limit: 7, method: "spei" },
      get_withdrawal: { wid: "w-test" },
      list_fundings: { limit: 3 },
      get_withdrawals_by_ids: { wids: "w1,w2" },
      get_withdrawals_by_origin_ids: { origin_ids: "a,b" },
      get_funding: { fid: "f-test" },
      lookup_order: { origin_ids: "a,b" },
      list_orders: { status: "completed" },
      get_balances: {},
      get_ticker: { book: "btc_mxn" },
    })) {
      if (!tools.some((t) => t.name === name)) continue;
      const result = await rpc("tools/call", { name, arguments: args });
      results[name] = result.content?.[0].text.slice(0, 120) ?? result.message;
    }
    const log = await readFile(cwd + "/mcp-debug.log", "utf8").catch(() => "");
    reports.push({
      cwd,
      version: init.serverInfo.version,
      noise,
      tools: tools.length,
      withParameters: tools.filter((t) => Object.keys(t.inputSchema.properties || {}).length)
        .length,
      withDescription: tools.filter((t) => !!t.description).length,
      results,
      calls,
      fakeKeyInLog: log.includes(key),
      fakeKeyInStderr: stderr.includes(key),
      fakeSecretExposed: (log + stderr).includes(secret),
    });
  } finally {
    clearTimeout(timeout);
    child.kill();
    mock.close();
  }
}
process.stdout.write(JSON.stringify(reports, null, 2) + "\n");
