import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureChatWorkspace } from "@redwidow/core";
import type { EngineController, EngineControllerOptions } from "@redwidow/vscode/logic/controller";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configFromEnv } from "../src/config.js";
import { startWebServer } from "../src/server.js";
import { connectWs, type Fixture, setupAccount, startFixture, until } from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

/** Moteur factice : aucun processus, les appels sont consignés. */
function fakeEngine() {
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

const frameOf = (type: string) => (frame: unknown) =>
  (frame as { msg?: { type?: string } }).msg?.type === type;

describe("gestionnaire de la vue chat", () => {
  it("reçoit un message validé ; un message invalide est rejeté avant lui", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const received: unknown[] = [];
    f.server.registry.register("chat", (message) => void received.push(message));
    const client = await connectWs(f, { cookie });
    client.send({ view: "chat", msg: { type: "stop" } });
    await until(() => received.length === 1);
    expect(received).toEqual([{ type: "stop" }]);
    client.send({ view: "chat", msg: { type: "send", text: "x", surprise: true } });
    client.send({ view: "chat", msg: { type: "inconnu" } });
    await until(() => f.logs.filter((l) => l.includes("message invalide")).length === 2);
    expect(received).toHaveLength(1);
    client.ws.close();
  });
});

describe("chat sur l'hôte web", () => {
  it("sans jeton : vue grisée et envoi refusé, sans plantage ni moteur", async () => {
    const engine = fakeEngine();
    f = await startFixture({ createController: engine.create });
    const cookie = await setupAccount(f);
    const client = await connectWs(f, { cookie });
    client.send({ view: "chat", msg: { type: "ready" } });
    const view = (await client.waitFor(
      (fr) =>
        frameOf("view")(fr) &&
        (fr as { msg: { view: { noProvider?: boolean } } }).msg.view.noProvider === true,
    )) as { msg: { view: { noProvider?: boolean; conversation: string } } };
    client.send({
      view: "chat",
      msg: {
        type: "send",
        text: "bonjour",
        requestId: "r-1",
        conversation: view.msg.view.conversation,
      },
    });
    const result = (await client.waitFor(frameOf("sendResult"))) as {
      msg: { accepted: boolean };
    };
    expect(result.msg.accepted).toBe(false);
    expect(engine.calls).toEqual([]);
    client.ws.close();
  });

  it("avec jeton : la consigne part au moteur ; le jeton ne revient jamais au navigateur", async () => {
    const engine = fakeEngine();
    f = await startFixture({ createController: engine.create });
    const cookie = await setupAccount(f);
    await f.server.host.secrets.store("redwidow.token", "sk-tres-secret");
    const client = await connectWs(f, { cookie });
    client.send({ view: "chat", msg: { type: "ready" } });
    const view = (await client.waitFor(frameOf("view"))) as {
      msg: { view: { conversation: string } };
    };
    client.send({
      view: "chat",
      msg: {
        type: "send",
        text: "salut",
        requestId: "r-2",
        conversation: view.msg.view.conversation,
      },
    });
    await client.waitFor(frameOf("sendResult"));
    expect(engine.calls).toContain("prompt:salut");
    expect(JSON.stringify(client.frames)).not.toContain("sk-tres-secret");
    expect(f.logs.join("\n")).not.toContain("sk-tres-secret");
    client.ws.close();
  });

  it("la fermeture du dernier onglet arrête le moteur et éteint le Bypass", async () => {
    const engine = fakeEngine();
    f = await startFixture({ createController: engine.create });
    const cookie = await setupAccount(f);
    await f.server.host.secrets.store("redwidow.token", "sk-x");
    const first = await connectWs(f, { cookie });
    const second = await connectWs(f, { cookie });
    first.send({ view: "chat", msg: { type: "ready" } });
    const view = (await first.waitFor(frameOf("view"))) as {
      msg: { view: { conversation: string } };
    };
    first.send({
      view: "chat",
      msg: { type: "send", text: "go", requestId: "r-3", conversation: view.msg.view.conversation },
    });
    await first.waitFor(frameOf("sendResult"));
    first.send({ view: "chat", msg: { type: "setBypass", enabled: true, durationMs: 60_000 } });
    await first.waitFor(
      (fr) => frameOf("bypass")(fr) && (fr as { msg: { armed?: boolean } }).msg.armed === true,
    );
    first.ws.close();
    await first.closed;
    await new Promise((r) => setTimeout(r, 100));
    // Un onglet reste ouvert : la session continue.
    expect(engine.calls).not.toContain("kill");
    second.ws.close();
    await until(() => engine.calls.includes("kill") || engine.calls.includes("dispose"));
    await until(() => f.logs.some((l) => l.includes("moteur arrêté")));
    // Reconnexion : un nouveau chat, Bypass éteint.
    const again = await connectWs(f, { cookie });
    again.send({ view: "chat", msg: { type: "ready" } });
    const bypass = (await again.waitFor(frameOf("bypass"))) as {
      msg: { on: boolean; armed: boolean };
    };
    expect(bypass.msg).toMatchObject({ on: false, armed: false });
    again.ws.close();
  });

  it("fonction propre à VS Code : message indisponible renvoyé par dialogue, pas de plantage", async () => {
    f = await startFixture({ createController: fakeEngine().create });
    const cookie = await setupAccount(f);
    const client = await connectWs(f, { cookie });
    client.send({ view: "chat", msg: { type: "openMonitor" } });
    const dialog = (await client.waitFor(frameOf("rw.dialog"))) as {
      msg: { message?: string };
    };
    expect(JSON.stringify(dialog)).toContain("indisponible dans l'interface web");
    client.ws.close();
  });
});

