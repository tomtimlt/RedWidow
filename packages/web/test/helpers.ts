import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LabelPrefixContainer } from "@redwidow/core";
import type { EngineController, EngineControllerOptions } from "@redwidow/vscode/logic/controller";
import { WebSocket } from "ws";
import type { CockpitDocker } from "../src/config.js";
import { type ServerConfig, startWebServer, type WebServer } from "../src/index.js";

export const PASSWORD = "un-mot-de-passe-solide";

export interface Fixture {
  server: WebServer;
  dir: string;
  logs: string[];
  stderr: string[];
  /** Jeton de configuration, tant que le compte n'existe pas. */
  token: string;
  close(): Promise<void>;
}

/** Serveur éphémère sur un port libre, avec un dossier de données temporaire. */
export async function startFixture(overrides: Partial<ServerConfig> = {}): Promise<Fixture> {
  const dir = mkdtempSync(join(tmpdir(), "rw-web-"));
  const logs: string[] = [];
  const stderr: string[] = [];
  const server = await startWebServer({
    host: "127.0.0.1",
    port: 0,
    dataDir: join(dir, "data"),
    secureCookie: false,
    log: (line) => logs.push(line),
    stderr: (text) => stderr.push(text),
    ...overrides,
  });
  const token = server.setupToken ?? "";
  return {
    server,
    dir,
    logs,
    stderr,
    token,
    async close() {
      await server.close();
      // Le moteur du chat (processus enfant) peut encore écrire son journal pendant le délai de grâce
      // de l'arrêt (2 s, `killGraceMs`) : on réessaie plus longtemps pour éviter un ENOTEMPTY aléatoire.
      rmSync(dir, { recursive: true, force: true, maxRetries: 50, retryDelay: 100 });
    },
  };
}

export const form = (fields: Record<string, string>) => ({
  method: "POST",
  redirect: "manual" as const,
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString(),
});

/** Crée le compte et renvoie le cookie de session (`rw_session=…`). */
export async function setupAccount(f: Fixture): Promise<string> {
  const res = await fetch(
    `${f.server.url}/setup`,
    form({ token: f.token, password: PASSWORD, confirm: PASSWORD }),
  );
  if (res.status !== 303) throw new Error(`setup : statut ${res.status}`);
  return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

export interface WsClient {
  ws: WebSocket;
  frames: unknown[];
  send(frame: unknown): void;
  waitFor(predicate: (frame: unknown) => boolean, ms?: number): Promise<unknown>;
  closed: Promise<number>;
}

/** Ouvre un WebSocket authentifié (cookie) avec l'origine du serveur, sauf indication contraire. */
export function connectWs(
  f: Fixture,
  options: { cookie?: string; origin?: string | null; view?: string } = {},
): Promise<WsClient> {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.Cookie = options.cookie;
  const origin = options.origin === undefined ? f.server.url : options.origin;
  if (origin !== null) headers.Origin = origin;
  const ws = new WebSocket(
    `${f.server.url.replace("http", "ws")}/ws?view=${options.view ?? "chat"}`,
    {
      headers,
    },
  );
  const frames: unknown[] = [];
  const waiters: Array<() => void> = [];
  ws.on("message", (data) => {
    frames.push(JSON.parse(data.toString("utf8")));
    for (const w of waiters.splice(0)) w();
  });
  const closed = new Promise<number>((done) => ws.on("close", (code) => done(code)));
  return new Promise((resolve, reject) => {
    ws.once("error", reject);
    ws.once("open", () => {
      ws.off("error", reject);
      resolve({
        ws,
        frames,
        closed,
        send: (frame) => ws.send(typeof frame === "string" ? frame : JSON.stringify(frame)),
        waitFor: (predicate, ms = 2000) =>
          new Promise((done, fail) => {
            const timer = setTimeout(
              () => fail(new Error("délai dépassé en attendant une trame")),
              ms,
            );
            const check = () => {
              const hit = frames.find(predicate);
              if (hit !== undefined) {
                clearTimeout(timer);
                done(hit);
              } else waiters.push(check);
            };
            check();
          }),
      });
    });
  });
}

/** Statut HTTP du refus d'une mise à niveau WebSocket (0 si elle a réussi). */
export function upgradeStatus(
  f: Fixture,
  options: { cookie?: string; origin?: string | null; view?: string },
): Promise<number> {
  return connectWs(f, options).then(
    (client) => {
      client.ws.close();
      return 0;
    },
    (error: Error) => Number(/Unexpected server response: (\d+)/.exec(error.message)?.[1] ?? -1),
  );
}

export const until = async (condition: () => boolean, ms = 2000): Promise<void> => {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error("condition non atteinte");
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** Faux client Docker en mémoire : liste, identité, démarrage, arrêt, suppression et création Kali. */
export const ID = (n: number) =>
  String(n)
    .repeat(64)
    .slice(0, 64)
    .replace(/[^a-f0-9]/g, "a");

/** Faux client Docker en mémoire : liste, identité, démarrage, arrêt et suppression. */
export function fakeDocker(rows: LabelPrefixContainer[]) {
  const calls: string[] = [];
  const failRm = { value: false };
  const kali = {
    created: [] as { image: string; name: string; source: string }[],
    /** Si défini, `createKaliContainer` attend ce délai (ou l'annulation) avant de répondre. */
    gate: null as Promise<void> | null,
    onSource: null as ((source: string) => void) | null,
    images: [] as { id: string; repository: string; tag: string }[],
  };
  const docker: CockpitDocker = {
    images: async () => kali.images.map((i) => ({ ...i }) as never),
    createKaliContainer: async ({ image, name, source, signal }) => {
      kali.created.push({ image, name, source });
      kali.onSource?.(source);
      await new Promise<void>((resolve, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        void (kali.gate ?? Promise.resolve()).then(() => resolve());
      });
      rows.push({ name, image, state: "running", family: "kali", workspace: source });
      return ID(rows.length);
    },
    listLabelPrefix: async () => rows.map((r) => ({ ...r })),
    inspect: async (name) => {
      const i = rows.findIndex((r) => r.name === name || ID(rows.indexOf(r) + 1) === name);
      const row = rows[i];
      if (!row) throw new Error("absent");
      return [{ Id: ID(i + 1), Name: `/${row.name}`, State: { Running: row.state === "running" } }];
    },
    start: async (name) => {
      calls.push(`start:${name}`);
      const row = rows.find((r) => r.name === name);
      if (row) row.state = "running";
    },
    stop: async (name) => {
      calls.push(`stop:${name}`);
      const row = rows.find((r) => r.name === name);
      if (row) row.state = "stopped";
    },
    rm: async (id) => {
      calls.push(`rm:${id}`);
      if (failRm.value) throw new Error("échec");
      const i = rows.findIndex((_, k) => ID(k + 1) === id);
      if (i >= 0) rows.splice(i, 1);
    },
  };
  return { docker, rows, calls, failRm, kali };
}

/** Moteur factice : aucun processus, les appels sont consignés. */
export function fakeEngine() {
  const calls: string[] = [];
  const create = (_options: EngineControllerOptions): EngineController => ({
    start: async () => void calls.push("start"),
    models: async () => [],
    prompt: (text) => void calls.push(`prompt:${text}`),
    answer: () => void calls.push("answer"),
    abort: () => void calls.push("abort"),
    dispose: () => void calls.push("dispose"),
    kill: () => void calls.push("kill"),
    bypass: () => 1,
    exited: Promise.resolve(),
  });
  return { calls, create };
}
