import { afterEach, describe, expect, it } from "vitest";
import {
  connectWs,
  type Fixture,
  setupAccount,
  startFixture,
  until,
  upgradeStatus,
} from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

describe("mise à niveau WebSocket", () => {
  it("est refusée sans cookie ou avec un cookie invalide", async () => {
    f = await startFixture();
    await setupAccount(f);
    expect(await upgradeStatus(f, {})).toBe(401);
    expect(await upgradeStatus(f, { cookie: "rw_session=invalide" })).toBe(401);
  });

  it("est refusée si l'origine ne correspond pas à l'hôte ou manque", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    expect(await upgradeStatus(f, { cookie, origin: "http://evil.example" })).toBe(403);
    expect(await upgradeStatus(f, { cookie, origin: "http://127.0.0.1:1" })).toBe(403);
    expect(await upgradeStatus(f, { cookie, origin: "pas une url" })).toBe(403);
    expect(await upgradeStatus(f, { cookie, origin: null })).toBe(403);
  });

  it("est refusée pour une vue hors liste ou un autre chemin", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    expect(await upgradeStatus(f, { cookie, view: "inconnue" })).toBe(400);
    expect(await upgradeStatus(f, { cookie, view: "constructor" })).toBe(400);
  });

  it("aboutit avec cookie et origine corrects", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    expect(await upgradeStatus(f, { cookie })).toBe(0);
  });

  it("est coupée à la déconnexion", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const client = await connectWs(f, { cookie });
    await fetch(`${f.server.url}/logout`, {
      method: "POST",
      redirect: "manual",
      headers: { Cookie: cookie },
    });
    expect(await client.closed).toBe(4401);
  });
});

describe("trames", () => {
  async function withHandler(overrides = {}) {
    f = await startFixture(overrides);
    const cookie = await setupAccount(f);
    const received: unknown[] = [];
    f.server.registry.register("chat", (message) => {
      received.push(message);
    });
    const client = await connectWs(f, { cookie });
    // Trame témoin : prouve que les trames précédentes ont été traitées (ordre conservé).
    const flush = async () => {
      const before = received.length;
      client.send({ view: "chat", msg: { type: "openMonitor" } });
      await until(() => received.length > before);
    };
    return { client, received, flush };
  }

  it("route un message valide de la vue chat vers son gestionnaire, après validation", async () => {
    const { client, received, flush } = await withHandler();
    client.send({ view: "chat", msg: { type: "openMonitor" } });
    await flush();
    expect(received[0]).toEqual({ type: "openMonitor" });
    client.ws.close();
  });

  it("ignore un message invalide sans le journaliser", async () => {
    const { client, received, flush } = await withHandler();
    client.send({ view: "chat", msg: { type: "send", text: "SECRET-CONTENU", extra: 1 } });
    client.send({ view: "chat", msg: { type: "inconnu" } });
    client.send({ view: "chat", msg: "texte" });
    await flush();
    expect(received).toEqual([{ type: "openMonitor" }]);
    const logs = f.logs.join("\n");
    expect(logs).toContain("message invalide ignoré");
    expect(logs).not.toContain("SECRET-CONTENU");
    client.ws.close();
  });

  it("ignore une trame trop grande, sans fermer la connexion ni journaliser son contenu", async () => {
    const { client, received, flush } = await withHandler({ maxFrameBytes: 1024 });
    client.send({
      view: "chat",
      msg: { type: "exportText", text: `GROS-CONTENU${"x".repeat(3000)}` },
    });
    await flush();
    expect(received).toEqual([{ type: "openMonitor" }]);
    expect(f.logs.join("\n")).toContain("trame trop grande ignorée");
    expect(f.logs.join("\n")).not.toContain("GROS-CONTENU");
    client.ws.close();
  });

  it("ignore une vue inconnue, une autre vue, du binaire, du non-JSON et une forme erronée", async () => {
    const { client, received, flush } = await withHandler();
    client.send({ view: "inconnue", msg: { type: "openMonitor" } });
    client.send({ view: "sessions", msg: { type: "openMonitor" } });
    client.send({ view: "chat", msg: { type: "openMonitor" }, extra: true });
    client.send({ view: "chat" });
    client.send("pas du json");
    client.send("[1,2]");
    client.ws.send(Buffer.from([1, 2, 3]));
    await flush();
    expect(received).toEqual([{ type: "openMonitor" }]);
    const logs = f.logs.join("\n");
    expect(logs).toContain("vue inconnue ignorée");
    expect(logs).toContain("autre vue ignorée");
    expect(logs).toContain("trame binaire ignorée");
    client.ws.close();
  });

  it("n'accepte aucun message pour une vue sans validateur ni gestionnaire", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    expect(() => f.server.registry.register("sessions", () => undefined)).toThrow(/validateur/);
    const client = await connectWs(f, { cookie, view: "sessions" });
    client.send({ view: "sessions", msg: { type: "x" } });
    await until(() => f.logs.some((l) => l.includes("aucun gestionnaire")));
    client.ws.close();
  });

  it("accepte un gestionnaire de test avec son propre validateur", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const got: unknown[] = [];
    f.server.registry.register(
      "sessions",
      (m: { ping: number }, ctx) => {
        got.push(m);
        ctx.reply({ pong: m.ping });
      },
      (raw) =>
        typeof raw === "object" &&
        raw !== null &&
        typeof (raw as { ping?: unknown }).ping === "number"
          ? (raw as { ping: number })
          : null,
    );
    const client = await connectWs(f, { cookie, view: "sessions" });
    client.send({ view: "sessions", msg: { ping: 7 } });
    const reply = await client.waitFor((fr) => (fr as { msg?: { pong?: number } }).msg?.pong === 7);
    expect(reply).toEqual({ view: "sessions", msg: { pong: 7 } });
    client.ws.close();
  });

  it("envoie les messages de l'hôte aux onglets de la vue", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const chat = await connectWs(f, { cookie, view: "chat" });
    const studio = await connectWs(f, { cookie, view: "studio" });
    expect(f.server.host.postToView("chat", { type: "locale", locale: "fr" })).toBe(true);
    expect(f.server.host.postToView("program", { type: "x" })).toBe(false);
    expect(f.server.host.postToView("pas-une-vue", {})).toBe(false);
    await chat.waitFor((fr) => (fr as { msg?: { type?: string } }).msg?.type === "locale");
    expect(studio.frames).toEqual([]);
    chat.ws.close();
    studio.ws.close();
  });
});
