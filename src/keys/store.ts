import { APP_ID } from "../meta.js";
import type { Credentials } from "../bitso/client.js";

/**
 * La única entrada del llavero que este proceso lee. La llave de operar vive en otra entrada que
 * solo leerá el confirmador (fase 3); este código no conoce su nombre.
 */
export const READ_KEY_ACCOUNT = "read-key";

export interface ReadKeyStore {
  /** Para mostrar dónde se busca la llave, sin valores. */
  readonly description: string;
  getReadKey(): Promise<Credentials | null>;
}

function parseStored(raw: string | null | undefined): Credentials | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { key?: unknown; secret?: unknown };
    if (typeof v.key === "string" && typeof v.secret === "string" && v.key && v.secret) {
      return { key: v.key, secret: v.secret };
    }
  } catch {
    // valor dañado: se trata como si no hubiera llave
  }
  return null;
}

async function entry() {
  const { Entry } = await import("@napi-rs/keyring");
  return new Entry(APP_ID, READ_KEY_ACCOUNT);
}

/** Llavero del sistema: Llavero en Mac, Credential Manager en Windows, libsecret en Linux. */
export class KeyringReadKeyStore implements ReadKeyStore {
  readonly description = `llavero del sistema (servicio ${APP_ID}, cuenta ${READ_KEY_ACCOUNT})`;

  async getReadKey(): Promise<Credentials | null> {
    try {
      return parseStored((await entry()).getPassword());
    } catch {
      return null;
    }
  }
}

export async function saveReadKey(creds: Credentials): Promise<void> {
  (await entry()).setPassword(JSON.stringify({ key: creds.key, secret: creds.secret }));
}

export async function deleteReadKey(): Promise<boolean> {
  try {
    return (await entry()).deletePassword();
  } catch {
    return false;
  }
}

/** Solo para pruebas: llave de lectura desde variables de entorno. */
export class EnvReadKeyStore implements ReadKeyStore {
  readonly description = "variables de entorno BITSO_READ_API_KEY y BITSO_READ_API_SECRET";

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async getReadKey(): Promise<Credentials | null> {
    const key = this.env.BITSO_READ_API_KEY;
    const secret = this.env.BITSO_READ_API_SECRET;
    return key && secret ? { key, secret } : null;
  }
}

export class StaticReadKeyStore implements ReadKeyStore {
  readonly description = "llave fija (pruebas)";
  constructor(private readonly creds: Credentials | null) {}
  async getReadKey(): Promise<Credentials | null> {
    return this.creds;
  }
}

export function defaultReadKeyStore(env: NodeJS.ProcessEnv = process.env): ReadKeyStore {
  return env.MCP_CRIPTO_KEYS_FROM_ENV === "1"
    ? new EnvReadKeyStore(env)
    : new KeyringReadKeyStore();
}
