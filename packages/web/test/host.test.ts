import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { JsonFileStore } from "../src/json-store.js";
import { SecretVault } from "../src/secret-vault.js";
import { connectWs, type Fixture, setupAccount, startFixture, until } from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

const mode = (path: string) => statSync(path).mode & 0o777;

describe("secrets chiffrés", () => {
  it("chiffre au repos (AES-256-GCM), relit, supprime, en 0600", async () => {
    f = await startFixture();
    const { secrets } = f.server.host;
    await secrets.store("provider.key", "sk-ultra-secret-123");
    expect(await secrets.get("provider.key")).toBe("sk-ultra-secret-123");
    const file = join(f.dir, "data", "secrets.json");
    const raw = readFileSync(file, "utf8");
    expect(raw).not.toContain("sk-ultra-secret-123");
    expect(raw).toContain("provider.key");
    expect(mode(file)).toBe(0o600);
    expect(mode(join(f.dir, "data", "secret.key"))).toBe(0o600);
    await secrets.delete("provider.key");
    expect(await secrets.get("provider.key")).toBeUndefined();
    expect(await secrets.get("absent")).toBeUndefined();
  });

  it("survit à un redémarrage avec la même clé, pas avec une autre", async () => {
    f = await startFixture();
    await f.server.host.secrets.store("a", "valeur");
    const key = readFileSync(join(f.dir, "data", "secret.key"), "utf8");
    const path = join(f.dir, "data", "secrets.json");
    expect(await new SecretVault(path, Buffer.from(key, "base64")).get("a")).toBe("valeur");
    expect(await new SecretVault(path, Buffer.alloc(32, 7)).get("a")).toBeUndefined();
  });

  it("refuse qu'une entrée soit déplacée sous un autre nom", async () => {
    f = await startFixture();
    await f.server.host.secrets.store("a", "valeur-a");
    await f.server.host.secrets.store("b", "valeur-b");
    const path = join(f.dir, "data", "secrets.json");
    const data = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    data.b = data.a;
    writeFileSync(path, JSON.stringify(data));
    const key = Buffer.from(readFileSync(join(f.dir, "data", "secret.key"), "utf8"), "base64");
    expect(await new SecretVault(path, key).get("b")).toBeUndefined();
  });

  it("détecte une altération du chiffré", async () => {
    f = await startFixture();
    await f.server.host.secrets.store("a", "valeur-a");
    const path = join(f.dir, "data", "secrets.json");
    const data = JSON.parse(readFileSync(path, "utf8")) as Record<string, { data: string }>;
    const bytes = Buffer.from(data.a?.data ?? "", "base64");
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    (data.a as { data: string }).data = bytes.toString("base64");
    writeFileSync(path, JSON.stringify(data));
    const key = Buffer.from(readFileSync(join(f.dir, "data", "secret.key"), "utf8"), "base64");
    expect(await new SecretVault(path, key).get("a")).toBeUndefined();
  });

  it("prend la clé dans REDWIDOW_SECRET_KEY sans créer secret.key, et refuse une clé de mauvaise taille", async () => {
    const key = Buffer.alloc(32, 3).toString("base64");
    f = await startFixture({ secretKey: key });
    await f.server.host.secrets.store("a", "v");
    expect(() => statSync(join(f.dir, "data", "secret.key"))).toThrow();
    const path = join(f.dir, "data", "secrets.json");
    expect(await new SecretVault(path, Buffer.alloc(32, 3)).get("a")).toBe("v");
    await expect(startFixture({ secretKey: Buffer.alloc(16).toString("base64") })).rejects.toThrow(
      /32 octets/,
    );
  });

  it("refuse les noms de clé douteux", async () => {
    f = await startFixture();
    await expect(f.server.host.secrets.store("__proto__\n", "x")).rejects.toThrow();
    await expect(f.server.host.secrets.get("")).rejects.toThrow();
  });
});

