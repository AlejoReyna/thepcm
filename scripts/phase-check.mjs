#!/usr/bin/env node
// Revisa que PHASES.md esté en orden. Lo corre cualquier agente antes de cambiar un estado
// (ver el prompt maestro en AGENTS.md). Sale con código 1 si hay errores.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const STATES = ["pendiente", "en curso", "esperando a Alexis", "hecha"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COMMIT = /^([0-9a-f]{7,40}|sin repo)$/;

export function checkPhases(text) {
  const errors = [];
  const warnings = [];
  const phases = [];

  // Registro de cambios de estado.
  const log = [];
  const logStart = text.indexOf("## Registro de cambios de estado");
  const logEnd = text.indexOf("\n---", logStart);
  if (logStart < 0) errors.push("Falta la sección «Registro de cambios de estado».");
  else {
    for (const line of text.slice(logStart, logEnd < 0 ? undefined : logEnd).split("\n")) {
      if (!line.startsWith("| 2")) continue;
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      const [fecha, fase, cambio, quien, commit] = cells;
      const m = /^(.+?) → (.+)$/.exec(cambio ?? "");
      if (!DATE.test(fecha ?? "")) errors.push(`Registro: fecha inválida en «${line}».`);
      if (!m) {
        errors.push(`Registro: el cambio debe ser «de → a» en «${line}».`);
        continue;
      }
      for (const s of [m[1], m[2]])
        if (!STATES.includes(s)) errors.push(`Registro: estado desconocido «${s}».`);
      if (!quien) errors.push(`Registro: falta quién en «${line}».`);
      if (!COMMIT.test(commit ?? "")) errors.push(`Registro: commit inválido en «${line}».`);
      log.push({ fase: fase ?? "", from: m[1], to: m[2] });
    }
  }

  // Secciones de fase.
  const sections = text.split(/\n(?=## Fase )/).slice(1);
  for (const sec of sections) {
    const head = /^## Fase (\d+)\.\s*(.*)/.exec(sec);
    if (!head) continue;
    const id = head[1];
    const name = `Fase ${id}`;
    const stateM = /\*\*Estado:\*\*\s*(.+)/.exec(sec);
    const state = stateM?.[1]?.trim() ?? "";
    if (!STATES.includes(state)) errors.push(`${name}: estado inválido «${state}».`);

    const checks = [];
    const checkRe = /^- \[( |x)\] \[(agente|Alexis)\] \((\d+\.\d+)\)/gm;
    let cm;
    while ((cm = checkRe.exec(sec))) {
      checks.push({ done: cm[1] === "x", owner: cm[2], id: cm[3] });
      if (!cm[3].startsWith(`${id}.`))
        errors.push(`${name}: la prueba ${cm[3]} no pertenece a esta fase.`);
    }
    const ids = checks.map((c) => c.id);
    const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
    if (dup.length) errors.push(`${name}: pruebas repetidas ${dup.join(", ")}.`);

    const evIdx = sec.indexOf("\nEvidencia:");
    const evidence = new Map();
    if (evIdx < 0) errors.push(`${name}: falta la sección «Evidencia:».`);
    else {
      for (const line of sec.slice(evIdx).split("\n").slice(1)) {
        if (!line.startsWith("- ") || line.startsWith("- Nota:")) continue;
        const parts = line.slice(2).split(" · ");
        const [cid, fecha, quien, commit, cmd, ...rest] = parts;
        const resultado = rest.join(" · ").trim();
        const where = `${name}, evidencia «${line.slice(0, 60)}…»`;
        if (!ids.includes(cid ?? "")) errors.push(`${where}: no hay prueba ${cid}.`);
        if (!DATE.test(fecha ?? "")) errors.push(`${where}: fecha inválida.`);
        if (!quien?.trim()) errors.push(`${where}: falta quién.`);
        if (!COMMIT.test(commit ?? "")) errors.push(`${where}: commit inválido.`);
        if (!/^`[^`]+`$/.test(cmd ?? ""))
          errors.push(`${where}: el comando va entre comillas invertidas.`);
        if (!resultado) errors.push(`${where}: falta el resultado.`);
        if (!evidence.has(cid)) evidence.set(cid, []);
        evidence.get(cid).push({ quien: quien ?? "" });
      }
    }

    for (const c of checks) {
      if (!c.done) continue;
      const ev = evidence.get(c.id);
      if (!ev) errors.push(`${name}: la prueba ${c.id} está marcada sin evidencia.`);
      else if (c.owner === "Alexis" && !ev.some((e) => /Alexis/.test(e.quien)))
        errors.push(`${name}: la prueba ${c.id} es de Alexis y la evidencia no dice que fue él.`);
    }
    for (const cid of evidence.keys()) {
      const c = checks.find((x) => x.id === cid);
      if (c && !c.done)
        warnings.push(`${name}: la prueba ${cid} tiene evidencia pero sigue sin marcar.`);
    }

    const open = checks.filter((c) => !c.done);
    if (state === "hecha" && open.length)
      errors.push(
        `${name}: está hecha con pruebas sin marcar: ${open.map((c) => c.id).join(", ")}.`,
      );
    if (state === "esperando a Alexis") {
      const agente = open.filter((c) => c.owner === "agente");
      if (agente.length)
        warnings.push(
          `${name}: espera a Alexis con pruebas del agente abiertas (${agente.map((c) => c.id).join(", ")}); deben depender de lo que corra Alexis.`,
        );
      if (!open.some((c) => c.owner === "Alexis"))
        errors.push(`${name}: espera a Alexis pero no tiene pruebas de Alexis abiertas.`);
    }

    const rows = log.filter((r) => r.fase === id);
    const last = rows.at(-1);
    if (!last && state !== "pendiente")
      errors.push(`${name}: está «${state}» y no tiene línea en el registro.`);
    if (last && last.to !== state)
      errors.push(`${name}: el registro dice «${last.to}» y la sección dice «${state}».`);
    for (let i = 1; i < rows.length; i++)
      if (rows[i].from !== rows[i - 1].to)
        errors.push(`${name}: el registro salta de «${rows[i - 1].to}» a «${rows[i].from}».`);

    phases.push({ id, state, open: open.map((c) => `${c.id} [${c.owner}]`) });
  }

  if (!phases.length) errors.push("No se encontró ninguna sección «## Fase N.».");
  const current = phases.find((p) => p.state !== "hecha");
  const active = phases.filter((p) => p.state === "en curso" || p.state === "esperando a Alexis");
  if (active.length > 1)
    warnings.push(
      `Hay ${active.length} fases abiertas a la vez (${active.map((p) => p.id).join(", ")}). Solo vale si Alexis lo autorizó y PHASES.md lo dice.`,
    );
  return { errors, warnings, phases, current };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ?? "PHASES.md";
  const { errors, warnings, phases, current } = checkPhases(readFileSync(path, "utf8"));
  for (const p of phases)
    console.log(
      `Fase ${p.id}: ${p.state}${p.open.length ? ` · abiertas: ${p.open.join(", ")}` : ""}`,
    );
  if (current) console.log(`Fase actual: ${current.id} (${current.state})`);
  for (const w of warnings) console.log(`Aviso: ${w}`);
  for (const e of errors) console.error(`Error: ${e}`);
  console.log(errors.length ? `${errors.length} error(es).` : "PHASES.md está en orden.");
  process.exit(errors.length ? 1 : 0);
}
