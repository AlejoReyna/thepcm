import { describe, expect, it } from "vitest";
import { configurar } from "../../cli/configurar.js";

function deps(answers: string[]) {
  const printed: string[] = [];
  const saved: { key: string; secret: string }[] = [];
  return {
    printed,
    saved,
    d: {
      ask: async () => answers.shift() ?? "",
      save: async (c: { key: string; secret: string }) => {
        saved.push(c);
      },
      remove: async () => true,
      print: (l: string) => printed.push(l),
    },
  };
}

describe("configurar", () => {
  it("guarda la llave sin imprimirla", async () => {
    const t = deps(["  llaveLectura123 ", "secretoLectura456"]);
    expect(await configurar([], t.d)).toBe(0);
    expect(t.saved).toEqual([{ key: "llaveLectura123", secret: "secretoLectura456" }]);
    const out = t.printed.join("\n");
    expect(out).not.toContain("llaveLectura123");
    expect(out).not.toContain("secretoLectura456");
  });
  it("no guarda nada si falta algo", async () => {
    const t = deps(["llave", ""]);
    expect(await configurar([], t.d)).toBe(1);
    expect(t.saved).toHaveLength(0);
  });
  it("--quitar borra la llave", async () => {
    const t = deps([]);
    expect(await configurar(["--quitar"], t.d)).toBe(0);
    expect(t.printed[0]).toContain("borrada");
  });
});
