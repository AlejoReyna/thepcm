import { deleteReadKey, READ_KEY_ACCOUNT, saveReadKey } from "../src/keys/store.js";
import { APP_ID } from "../src/meta.js";
import { readHidden } from "./hidden-input.js";

export interface ConfigurarDeps {
  ask: (prompt: string) => Promise<string>;
  save: (creds: { key: string; secret: string }) => Promise<void>;
  remove: () => Promise<boolean>;
  print: (line: string) => void;
}

const defaultDeps: ConfigurarDeps = {
  ask: readHidden,
  save: saveReadKey,
  remove: deleteReadKey,
  print: (line) => console.log(line),
};

export async function configurar(
  args: string[],
  deps: ConfigurarDeps = defaultDeps,
): Promise<number> {
  if (args.includes("--quitar")) {
    const removed = await deps.remove();
    deps.print(
      removed ? "Llave de lectura borrada del llavero." : "No había llave de lectura guardada.",
    );
    return 0;
  }
  deps.print("Guarda la llave de LECTURA de Bitso en el llavero del sistema.");
  deps.print("Créala en Bitso solo con: Ver saldos y Ver información de la cuenta.");
  deps.print("Nunca le marques Hacer retiros, Acciones de seguridad ni Hacer órdenes.");
  deps.print("Lo que escribas no se va a ver en la pantalla.");
  const key = (await deps.ask("API key: ")).trim();
  const secret = (await deps.ask("API secret: ")).trim();
  if (!key || !secret) {
    deps.print("Falta la llave o el secreto. No se guardó nada.");
    return 1;
  }
  if (/\s/.test(key) || /\s/.test(secret)) {
    deps.print("La llave o el secreto tienen espacios. Revisa lo que pegaste. No se guardó nada.");
    return 1;
  }
  await deps.save({ key, secret });
  deps.print(`Listo. Quedó en el llavero (servicio ${APP_ID}, cuenta ${READ_KEY_ACCOUNT}).`);
  return 0;
}
