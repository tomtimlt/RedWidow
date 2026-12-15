import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync } from "node:fs";
import { chmod, rename, unlink, writeFile } from "node:fs/promises";

/** Crée le dossier de données (0700) s'il manque. */
export function ensureDataDir(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
}

/**
 * Écriture atomique en 0600 : fichier temporaire dans le même dossier, puis `rename`.
 * Le mode est reposé après coup (le `umask` peut le restreindre, jamais l'élargir ici).
 */
export async function writeFileAtomic(path: string, data: string): Promise<void> {
  const tmp = `${path}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, data, { mode: 0o600 });
    await chmod(tmp, 0o600);
    await rename(tmp, path);
  } catch (error) {
    await unlink(tmp).catch(() => undefined);
    throw error;
  }
}

/** Lit un fichier JSON ; `undefined` s'il n'existe pas. Un fichier illisible lève une erreur claire. */
export function readJsonFile(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`Fichier de données illisible (JSON invalide) : ${path}`);
  }
}

/** Resserre les droits d'un fichier existant (0600), sans effet s'il n'existe pas. */
export function tightenMode(path: string): void {
  try {
    chmodSync(path, 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
