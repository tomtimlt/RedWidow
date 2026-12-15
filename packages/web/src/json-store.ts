import { join } from "node:path";
import { readJsonFile, tightenMode, writeFileAtomic } from "./files.js";

const KEY = /^[A-Za-z0-9_][A-Za-z0-9_.:/-]{0,199}$/;

/** Clé valide : bornée, sans caractère de contrôle. */
export function assertKey(key: string): void {
  if (!KEY.test(key)) throw new Error("Clé invalide.");
}

/**
 * Magasin clé/valeur JSON, écrit de façon atomique en 0600. Les écritures sont sérialisées.
 * La `Map` évite toute pollution de prototype par une clé comme `__proto__`.
 */
export class JsonFileStore {
  private readonly data = new Map<string, unknown>();
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly path: string) {
    const raw = readJsonFile(path);
    if (raw !== undefined) {
      if (typeof raw !== "object" || raw === null || Array.isArray(raw))
        throw new Error(`Fichier de données invalide : ${path}`);
      for (const [key, value] of Object.entries(raw)) this.data.set(key, value);
      tightenMode(path);
    }
  }

  get<T>(key: string): T | undefined {
    assertKey(key);
    return this.data.get(key) as T | undefined;
  }

  /** Attend les écritures en cours (arrêt propre : plus aucun fichier temporaire après la fin). */
  flush(): Promise<void> {
    return this.queue;
  }

  async update(key: string, value: unknown): Promise<void> {
    assertKey(key);
    if (value === undefined) this.data.delete(key);
    else {
      // Refuse ce que JSON ne sait pas représenter fidèlement (fonctions, cycles…).
      if (JSON.stringify(value) === undefined) throw new Error("Valeur non sérialisable.");
      this.data.set(key, structuredClone(value));
    }
    const write = this.queue.then(() =>
      writeFileAtomic(this.path, JSON.stringify(Object.fromEntries(this.data), null, 2)),
    );
    this.queue = write.catch(() => undefined);
    return write;
  }
}

/** Chemins des fichiers du dossier de données. */
export const dataPaths = (dir: string) => ({
  state: join(dir, "state.json"),
  settings: join(dir, "settings.json"),
  secrets: join(dir, "secrets.json"),
  secretKey: join(dir, "secret.key"),
  auth: join(dir, "auth.json"),
});
