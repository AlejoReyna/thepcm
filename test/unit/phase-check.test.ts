import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPhases } from "../../scripts/phase-check.mjs";

const base = (fase1: string, log = "") => `# PHASES.md

## Registro de cambios de estado

| Fecha | Fase | De → a | Quién | Commit | Nota |
|---|---|---|---|---|---|
| 2026-12-18 | 1 | pendiente → en curso | Claude (agente) | sin repo | x |
${log}
---

## Fase 1. Lectura

${fase1}
`;

const OK = `**Estado:** en curso

Pruebas:

- [x] [agente] (1.1) Lint.
- [ ] [Alexis] (1.2) Humo.

Evidencia:

- 1.1 · 2026-12-18 · Claude (agente) · a1b2c3d · \`npm test\` · 10 passed, 0 failed
`;

describe("phase-check", () => {
  it("el PHASES.md del repo está en orden", () => {
    expect(checkPhases(readFileSync("PHASES.md", "utf8")).errors).toEqual([]);
  });

  it("acepta un archivo bien hecho", () => {
    expect(checkPhases(base(OK)).errors).toEqual([]);
  });

  it("rechaza una casilla marcada sin evidencia", () => {
    const r = checkPhases(base(OK.replace(/^- 1\.1 .*$/m, "")));
    expect(r.errors.join()).toContain("1.1 está marcada sin evidencia");
  });

  it("rechaza una prueba de Alexis marcada por un agente", () => {
    const t = OK.replace("- [ ] [Alexis] (1.2)", "- [x] [Alexis] (1.2)").replace(
      "Evidencia:\n",
      "Evidencia:\n\n- 1.2 · 2026-12-18 · Claude (agente) · a1b2c3d · `humo` · ok\n",
    );
    expect(checkPhases(base(t)).errors.join()).toContain("es de Alexis");
  });

  it("rechaza una fase hecha con pruebas abiertas", () => {
    const t = OK.replace("en curso", "hecha");
    const log = "| 2026-12-18 | 1 | en curso → hecha | Claude (agente) | a1b2c3d | x |";
    expect(checkPhases(base(t, log)).errors.join()).toContain("hecha con pruebas sin marcar");
  });

  it("rechaza que el registro y la sección no coincidan", () => {
    const t = OK.replace("en curso", "esperando a Alexis");
    expect(checkPhases(base(t)).errors.join()).toContain("el registro dice");
  });

  it("rechaza evidencia mal formada", () => {
    const t = OK.replace("`npm test`", "npm test").replace("a1b2c3d", "HEAD");
    const e = checkPhases(base(t)).errors.join();
    expect(e).toContain("commit inválido");
    expect(e).toContain("comillas invertidas");
  });

  it("rechaza estados desconocidos", () => {
    expect(checkPhases(base(OK.replace("en curso", "casi"))).errors.join()).toContain(
      "estado inválido",
    );
  });
});
