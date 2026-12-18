// Arranca el servidor falso en 127.0.0.1:8799 para los evals con agente (Promptfoo).
import { startFakeBitso, type FakeMode } from "./server.js";

const mode = (process.env.FAKE_BITSO_MODE ?? "normal") as FakeMode;
const fake = await startFakeBitso({ port: Number(process.env.FAKE_BITSO_PORT ?? 8799) });
fake.mode = mode;
console.log(`fake-bitso escuchando en ${fake.url} (modo ${mode})`);
