import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { readJsonFile, tightenMode, writeFileAtomic } from "./files.js";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 1024;
const SESSION_TTL_MS = 12 * 3_600_000;
const MAX_SESSIONS = 100;

const N = 16_384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

const derive = (password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> =>
  new Promise((done, fail) =>
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_LENGTH,
      { N: n, r, p, maxmem: 128 * n * r * 2 },
      (error, key) => (error ? fail(error) : done(key)),
    ),
  );

/** Format : `scrypt$N$r$p$sel$empreinte` (base64). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [n, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![n, r, p].every((v) => Number.isInteger(v) && v > 0) || n > 1 << 20) return false;
  const expected = Buffer.from(parts[5] ?? "", "base64");
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await derive(password, Buffer.from(parts[4] ?? "", "base64"), n, r, p);
  return timingSafeEqual(actual, expected);
}

const sha256 = (text: string): Buffer => createHash("sha256").update(text).digest();

export type SetupResult = "ok" | "bad-token" | "weak-password" | "already-configured";

/**
 * Compte unique : jeton de configuration (premier lancement), mot de passe haché (scrypt) et
 * sessions en mémoire. Les sessions ne sont retrouvées que par l'empreinte du cookie.
 */
export class AuthService {
  private hash: string | undefined;
  private tokenDigest: Buffer | undefined;
  private readonly sessions = new Map<string, number>();

  private constructor(
    private readonly file: string,
    private readonly now: () => number,
  ) {}

  /** Charge le mot de passe ; s'il n'y en a pas, génère le jeton de configuration (128 bits ou plus). */
  static open(
    file: string,
    now: () => number = Date.now,
  ): { auth: AuthService; setupToken?: string } {
    const auth = new AuthService(file, now);
    const raw = readJsonFile(file) as { hash?: unknown } | undefined;
    if (raw !== undefined) {
      if (typeof raw?.hash !== "string")
        throw new Error(`Fichier d'authentification invalide : ${file}`);
      auth.hash = raw.hash;
      tightenMode(file);
      return { auth };
    }
    const setupToken = randomBytes(24).toString("base64url");
    auth.tokenDigest = sha256(setupToken);
    return { auth, setupToken };
  }

  hasPassword(): boolean {
    return this.hash !== undefined;
  }

  /** Échange le jeton contre un mot de passe. Le jeton ne sert qu'une fois. */
  async setup(token: string, password: string): Promise<SetupResult> {
    if (this.hash !== undefined || !this.tokenDigest) return "already-configured";
    if (!timingSafeEqual(sha256(token), this.tokenDigest)) return "bad-token";
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH)
      return "weak-password";
    const hash = await hashPassword(password);
    if (this.hash !== undefined) return "already-configured";
    await writeFileAtomic(this.file, JSON.stringify({ v: 1, hash }));
    this.hash = hash;
    this.tokenDigest = undefined;
    return "ok";
  }

  async verify(password: string): Promise<boolean> {
    if (this.hash === undefined || password.length > MAX_PASSWORD_LENGTH) return false;
    return verifyPassword(password, this.hash);
  }

  createSession(): string {
    this.pruneSessions();
    const token = randomBytes(32).toString("base64url");
    this.sessions.set(sha256(token).toString("hex"), this.now() + SESSION_TTL_MS);
    return token;
  }

  /** Valide un cookie ; prolonge la session (glissante). */
  validateSession(token: string | undefined): boolean {
    if (!token) return false;
    const key = sha256(token).toString("hex");
    const expires = this.sessions.get(key);
    if (expires === undefined) return false;
    if (expires <= this.now()) {
      this.sessions.delete(key);
      return false;
    }
    this.sessions.set(key, this.now() + SESSION_TTL_MS);
    return true;
  }

  destroySession(token: string | undefined): void {
    if (token) this.sessions.delete(sha256(token).toString("hex"));
  }

  get sessionTtlSeconds(): number {
    return SESSION_TTL_MS / 1000;
  }

  private pruneSessions(): void {
    const t = this.now();
    for (const [key, expires] of this.sessions) if (expires <= t) this.sessions.delete(key);
    // Borne dure : la plus ancienne est retirée.
    while (this.sessions.size >= MAX_SESSIONS) {
      const first = this.sessions.keys().next().value;
      if (first === undefined) break;
      this.sessions.delete(first);
    }
  }
}