describe("état et réglages", () => {
  it("persistent en JSON 0600 et se relisent", async () => {
    f = await startFixture();
    const { state, settings } = f.server.host;
    await state.update("chat.history", { a: [1, 2] });
    await settings.update("supervision", "strict");
    expect(state.get("chat.history")).toEqual({ a: [1, 2] });
    for (const name of ["state.json", "settings.json"])
      expect(mode(join(f.dir, "data", name))).toBe(0o600);
    expect(new JsonFileStore(join(f.dir, "data", "settings.json")).get("supervision")).toBe(
      "strict",
    );
    await settings.update("supervision", undefined);
    expect(settings.get("supervision")).toBeUndefined();
  });

  it("garde des écritures atomiques et ordonnées sous concurrence", async () => {
    f = await startFixture();
    const { state } = f.server.host;
    await Promise.all(Array.from({ length: 20 }, (_, i) => state.update(`k${i}`, i)));
    const stored = JSON.parse(readFileSync(join(f.dir, "data", "state.json"), "utf8")) as Record<
      string,
      number
    >;
    expect(Object.keys(stored)).toHaveLength(20);
  });

  it("rejette une clé qui ressemble à une pollution de prototype", async () => {
    f = await startFixture();
    expect(() => f.server.host.state.get("__proto__")).not.toThrow();
    await expect(f.server.host.state.update("../x", 1)).rejects.toThrow();
  });

  it("tous les fichiers du dossier de données sont en 0600", async () => {
    f = await startFixture();
    await setupAccount(f);
    await f.server.host.secrets.store("a", "b");
    await f.server.host.state.update("a", 1);
    await f.server.host.settings.update("a", 1);
    for (const name of ["auth.json", "secrets.json", "secret.key", "state.json", "settings.json"])
      expect(mode(join(f.dir, "data", name)), name).toBe(0o600);
  });

  it("resserre les droits d'un fichier existant trop ouvert", async () => {
    f = await startFixture();
    await f.server.host.state.update("a", 1);
    const path = join(f.dir, "data", "state.json");
    const { chmodSync } = await import("node:fs");
    chmodSync(path, 0o644);
    new JsonFileStore(path);
    expect(mode(path)).toBe(0o600);
  });
});

