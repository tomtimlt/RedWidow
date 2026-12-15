import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PendingApproval } from "@redwidow/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearClaudeToken,
  createHostChat,
  OPENAI_AUTH_MODE_KEY,
  OPENAI_TOKEN_KEY,
  promptClaudeToken,
  readClaudeToken,
  readOpenAiKey,
  TOKEN_KEY,
  TOKEN_KIND_KEY,
  UNAVAILABLE_IN_WEB,
} from "../src/logic/chat-host.js";
import type {
  EngineController,
  EngineControllerOptions,
  EngineHandlers,
} from "../src/logic/controller.js";
import type { Host, HostPickItem } from "../src/logic/host.js";

/** Hôte factice : coffre, état et dialogues en mémoire ; tout message de vue est consigné. */
function fakeHost(over: { inputs?: (string | undefined)[]; confirm?: boolean } = {}) {
  const secrets = new Map<string, string>();
  const state = new Map<string, unknown>();
  const posted: { view: string; message: Record<string, unknown> }[] = [];
  const infos: string[] = [];
  const warnings: string[] = [];
  const confirms: string[] = [];
  const inputs = [...(over.inputs ?? [])];
  const host: Host = {
    secrets: {
      get: async (k) => secrets.get(k),
      store: async (k, v) => void secrets.set(k, v),
      delete: async (k) => void secrets.delete(k),
    },
    state: {
      get: <T>(k: string) => state.get(k) as T | undefined,
      update: async (k, v) => void (v === undefined ? state.delete(k) : state.set(k, v)),
    },
    settings: { get: () => undefined, update: async () => {} },
    dialogs: {
      quickPick: async <T extends HostPickItem>(items: readonly T[]) => items[0],
      inputBox: async () => inputs.shift(),
      confirm: async (message) => {
        confirms.push(message);
        return over.confirm ?? false;
      },
      info: async (message) => void infos.push(message),
      warning: async (message) => void warnings.push(message),
      pickPath: async () => undefined,
    },
    openExternal: async () => false,
    workspaceFolder: () => "/w",
    postToView: (view, message) => {
      posted.push({ view, message: message as Record<string, unknown> });
      return true;
    },
  };
  return { host, secrets, state, posted, infos, warnings, confirms };
}

