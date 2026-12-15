import type { EngineController, EngineControllerOptions } from "@redwidow/vscode/logic/controller";
import { afterEach, describe, expect, it } from "vitest";
import { configFromEnv } from "../src/config.js";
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
  it("l'espace de travail par défaut est le dossier courant", () => {
    expect(configFromEnv({}).workspaceDir).toBe(process.cwd());
    expect(configFromEnv({ REDWIDOW_WORKSPACE: "/srv/projets" }).workspaceDir).toBe("/srv/projets");
  });
});
