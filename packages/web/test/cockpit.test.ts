import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LabelPrefixContainer } from "@redwidow/core";
import { afterEach, describe, expect, it } from "vitest";
import type { CockpitDocker } from "../src/config.js";
import { parseCockpitWebMessage } from "../src/views.js";
import {
  connectWs,
  type Fixture,
  setupAccount,
  startFixture,
  until,
  type WsClient,
} from "./helpers.js";

let f: Fixture;
let cfg: string;
afterEach(async () => {
  await f?.close();
  if (cfg) rmSync(cfg, { recursive: true, force: true });
});

const ID = (n: number) =>
  String(n)
    .repeat(64)
    .slice(0, 64)
    .replace(/[^a-f0-9]/g, "a");

/** Faux client Docker en mémoire : liste, identité, démarrage, arrêt et suppression. */
function fakeDocker(rows: LabelPrefixContainer[]) {
  const calls: string[] = [];
  const failRm = { value: false };
  const docker: CockpitDocker = {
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
  return { docker, rows, calls, failRm };
}

interface Setup {
  client: WsClient;
  fake: ReturnType<typeof fakeDocker>;
  boxes: string;
  answer: { value: string | null };
  ops: () => { stage?: string; error?: string; busy?: boolean }[];
}

/** Serveur avec faux Docker ; les dialogues reçoivent `answer.value` (le « navigateur »). */
async function setup(make: (boxes: string, dir: string) => LabelPrefixContainer[]): Promise<Setup> {
  cfg = mkdtempSync(join(tmpdir(), "rw-cfg-"));
  let fake!: ReturnType<typeof fakeDocker>;
  f = await startFixture({
    cockpit: {
      createDocker: () => fake.docker,
      resolveBin: () => "/usr/bin/docker",
      configDir: cfg,
    },
  });
  const boxes = join(f.dir, "data", "boxes");
  fake = fakeDocker(make(boxes, f.dir));
  const cookie = await setupAccount(f);
  const client = await connectWs(f, { cookie, view: "cockpit" });
  const answer: { value: string | null } = { value: null };
  client.ws.on("message", (data) => {
    const frame = JSON.parse(data.toString("utf8")) as { msg?: { type?: string; id?: string } };
    if (frame.msg?.type === "rw.dialog")
      client.send({
        view: "cockpit",
        msg: { type: "rw.dialogResult", id: frame.msg.id, value: answer.value },
      });
  });
  const ops = () =>
    client.frames
      .map((fr) => (fr as { msg: { type?: string } }).msg)
      .filter((m) => m.type === "operation") as ReturnType<Setup["ops"]>;
  return { client, fake, boxes, answer, ops };
}

const box = (name: string, workspace?: string, state: "running" | "stopped" = "running") =>
  ({
    name,
    image: "kali:1",
    state,
    family: "kali",
    ...(workspace === undefined ? {} : { workspace }),
  }) as LabelPrefixContainer;

const folder = (boxes: string, name: string): string => {
  const dir = join(boxes, name);
  mkdirSync(join(dir, "outputs"), { recursive: true });
  writeFileSync(join(dir, "outputs", "a.txt"), "x");
  return dir;
};

const destroyDone = (s: Setup) => until(() => s.ops().some((o) => o.busy === false));
const lastOp = (s: Setup) =>
  s
    .ops()
    .filter((o) => o.busy === false)
    .at(-1);

describe("validateur de la vue cockpit", () => {
  it("accepte l'ensemble du lot et refuse le reste", () => {
    for (const m of [{ type: "ready" }, { type: "refresh" }])
      expect(parseCockpitWebMessage(m)).toEqual(m);
    for (const type of ["start", "stop", "remove", "copyExec"])
      expect(parseCockpitWebMessage({ type, name: "kali-1" })).toEqual({ type, name: "kali-1" });
    expect(parseCockpitWebMessage({ type: "createKali", image: "x", name: "" })).toEqual({
      type: "unsupported",
    });
    expect(parseCockpitWebMessage({ type: "terminal" })).toEqual({ type: "unsupported" });
    // Un chemin ou une commande ne passe pas, ni un champ en plus.
    for (const bad of [
      { type: "start", name: "/etc" },
      { type: "remove", name: "../x" },
      { type: "copyExec", name: "a b; rm -rf /" },
      { type: "start", name: "kali-1", path: "/etc" },
      { type: "copyExec", name: "kali-1", command: "id" },
      { type: "rendered" },
      { type: "inconnu" },
    ])
      expect(parseCockpitWebMessage(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe("vue cockpit : routage et lecture", () => {
  it("ignore createKali sans toucher à Docker, et un message cockpit sur la vue chat", async () => {
    const s = await setup(() => [box("kali-1")]);
    s.client.send({ view: "cockpit", msg: { type: "createKali", image: "kali:1", name: "n" } });
    await until(() => f.logs.some((l) => l.includes("non prise en charge")));
    expect(s.fake.calls).toEqual([]);
    expect(lastOp(s)?.stage).toBe("Action non disponible");
    const cookie = await setupAccountCookie();
    const chat = await connectWs(f, { cookie, view: "chat" });
    chat.send({ view: "chat", msg: { type: "remove", name: "kali-1" } });
    chat.send({ view: "chat", msg: { type: "copyExec", name: "kali-1" } });
    await until(() => f.logs.filter((l) => l.includes("vue chat : message invalide")).length >= 1);
    await new Promise((r) => setTimeout(r, 50));
    expect(s.fake.calls).toEqual([]);
    expect(s.fake.rows).toHaveLength(1);
    chat.ws.close();
  });

  it("envoie la liste avec l'état du dossier d'échange et les capacités du web", async () => {
    const s = await setup((boxes) => [
      box("kali-ok", folder(boxes, "kali-ok")),
      box("kali-legacy", "/tmp"),
      box("kali-none"),
    ]);
    s.client.send({ view: "cockpit", msg: { type: "ready" } });
    const frame = (await s.client.waitFor(
      (fr) => (fr as { msg: { type?: string } }).msg.type === "view",
    )) as {
      msg: {
        capabilities: unknown;
        containers: { name: string; exchange: string }[];
      };
    };
    expect(frame.msg.capabilities).toEqual({
      terminal: false,
      copyExec: true,
      createExegol: false,
    });
    const by = Object.fromEntries(frame.msg.containers.map((c) => [c.name, c.exchange]));
    expect(by).toEqual({ "kali-ok": "ok", "kali-legacy": "legacy", "kali-none": "missing" });
  });

  it("démarre et arrête une boîte listée seulement", async () => {
    const s = await setup(() => [box("kali-1", undefined, "stopped")]);
    s.client.send({ view: "cockpit", msg: { type: "start", name: "kali-1" } });
    await until(() => s.fake.calls.includes("start:kali-1"));
    await destroyDone(s);
    s.client.send({ view: "cockpit", msg: { type: "stop", name: "kali-1" } });
    await until(() => s.fake.calls.includes("stop:kali-1"));
    s.client.send({ view: "cockpit", msg: { type: "start", name: "absente" } });
    await until(() => s.ops().some((o) => o.error?.includes("introuvable")));
    expect(s.fake.calls).toEqual(["start:kali-1", "stop:kali-1"]);
  });

  it("n'affiche pas le détail d'une erreur Docker", async () => {
    const s = await setup(() => [box("kali-1")]);
    s.fake.docker.stop = async () => {
      throw new Error("permission denied /var/run/docker.sock SECRET");
    };
    s.client.send({ view: "cockpit", msg: { type: "stop", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.stage === "Échec de l'opération"));
    expect(JSON.stringify(s.ops())).not.toContain("SECRET");
  });
});

// Le cookie de la session de test : un second onglet (vue chat) réutilise la même session.
async function setupAccountCookie(): Promise<string> {
  const res = await fetch(`${f.server.url}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: "un-mot-de-passe-solide" }).toString(),
  });
  return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

describe("copie de la commande", () => {
  it("renvoie docker exec construit par le serveur, sans l'exécuter", async () => {
    const s = await setup(() => [box("kali-1")]);
    s.client.send({ view: "cockpit", msg: { type: "copyExec", name: "kali-1" } });
    const frame = (await s.client.waitFor(
      (fr) => (fr as { msg: { type?: string } }).msg.type === "rw.copyText",
    )) as { msg: { text: string } };
    expect(frame.msg.text).toBe("docker exec -it kali-1 bash");
    expect(s.fake.calls).toEqual([]);
  });

  it("refuse un nom absent de la liste", async () => {
    const s = await setup(() => [box("kali-1")]);
    s.client.send({ view: "cockpit", msg: { type: "copyExec", name: "fantome" } });
    await until(() => s.ops().some((o) => o.error?.includes("introuvable")));
    expect(
      s.client.frames.some((fr) => (fr as { msg: { type?: string } }).msg.type === "rw.copyText"),
    ).toBe(false);
  });
});

describe("destruction d'une boîte", () => {
  it("saisie différente : ni conteneur ni dossier supprimés", async () => {
    const s = await setup((boxes) => [box("kali-1", folder(boxes, "kali-1"))]);
    s.answer.value = "autre";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.stage === "Opération annulée"));
    expect(s.fake.rows).toHaveLength(1);
    expect(s.fake.calls).toEqual([]);
    expect(existsSync(join(s.boxes, "kali-1", "outputs", "a.txt"))).toBe(true);
  });

  it("bonne saisie : supprime le conteneur puis le dossier d'échange", async () => {
    const s = await setup((boxes) => [box("kali-1", folder(boxes, "kali-1"))]);
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.stage?.startsWith("Boîte détruite")));
    expect(s.fake.rows).toHaveLength(0);
    expect(existsSync(join(s.boxes, "kali-1"))).toBe(false);
  });

  it("dossier en lien symbolique : conservé", async () => {
    const s = await setup((boxes, dir) => {
      const target = join(dir, "cible");
      mkdirSync(target);
      mkdirSync(boxes, { recursive: true });
      symlinkSync(target, join(boxes, "lien"));
      return [box("kali-1", join(boxes, "lien"))];
    });
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.error?.includes("conservé")));
    expect(s.fake.rows).toHaveLength(0);
    expect(existsSync(join(f.dir, "cible"))).toBe(true);
    expect(existsSync(join(s.boxes, "lien"))).toBe(true);
  });

  it("dossier hors de la racine des boîtes (ancien montage) : conservé", async () => {
    let outside = "";
    const s = await setup((_boxes, dir) => {
      outside = join(dir, "ailleurs");
      mkdirSync(outside);
      writeFileSync(join(outside, "x.txt"), "x");
      return [box("kali-1", outside)];
    });
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.error?.includes("ancien montage")));
    expect(existsSync(join(outside, "x.txt"))).toBe(true);
  });

  it("dossier monté par un autre conteneur : conservé", async () => {
    let shared = "";
    const s = await setup((boxes) => {
      shared = folder(boxes, "commun");
      return [box("kali-1", shared), box("kali-2", shared)];
    });
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.error?.includes("autre conteneur")));
    expect(s.fake.rows.map((r) => r.name)).toEqual(["kali-2"]);
    expect(existsSync(join(shared, "outputs", "a.txt"))).toBe(true);
  });

  it("échec de la suppression du conteneur : le dossier reste", async () => {
    const s = await setup((boxes) => [box("kali-1", folder(boxes, "kali-1"))]);
    s.fake.failRm.value = true;
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.stage === "Échec de l'opération"));
    expect(existsSync(join(s.boxes, "kali-1", "outputs", "a.txt"))).toBe(true);
  });

  it("ne suit pas un lien interne vers un dossier extérieur", async () => {
    let outsideFile = "";
    const s = await setup((boxes, dir) => {
      const ws = folder(boxes, "kali-1");
      const outside = join(dir, "exterieur");
      mkdirSync(outside);
      outsideFile = join(outside, "precieux.txt");
      writeFileSync(outsideFile, "à garder");
      symlinkSync(outside, join(ws, "lien-sortant"));
      return [box("kali-1", ws)];
    });
    s.answer.value = "kali-1";
    s.client.send({ view: "cockpit", msg: { type: "remove", name: "kali-1" } });
    await until(() => s.ops().some((o) => o.stage?.startsWith("Boîte détruite")));
    expect(existsSync(join(s.boxes, "kali-1"))).toBe(false);
    expect(existsSync(outsideFile)).toBe(true);
  });
});

describe("page de la vue", () => {
  it("sert le cockpit avec une CSP à nonce, cadrable par la coquille seulement", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const res = await fetch(`${f.server.url}/view/cockpit`, { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    const body = await res.text();
    expect(body).toContain("/media/cockpit.js");
    expect(body).toContain("/static/vscode-shim.js");
    expect(body).not.toMatch(/<script(?![^>]*nonce=)/);
  });
});