describe("icône du site", () => {
  it("répond sans contenu, sans session, pour garder la console du navigateur vide", async () => {
    f = await startFixture();
    const res = await fetch(`${f.server.url}/favicon.ico`);
    expect(res.status).toBe(204);
  });
});

describe("configuration", () => {
  it("sans REDWIDOW_WORKSPACE, aucun espace imposé ; explicite, il est résolu", () => {
    expect(configFromEnv({}).workspaceDir).toBeUndefined();
    expect(configFromEnv({ REDWIDOW_WORKSPACE: "/srv/projets" }).workspaceDir).toBe("/srv/projets");
  });
});

describe("dossier de travail du chat", () => {
  /** Moteur factice qui retient le dossier de travail reçu. */
  function cwdProbe() {
    const cwds: string[] = [];
    const engine = fakeEngine();
    const create = (options: EngineControllerOptions) => {
      cwds.push(options.cwd ?? "");
      return engine.create(options);
    };
    return { cwds, create };
  }

  async function openChat(f2: Fixture) {
    const cookie = await setupAccount(f2);
    const client = await connectWs(f2, { cookie });
    client.send({ view: "chat", msg: { type: "ready" } });
    const view = (await client.waitFor(frameOf("view"))) as {
      msg: { view: { conversation: string } };
    };
    return { client, conversation: view.msg.view.conversation };
  }

  it("par défaut : <données>/chat créé en 0o700, et c'est le dossier du moteur", async () => {
    const probe = cwdProbe();
    f = await startFixture({ createController: probe.create });
    const chat = join(f.dir, "data", "chat");
    expect(statSync(chat).mode & 0o777).toBe(0o700);
    expect(f.server.chatCwd).toBe(chat);
  });

  it("REDWIDOW_WORKSPACE explicite l'emporte et reste validé", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rw-ws-"));
    try {
      f = await startFixture({ workspaceDir: dir });
      expect(f.server.chatCwd).toBe(dir);
      expect(existsSync(join(f.dir, "data", "chat"))).toBe(false);
      await f.close();
      await expect(startFixture({ workspaceDir: join(dir, "absent") })).rejects.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un dossier neutre qui est un lien symbolique est refusé", async () => {
    const base = mkdtempSync(join(tmpdir(), "rw-lnk-"));
    try {
      mkdirSync(join(base, "data"), { mode: 0o700 });
      mkdirSync(join(base, "cible"));
      symlinkSync(join(base, "cible"), join(base, "data", "chat"));
      await expect(
        startWebServer({
          host: "127.0.0.1",
          port: 0,
          dataDir: join(base, "data"),
          secureCookie: false,
          log: () => {},
          stderr: () => {},
        }),
      ).rejects.toThrow();
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("un dataDir en lien symbolique est refusé sans rien créer", async () => {
    const base = mkdtempSync(join(tmpdir(), "rw-lnk-"));
    try {
      mkdirSync(join(base, "reel"));
      symlinkSync(join(base, "reel"), join(base, "data"));
      await expect(
        startWebServer({
          host: "127.0.0.1",
          port: 0,
          dataDir: join(base, "data"),
          secureCookie: false,
          log: () => {},
          stderr: () => {},
        }),
      ).rejects.toThrow();
      expect(existsSync(join(base, "reel", "chat"))).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("un dataDir sous un chemin sensible est refusé sans rien créer", async () => {
    const home = mkdtempSync(join(tmpdir(), "rw-home-"));
    vi.stubEnv("HOME", home);
    vi.stubEnv("USERPROFILE", home);
    try {
      mkdirSync(join(home, ".ssh"));
      await expect(ensureChatWorkspace(join(home, ".ssh", "data"))).rejects.toThrow();
      expect(existsSync(join(home, ".ssh", "data"))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("changement de projet : session arrêtée, recréée au tour suivant", async () => {
    const probe = cwdProbe();
    f = await startFixture({ createController: probe.create });
    await f.server.host.secrets.store("redwidow.token", "sk-x");
    const { client, conversation } = await openChat(f);
    let conv = conversation;
    const send = async (text: string, requestId: string) => {
      client.send({ view: "chat", msg: { type: "send", text, requestId, conversation: conv } });
      await client.waitFor(frameOf("sendResult"));
    };
    await send("un", "r-a");
    const before = probe.cwds.length;
    expect(f.server.restartChatForProject()).toBe(true);
    // La vue se réinitialise (nouvelle session, nouvelle conversation) puis le tour crée un moteur neuf.
    client.send({ view: "chat", msg: { type: "ready" } });
    const fresh = (await client.waitFor(
      (fr) =>
        frameOf("view")(fr) &&
        (fr as { msg: { view: { conversation: string } } }).msg.view.conversation !== conversation,
    )) as { msg: { view: { conversation: string } } };
    conv = fresh.msg.view.conversation;
    await send("deux", "r-b");
    await until(() => probe.cwds.length > before);
    expect(new Set(probe.cwds)).toEqual(new Set([join(f.dir, "data", "chat")]));
    client.ws.close();
  });
});
