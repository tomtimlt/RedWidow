import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readJsonFile, tightenMode, writeFileAtomic } from "./files.js";
import { assertKey } from "./json-store.js";

interface Entry {
  iv: string;
  tag: string;
  data: string;
}

/** Décode une clé AES-256 en base64 (32 octets exactement). */
export function parseSecretKey(text: string): Buffer {
  const key = Buffer.from(text.trim(), "base64");
  if (key.length !== 32)
    throw new Error("La clé des secrets doit être 32 octets encodés en base64 (AES-256).");
  return key;
}

/**
 * Charge la clé : variable d'environnement si fournie, sinon fichier `secret.key` (0600), généré
 * au premier lancement.
 */
export function loadSecretKey(envValue: string | undefined, keyFile: string): Buffer {
  if (envValue !== undefined && envValue.trim() !== "") return parseSecretKey(envValue);
  if (existsSync(keyFile)) {
    tightenMode(keyFile);
    return parseSecretKey(readFileSync(keyFile, "utf8"));
  }
  const key = randomBytes(32);
  writeFileSync(keyFile, key.toString("base64"), { mode: 0o600, flag: "wx" });
  return key;
}

/**
 * Secrets chiffrés au repos : AES-256-GCM, IV aléatoire par entrée, nom de la clé lié en données
 * authentifiées (impossible de permuter deux entrées dans le fichier).
 */
export class SecretVault {
  private readonly entries = new Map<string, Entry>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly path: string,
    private readonly key: Buffer,
  ) {
    if (key.length !== 32) throw new Error("Clé AES-256 invalide.");
    const raw = readJsonFile(path);
    if (raw !== undefined) {
      if (typeof raw !== "object" || raw === null || Array.isArray(raw))
        throw new Error(`Fichier de secrets invalide : ${path}`);
      for (const [name, entry] of Object.entries(raw)) {
        const e = entry as Partial<Entry>;
        if (typeof e?.iv === "string" && typeof e.tag === "string" && typeof e.data === "string")
          this.entries.set(name, { iv: e.iv, tag: e.tag, data: e.data });
      }
      tightenMode(path);
    }
  }

  async get(name: string): Promise<string | undefined> {
    assertKey(name);
    const entry = this.entries.get(name);
    if (!entry) return undefined;
    try {
      const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(entry.iv, "base64"));
      decipher.setAAD(Buffer.from(name, "utf8"));
      decipher.setAuthTag(Buffer.from(entry.tag, "base64"));
      return Buffer.concat([
        decipher.update(Buffer.from(entry.data, "base64")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      // Ne jamais exposer la cause (clé erronée ou fichier altéré) : le secret est simplement absent.
      return undefined;
    }
  }

  /** Attend les écritures en cours (arrêt propre). */
  idle(): Promise<void> {
    return this.queue;
  }

  async store(name: string, value: string): Promise<void> {
    assertKey(name);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(name, "utf8"));
    const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    this.entries.set(name, {
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      data: data.toString("base64"),
    });
    return this.flush();
  }

  async delete(name: string): Promise<void> {
    assertKey(name);
    this.entries.delete(name);
    return this.flush();
  }

  private flush(): Promise<void> {
    const write = this.queue.then(() =>
      writeFileAtomic(this.path, JSON.stringify(Object.fromEntries(this.entries), null, 2)),
    );
    this.queue = write.catch(() => undefined);
    return write;
  }
}