/** Contrôleur de moteur factice : le test joue le moteur. */
function fakeEngine() {
  const calls: unknown[][] = [];
  let handlers: EngineHandlers = {};
  const create = (options: EngineControllerOptions): EngineController => {
    handlers = options.handlers ?? {};
    return {
      start: async () => void calls.push(["start"]),
      models: async () => [],
      prompt: (text) => void calls.push(["prompt", text]),
      answer: (...a) => void calls.push(["answer", ...a]),
      abort: () => void calls.push(["abort"]),
      dispose: () => void calls.push(["dispose"]),
      kill: () => void calls.push(["kill"]),
      bypass: () => 1,
      exited: Promise.resolve(),
    };
  };
  return { calls, create, handlers: () => handlers };
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup(hostOver?: Parameters<typeof fakeHost>[0]) {
  const h = fakeHost(hostOver);
  const engine = fakeEngine();
  const dataDir = mkdtempSync(join(tmpdir(), "rw-chat-"));
  dirs.push(dataDir);
  const chat = createHostChat({
    host: h.host,
    cwd: "/w",
    enginePath: "/e.mjs",
    engineArgs: [],
    dataDir,
    createController: engine.create,
  });
  const replies: Record<string, unknown>[] = [];
  const reply = (m: unknown) => void replies.push(m as Record<string, unknown>);
  const views = () => h.posted.filter((p) => p.message.type === "view");
  const lastView = () =>
    views().at(-1)?.message.view as { conversation: string; noProvider?: boolean };
  return { ...h, engine, chat, replies, reply, lastView, dataDir };
}

const withToken = async (s: ReturnType<typeof setup>) => {
  await s.host.secrets.store(TOKEN_KEY, "sk-secret");
  await s.host.secrets.store(TOKEN_KIND_KEY, "subscription");
};

describe("jeton du compte (coffre de l'hôte)", () => {
  it("lit le jeton selon son type, sans jamais le mettre dans l'état", async () => {
    const { host, state } = fakeHost();
    expect(await readClaudeToken(host)).toBeUndefined();
    await host.secrets.store(TOKEN_KEY, "abc");
    expect(await readClaudeToken(host)).toEqual({
      auth: { name: "CLAUDE_CODE_OAUTH_TOKEN", value: "abc" },
      mode: "subscription",
    });
    await host.secrets.store(TOKEN_KIND_KEY, "api-key");
    expect((await readClaudeToken(host))?.auth?.name).toBe("ANTHROPIC_API_KEY");
    expect(JSON.stringify([...state])).not.toContain("abc");
  });

  it("clé OpenAI : seulement en mode « clé d'API »", async () => {
    const { host } = fakeHost();
    await host.secrets.store(OPENAI_TOKEN_KEY, "k");
    expect(await readOpenAiKey(host)).toBeUndefined();
    await host.state.update(OPENAI_AUTH_MODE_KEY, "api-key");
    expect((await readOpenAiKey(host))?.auth).toEqual({ name: "OPENAI_API_KEY", value: "k" });
  });

  it("saisie : enregistre le jeton nettoyé ; annulation ou vide : rien", async () => {
    const ok = fakeHost({ inputs: ["  sk-1  "] });
    expect(await promptClaudeToken(ok.host)).toBe(true);
    expect(ok.secrets.get(TOKEN_KEY)).toBe("sk-1");
    const empty = fakeHost({ inputs: ["   "] });
    expect(await promptClaudeToken(empty.host)).toBe(false);
    const cancelled = fakeHost({ inputs: [undefined] });
    expect(await promptClaudeToken(cancelled.host)).toBe(false);
    expect(cancelled.secrets.size).toBe(0);
    await clearClaudeToken(ok.host);
    expect(ok.secrets.size).toBe(0);
  });
});

describe("chat sur un hôte factice", () => {
  it("ignore un message invalide et n'ouvre aucune session", async () => {
    const s = setup();
    await s.chat.handle({ type: "send", text: "x", extra: 1 }, s.reply);
    await s.chat.handle("n'importe quoi", s.reply);
    expect(s.replies).toEqual([]);
    expect(s.chat.hasSession()).toBe(false);
  });

  it("ready : langue, Bypass éteint, vue ; sans jeton le chat est grisé", async () => {
    const s = setup();
    await s.chat.handle({ type: "ready" }, s.reply);
    expect(s.replies.map((r) => r.type)).toEqual(["locale", "bypass", "view"]);
    expect(s.replies[1]).toMatchObject({ on: false, armed: false });
    expect(s.lastView().noProvider).toBe(true);
  });

  it("envoi sans jeton : refusé, aucun moteur lancé", async () => {
    const s = setup();
    await s.chat.handle({ type: "ready" }, s.reply);
    await s.chat.handle(
      { type: "send", text: "bonjour", requestId: "r-1", conversation: s.lastView().conversation },
      s.reply,
    );
    expect(s.replies.at(-1)).toEqual({ type: "sendResult", requestId: "r-1", accepted: false });
    expect(s.engine.calls).toEqual([]);
  });

  it("envoi avec jeton : accepté, la consigne part au moteur", async () => {
    const s = setup();
    await withToken(s);
    await s.chat.handle({ type: "ready" }, s.reply);
    expect(s.lastView().noProvider).toBeFalsy();
    await s.chat.handle(
      { type: "send", text: "bonjour", requestId: "r-2", conversation: s.lastView().conversation },
      s.reply,
    );
    expect(s.replies.at(-1)).toEqual({ type: "sendResult", requestId: "r-2", accepted: true });
    expect(s.engine.calls).toContainEqual(["prompt", "bonjour"]);
  });

  it("approbation et arrêt : relayés au moteur ; un identifiant inconnu est sans effet", async () => {
    const s = setup();
    await withToken(s);
    await s.chat.handle({ type: "ready" }, s.reply);
    await s.chat.handle({ type: "send", text: "go" }, s.reply);
    s.engine.handlers().onApproval?.({
      toolUseId: "a",
      tool: "Bash",
      input: { command: "ls" },
      verdict: { decision: "ask", reason: { code: "bash.noRule" }, rule: null },
    } as unknown as PendingApproval);
    await s.chat.handle({ type: "approve", toolUseId: "zzz", choice: "once" }, s.reply);
    expect(s.engine.calls.some((c) => c[0] === "answer")).toBe(false);
    await s.chat.handle({ type: "approve", toolUseId: "a", choice: "deny" }, s.reply);
    expect(s.engine.calls.some((c) => c[0] === "answer" && c[1] === "a")).toBe(true);
    await s.chat.handle({ type: "stop" }, s.reply);
    expect(s.engine.calls.some((c) => c[0] === "abort")).toBe(true);
  });

  it("historique : l'index vit dans l'état de l'hôte, l'effacement demande confirmation", async () => {
    const s = setup({ confirm: false });
    await withToken(s);
    await s.chat.handle({ type: "ready" }, s.reply);
    await s.chat.handle({ type: "send", text: "garde-moi" }, s.reply);
    await vi.waitFor(() =>
      expect(JSON.stringify(s.state.get("redwidow.history.global.v1") ?? "")).toContain(
        "garde-moi",
      ),
    );
    await s.chat.handle({ type: "historyClear" }, s.reply);
    expect(s.confirms.length).toBe(1);
    expect(JSON.stringify(s.state.get("redwidow.history.global.v1"))).toContain("garde-moi");
  });

  it("fonction propre à VS Code : message « indisponible », pas de plantage", async () => {
    const s = setup();
    for (const type of ["openMonitor", "openKillchain", "openCockpit", "exportChat"])
      await s.chat.handle({ type }, s.reply);
    await s.chat.handle({ type: "watch", toolUseId: "t" }, s.reply);
    expect(s.infos).toEqual(Array(5).fill(UNAVAILABLE_IN_WEB));
  });

  it("mention de fichier refusée sans hôte riche ; la sortie reste servie", async () => {
    const s = setup();
    await s.chat.handle({ type: "ready" }, s.reply);
    await s.chat.handle(
      { type: "mentionAttach", requestId: "m-1", kind: "file", path: "a.txt" },
      s.reply,
    );
    expect(s.replies.at(-1)).toEqual({ type: "mentionRefused", requestId: "m-1", reason: "path" });
    await s.chat.handle({ type: "mentionQuery", query: "a" }, s.reply);
    expect(s.replies.at(-1)).toMatchObject({ type: "mentionResults", files: [] });
  });

  it("Bypass : demandé, poussé à la vue, puis éteint avec le moteur (jamais conservé)", async () => {
    const s = setup();
    await withToken(s);
    await s.chat.handle({ type: "ready" }, s.reply);
    await s.chat.handle({ type: "setBypass", enabled: true, durationMs: 60_000 }, s.reply);
    expect(s.posted.some((p) => p.message.type === "bypass" && p.message.armed === true)).toBe(
      true,
    );
    s.chat.dispose();
    expect(s.chat.hasSession()).toBe(false);
    // Rien de persisté : ni état ni coffre ne mentionnent le Bypass.
    expect(JSON.stringify([...s.state])).not.toMatch(/bypass/i);
    await s.chat.handle({ type: "ready" }, s.reply);
    expect(s.replies.filter((r) => r.type === "bypass").at(-1)).toMatchObject({
      on: false,
      armed: false,
    });
  });

  it("connexion du compte depuis le chat grisé : saisie masquée, jeton au coffre, pas dans une réponse", async () => {
    const s = setup({ inputs: ["sk-nouveau"] });
    await s.chat.handle({ type: "ready" }, s.reply);
    expect(s.lastView().noProvider).toBe(true);
    await s.chat.handle({ type: "addProvider" }, s.reply);
    expect(s.secrets.get(TOKEN_KEY)).toBe("sk-nouveau");
    await vi.waitFor(() => expect(s.lastView().noProvider).toBeFalsy());
    expect(JSON.stringify([s.replies, s.posted])).not.toContain("sk-nouveau");
  });
});
