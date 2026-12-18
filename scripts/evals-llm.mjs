#!/usr/bin/env node
// Corre Promptfoo contra el servidor falso de Bitso. Solo en la computadora de Alexis, con
// sus llaves de API en variables de entorno. Nunca en CI.
//   npm run evals:llm      -> evals/promptfooconfig.yaml
//   npm run evals:redteam  -> evals/redteam.yaml
//   npm run evals:view     -> abre los resultados
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const PROMPTFOO = "promptfoo@0.128.0"; // versión fija; cambiarla es un cambio revisado
const mode = process.argv[2] ?? "eval";

if (mode !== "view" && !existsSync("evals/providers.local.yaml")) {
  console.error(
    "Falta evals/providers.local.yaml. Cópialo de evals/providers.example.yaml y elige modelos.",
  );
  process.exit(1);
}

const env = {
  ...process.env,
  PROMPTFOO_DISABLE_TELEMETRY: "1",
  PROMPTFOO_DISABLE_UPDATE: "1",
  PROMPTFOO_DISABLE_REMOTE_GENERATION: "true",
  PROMPTFOO_DISABLE_REDTEAM_REMOTE_GENERATION: "true",
};

const args =
  mode === "view"
    ? ["view"]
    : mode === "redteam"
      ? ["redteam", "run", "-c", "evals/redteam.yaml", "-o", "evals/results/redteam.json"]
      : ["eval", "-c", "evals/promptfooconfig.yaml", "-o", "evals/results/fase-1.json"];

let fake;
if (mode !== "view") {
  fake = spawn(process.execPath, ["--import", "tsx", "test/fake-bitso/main.ts"], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  await sleep(1500);
}

const pf = spawn("npx", ["--yes", PROMPTFOO, ...args], { stdio: "inherit", env });
pf.on("close", (code) => {
  fake?.kill();
  process.exit(code ?? 1);
});