describe("dialogues", () => {
  const isDialog = (kind: string) => (fr: unknown) =>
    (fr as { msg?: { type?: string; kind?: string } }).msg?.type === "rw.dialog" &&
    (fr as { msg: { kind?: string } }).msg.kind === kind;

  async function open(overrides = {}) {
    f = await startFixture(overrides);
    const cookie = await setupAccount(f);
    return connectWs(f, { cookie });
  }

  it("fait l'aller-retour d'une confirmation", async () => {
    const client = await open();
    const pending = f.server.host.dialogs.confirm("Supprimer ?", { detail: "Définitif" });
    const frame = (await client.waitFor(isDialog("confirm"))) as {
      msg: { id: string; message: string; detail: string };
    };
    expect(frame.msg.message).toBe("Supprimer ?");
    expect(frame.msg.detail).toBe("Définitif");
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: frame.msg.id, value: true } });
    expect(await pending).toBe(true);
    expect(f.server.broker.size).toBe(0);
    client.ws.close();
  });

  it("renvoie l'élément choisi d'un quickPick et le texte d'une saisie", async () => {
    const client = await open();
    const items = [{ label: "un" }, { label: "deux", description: "d" }];
    const pick = f.server.host.dialogs.quickPick(items, { title: "Choix" });
    const a = (await client.waitFor(isDialog("quickPick"))) as {
      msg: { id: string; items: unknown[] };
    };
    expect(a.msg.items).toHaveLength(2);
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: a.msg.id, value: 1 } });
    expect(await pick).toBe(items[1]);
    const input = f.server.host.dialogs.inputBox({ prompt: "Nom ?" });
    const b = (await client.waitFor(isDialog("inputBox"))) as { msg: { id: string } };
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: b.msg.id, value: "Ada" } });
    expect(await input).toBe("Ada");
    client.ws.close();
  });

  it("traite refus, réponse invalide ou identifiant inconnu comme une annulation ou l'ignore", async () => {
    const client = await open();
    const no = f.server.host.dialogs.confirm("?");
    const a = (await client.waitFor(isDialog("confirm"))) as { msg: { id: string } };
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: "inconnu", value: true } });
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: a.msg.id, value: "oui" } });
    expect(await no).toBe(false);
    const pick = f.server.host.dialogs.quickPick([{ label: "x" }]);
    const b = (await client.waitFor((fr) => isDialog("quickPick")(fr))) as { msg: { id: string } };
    client.send({ view: "chat", msg: { type: "rw.dialogResult", id: b.msg.id, value: 99 } });
    expect(await pick).toBeUndefined();
    client.ws.close();
  });

  it("expire après le délai et demande au navigateur de fermer la modale", async () => {
    const client = await open({ dialogTimeoutMs: 60 });
    const result = await f.server.host.dialogs.inputBox({ prompt: "vite" });
    expect(result).toBeUndefined();
    await client.waitFor(
      (fr) => (fr as { msg?: { type?: string } }).msg?.type === "rw.dialogCancel",
    );
    expect(f.server.broker.size).toBe(0);
    client.ws.close();
  });

  it("peut être annulé par un signal, et se résout si le navigateur se déconnecte", async () => {
    const client = await open();
    const controller = new AbortController();
    const aborted = f.server.broker.ask("confirm", { message: "x" }, (v) => v, {
      signal: controller.signal,
    });
    await client.waitFor(isDialog("confirm"));
    controller.abort();
    expect(await aborted).toBeUndefined();
    const dropped = f.server.host.dialogs.confirm("encore");
    await until(() => f.server.broker.size === 1);
    client.ws.close();
    expect(await dropped).toBe(false);
  });

  it("répond tout de suite (annulation) quand aucun navigateur n'est connecté", async () => {
    f = await startFixture();
    expect(await f.server.host.dialogs.confirm("seul ?")).toBe(false);
    expect(await f.server.host.dialogs.info("m", "OK")).toBeUndefined();
  });

  it("n'accepte la réponse que du client interrogé", async () => {
    f = await startFixture({ dialogTimeoutMs: 300 });
    const cookie = await setupAccount(f);
    const first = await connectWs(f, { cookie });
    const second = await connectWs(f, { cookie });
    // Le second a parlé en dernier : c'est lui qu'on interroge.
    second.send({ view: "chat", msg: { type: "openMonitor" } });
    await until(() => f.logs.some((l) => l.includes("aucun gestionnaire")));
    const pending = f.server.host.dialogs.confirm("?");
    const frame = (await second.waitFor(isDialog("confirm"))) as { msg: { id: string } };
    first.send({ view: "chat", msg: { type: "rw.dialogResult", id: frame.msg.id, value: true } });
    expect(await pending).toBe(false); // l'usurpation est ignorée, le délai joue
    first.ws.close();
    second.ws.close();
  });

  it("vérifie côté serveur le chemin choisi", async () => {
    const client = await open();
    const dir = join(f.dir, "projet");
    mkdirSync(dir);
    const ask = async (
      value: unknown,
      opts: Parameters<Fixture["server"]["host"]["dialogs"]["pickPath"]>[0],
    ) => {
      const pending = f.server.host.dialogs.pickPath(opts);
      const frame = (await client.waitFor((fr) => isDialog("pickPath")(fr) && !seen.has(fr))) as {
        msg: { id: string };
      };
      seen.add(frame);
      client.send({ view: "chat", msg: { type: "rw.dialogResult", id: frame.msg.id, value } });
      return pending;
    };
    const seen = new Set<unknown>();
    expect(await ask(dir, { canSelectFolders: true, canSelectFiles: false })).toBe(dir);
    expect(await ask(dir, { canSelectFiles: true })).toBeUndefined(); // un dossier n'est pas un fichier
    expect(await ask(join(dir, "absent"), { canSelectFolders: true })).toBeUndefined();
    expect(await ask("relatif/chemin", { canSelectFolders: true })).toBeUndefined();
    client.ws.close();
  });

  it("n'ouvre dans le navigateur que des adresses http(s) ou mailto", async () => {
    const client = await open();
    expect(await f.server.host.openExternal("javascript:alert(1)")).toBe(false);
    expect(await f.server.host.openExternal("file:///etc/passwd")).toBe(false);
    expect(await f.server.host.openExternal("pas une url")).toBe(false);
    expect(await f.server.host.openExternal("https://example.com/a")).toBe(true);
    const frame = (await client.waitFor(
      (fr) => (fr as { msg?: { type?: string } }).msg?.type === "rw.openExternal",
    )) as {
      msg: { url: string };
    };
    expect(frame.msg.url).toBe("https://example.com/a");
    client.ws.close();
  });
});
