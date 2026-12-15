import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  adoptProjectDirectory,
  createManagedProject,
  type LabelPrefixContainer,
  readProjects,
} from "@redwidow/core";
import { afterEach, describe, expect, it } from "vitest";
import { parseCockpitWebMessage } from "../src/views.js";
import {
  connectWs,
  type Fixture,
  fakeDocker,
  fakeEngine,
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

const UUID = "123e4567-e89b-42d3-a456-426614174000";
const frameOf = (type: string) => (frame: unknown) =>
  (frame as { msg?: { type?: string } }).msg?.type === type;

describe("validateur : lot 4 du cockpit web", () => {
  it("accepte création de boîte Kali, projets, annulation et accusé de rendu", () => {
    for (const m of [
      { type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" },
      { type: "createKali", image: "redwidow/kali:complete-1", name: "kali-3" },
      { type: "createProject", name: "Mission_1" },
      { type: "activateProject", projectId: UUID },
      { type: "deleteProject", projectId: UUID },
      { type: "cancelOperation" },
      { type: "listImages" },
      { type: "rendered" },
    ])
      expect(parseCockpitWebMessage(m), JSON.stringify(m)).toEqual(m);
  });

  it("refuse tout chemin, volume ou source, un nom invalide et un identifiant libre", () => {
    for (const bad of [
      { type: "createKali", image: "kali:1", name: "", source: "/etc" },
      { type: "createKali", image: "kali:1", name: "", volume: "/:/h" },
      { type: "createKali", image: "kali:1", name: "", path: "/etc" },
      { type: "createKali", image: "--privileged", name: "" },
      { type: "createKali", image: "kali:1", name: "../x" },
      { type: "createProject", name: "../x" },
      { type: "createProject", name: "" },
      { type: "createProject", name: " a" },
      { type: "createProject", name: "a", path: "/tmp" },
      { type: "deleteProject", projectId: "../../etc" },
      { type: "deleteProject", projectId: UUID, path: "/tmp" },
      { type: "activateProject", projectId: UUID, workspace: "/tmp" },
      { type: "activateProject", projectId: "x" },
      { type: "rendered", extra: 1 },
    ])
      expect(parseCockpitWebMessage(bad), JSON.stringify(bad)).toBeNull();
    // Création Exegol et terminal restent réservés.
    expect(parseCockpitWebMessage({ type: "createExegol", name: "a" })).toEqual({
      type: "unsupported",
    });
  });
});

const box = (name: string, workspace?: string): LabelPrefixContainer =>
  ({
    name,
    image: "kali:1",
    state: "running",
    family: "kali",
    ...(workspace === undefined ? {} : { workspace }),
  }) as LabelPrefixContainer;

async function setup(rows: LabelPrefixContainer[] = []) {
  cfg = mkdtempSync(join(tmpdir(), "rw-cfg-"));
  const fake = fakeDocker(rows);
  const engine = fakeEngine();
  const steps = { prepared: [] as string[] };
  f = await startFixture({
    createController: engine.create,
    cockpit: {
      createDocker: () => fake.docker,
      resolveBin: () => "/usr/bin/docker",
      configDir: cfg,
      kali: {
        prepareImage: async (image) => {
          steps.prepared.push(image);
          return image;
        },
        prepareBox: async () => undefined,
      },
    },
  });
  await f.server.host.secrets.store("redwidow.token", "sk-x");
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
    client.frames.map((fr) => (fr as { msg: { type?: string } }).msg).filter(frameOfOp) as Op[];
  const dataDir = join(f.dir, "data");
  return {
    client,
    cookie,
    fake,
    engine,
    answer,
    ops,
    dataDir,
    boxes: join(dataDir, "boxes"),
    projects: join(dataDir, "projects"),
    steps,
    send: (msg: unknown) => client.send({ view: "cockpit", msg }),
    last: () =>
      ops()
        .filter((o) => o.busy === false)
        .at(-1),
    done: (n = 1) => until(() => ops().filter((o) => o.busy === false).length >= n),
  };
}
type Op = { type?: string; stage?: string; error?: string; busy?: boolean };
const frameOfOp = (m: { type?: string }): m is Op => m.type === "operation";
type S = Awaited<ReturnType<typeof setup>>;

describe("création d'une boîte Kali", () => {
  it("image hors de la liste : refus, rien créé", async () => {
    const s = await setup();
    s.send({ type: "createKali", image: "evil/kali:1", name: "" });
    await s.done();
    expect(s.last()?.error).toContain("liste proposée");
    expect(s.fake.kali.created).toEqual([]);
    expect(readdirSync(s.boxes)).toEqual([]);
  });

  it("le serveur choisit le nom libre et monte son propre dossier sous <données>/boxes", async () => {
    const s = await setup([box("kali-1")]);
    mkdirSync(join(s.boxes, "kali-2"));
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" });
    await s.done();
    expect(s.last()?.stage).toBe("Boîte « kali-3 » créée.");
    const [created] = s.fake.kali.created;
    expect(created?.name).toBe("kali-3");
    expect(
      created?.source.startsWith(`${s.boxes}/`) || created?.source.includes("/boxes/kali-3"),
    ).toBe(true);
    expect(existsSync(join(s.boxes, "kali-3", "RedWidow"))).toBe(true);
    // La progression a été envoyée à la vue avant la fin.
    expect(s.ops().some((o) => o.busy === true && o.stage?.includes("Création"))).toBe(true);
  });

  it("annulation : le dossier réservé vide est supprimé", async () => {
    const s = await setup();
    s.fake.kali.gate = new Promise(() => undefined);
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" });
    await until(() => s.fake.kali.created.length === 1);
    expect(existsSync(join(s.boxes, "kali-1"))).toBe(true);
    s.send({ type: "cancelOperation" });
    await s.done();
    expect(s.last()?.stage).toBe("Opération annulée");
    expect(existsSync(join(s.boxes, "kali-1"))).toBe(false);
  });

  it("annulation : un dossier réservé non vide est conservé", async () => {
    const s = await setup();
    s.fake.kali.gate = new Promise(() => undefined);
    s.fake.kali.onSource = (source) => writeFileSync(join(source, "garde.txt"), "x");
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" });
    await until(() => s.fake.kali.created.length === 1);
    s.send({ type: "cancelOperation" });
    await s.done();
    expect(existsSync(join(s.boxes, "kali-1", "garde.txt"))).toBe(true);
  });

  it("deux créations simultanées : la seconde est refusée", async () => {
    const s = await setup();
    s.fake.kali.gate = new Promise(() => undefined);
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" });
    await until(() => s.fake.kali.created.length === 1);
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "autre" });
    await until(() => s.ops().some((o) => o.stage === "Une opération est déjà en cours."));
    expect(s.fake.kali.created).toHaveLength(1);
    expect(existsSync(join(s.boxes, "autre"))).toBe(false);
    s.send({ type: "cancelOperation" });
    await s.done(2);
  });

  it("échec Docker : message neutre, dossier vide supprimé", async () => {
    const s = await setup();
    s.fake.docker.createKaliContainer = async () => {
      throw new Error("permission denied /var/run/docker.sock SECRET");
    };
    s.send({ type: "createKali", image: "kalilinux/kali-rolling:latest", name: "" });
    await until(() => s.ops().some((o) => o.stage === "Échec de l'opération"));
    expect(JSON.stringify(s.ops())).not.toContain("SECRET");
    expect(existsSync(join(s.boxes, "kali-1"))).toBe(false);
  });
});

/** Ouvre le chat et lance un tour (le faux moteur ne le termine jamais : le tour reste en cours). */
async function startTurn(s: S): Promise<WsClient> {
  const chat = await connectWs(f, { cookie: s.cookie, view: "chat" });
  chat.send({ view: "chat", msg: { type: "ready" } });
  const view = (await chat.waitFor(frameOf("view"))) as { msg: { view: { conversation: string } } };
  chat.send({
    view: "chat",
    msg: { type: "send", text: "go", requestId: "r-1", conversation: view.msg.view.conversation },
  });
  await chat.waitFor(frameOf("sendResult"));
  return chat;
}

/** Ouvre le chat sans lancer de tour : la session existe, aucun tour n'est en cours. */
async function openChat(s: S): Promise<WsClient> {
  const chat = await connectWs(f, { cookie: s.cookie, view: "chat" });
  chat.send({ view: "chat", msg: { type: "ready" } });
  await chat.waitFor(frameOf("view"));
  return chat;
}

async function twoProjects(s: S) {
  const active = await createManagedProject(cfg, "actif", s.dataDir);
  const other = await createManagedProject(cfg, "cible", s.dataDir);
  return { active, other };
}

describe("projets : création et activation", () => {
  it("nom invalide : rien n'est créé", async () => {
    const s = await setup();
    s.send({ type: "createProject", name: "../evasion" });
    await until(() => f.logs.some((l) => l.includes("message invalide")));
    expect(existsSync(s.projects)).toBe(false);
    expect(await readProjects(cfg)).toBeNull();
  });

  it("crée <données>/projects/<slug> avec outputs, sans chemin du navigateur", async () => {
    const s = await setup();
    s.send({ type: "createProject", name: "Mission" });
    await s.done();
    expect(s.last()?.stage).toBe("Projet « Mission » créé.");
    const file = await readProjects(cfg);
    expect(file?.projects).toHaveLength(1);
    const workspace = file?.projects[0]?.workspace ?? "";
    expect(workspace.startsWith(`${s.projects}/`)).toBe(true);
    expect(existsSync(join(workspace, "outputs"))).toBe(true);
  });

  it("active un projet : moteur redémarré, Bypass éteint ; le projet déjà actif est sans effet", async () => {
    const s = await setup();
    const { active, other } = await twoProjects(s);
    const chat = await openChat(s);
    chat.send({ view: "chat", msg: { type: "setBypass", enabled: true, durationMs: 60_000 } });
    await chat.waitFor(
      (fr) => frameOf("bypass")(fr) && (fr as { msg: { armed?: boolean } }).msg.armed === true,
    );
    s.send({ type: "activateProject", projectId: active.id });
    await s.done();
    expect(s.last()?.stage).toBe("Ce projet est déjà actif.");
    expect(f.logs.some((l) => l.includes("projet actif changé"))).toBe(false);
    s.send({ type: "activateProject", projectId: other.id });
    await until(() => s.ops().some((o) => o.stage === "Projet « cible » activé."));
    expect((await readProjects(cfg))?.activeId).toBe(other.id);
    await until(() => f.logs.some((l) => l.includes("projet actif changé")));
    // Reconnexion : session neuve, Bypass éteint.
    chat.send({ view: "chat", msg: { type: "ready" } });
    const bypass = (await chat.waitFor(
      (fr) => frameOf("bypass")(fr) && (fr as { msg: { armed?: boolean } }).msg.armed === false,
    )) as { msg: { on: boolean; armed: boolean } };
    expect(bypass.msg).toMatchObject({ on: false, armed: false });
    chat.ws.close();
  });

  it("refuse l'activation pendant un tour", async () => {
    const s = await setup();
    const { other } = await twoProjects(s);
    const chat = await startTurn(s);
    s.send({ type: "activateProject", projectId: other.id });
    await s.done();
    expect(s.last()?.error).toContain("Arrêtez les tours en cours");
    expect((await readProjects(cfg))?.activeId).not.toBe(other.id);
    expect(f.logs.some((l) => l.includes("projet actif changé"))).toBe(false);
    chat.ws.close();
  });
});

describe("projets : suppression", () => {
  it("saisie différente : rien n'est supprimé", async () => {
    const s = await setup();
    const { other } = await twoProjects(s);
    s.answer.value = "autre chose";
    s.send({ type: "deleteProject", projectId: other.id });
    await s.done();
    expect(s.last()?.stage).toBe("Opération annulée");
    expect(existsSync(other.workspace)).toBe(true);
    expect((await readProjects(cfg))?.projects).toHaveLength(2);
  });

  it("projet actif : refusé, sans dialogue", async () => {
    const s = await setup();
    const { active } = await twoProjects(s);
    s.answer.value = "actif";
    s.send({ type: "deleteProject", projectId: active.id });
    await s.done();
    expect(s.last()?.error).toContain("projet actif");
    expect(existsSync(active.workspace)).toBe(true);
  });

  it("pendant un tour : refusé", async () => {
    const s = await setup();
    const { other } = await twoProjects(s);
    const chat = await startTurn(s);
    s.answer.value = "cible";
    s.send({ type: "deleteProject", projectId: other.id });
    await s.done();
    expect(s.last()?.error).toContain("Arrêtez les tours en cours");
    expect(existsSync(other.workspace)).toBe(true);
    chat.ws.close();
  });

  it("bonne saisie : efface le dossier puis retire l'entrée ; un lien interne n'est pas suivi", async () => {
    const s = await setup();
    const { other } = await twoProjects(s);
    const outside = join(f.dir, "exterieur");
    mkdirSync(outside);
    const precious = join(outside, "precieux.txt");
    writeFileSync(precious, "à garder");
    symlinkSync(outside, join(other.workspace, "lien-sortant"));
    writeFileSync(join(other.workspace, "outputs", "r.txt"), "résultat");
    s.answer.value = "cible";
    s.send({ type: "deleteProject", projectId: other.id });
    await s.done();
    expect(s.last()?.stage).toBe("Projet supprimé, dossier effacé.");
    expect(existsSync(other.workspace)).toBe(false);
    expect(existsSync(precious)).toBe(true);
    expect((await readProjects(cfg))?.projects.map((p) => p.name)).toEqual(["actif"]);
  });

  it("dossier hors de <données>/projects : retiré de la liste, jamais effacé", async () => {
    const s = await setup();
    await twoProjects(s);
    const ext = join(f.dir, "adopte");
    mkdirSync(ext);
    writeFileSync(join(ext, "a.txt"), "x");
    const adopted = await adoptProjectDirectory(cfg, "adopte", ext);
    s.answer.value = "adopte";
    s.send({ type: "deleteProject", projectId: adopted.id });
    await s.done();
    expect(s.last()?.stage).toContain("conservé");
    expect(existsSync(join(ext, "a.txt"))).toBe(true);
    expect((await readProjects(cfg))?.projects.some((p) => p.id === adopted.id)).toBe(false);
  });

  it("dossier en lien symbolique : conservé, entrée retirée", async () => {
    const s = await setup();
    const { other } = await twoProjects(s);
    // L'entrée du registre pointe sur un lien symbolique placé sous <données>/projects.
    const target = join(f.dir, "cible-lien");
    mkdirSync(join(target, "outputs"), { recursive: true });
    const link = join(s.projects, "lien");
    symlinkSync(target, link);
    const file = JSON.parse(
      (await import("node:fs")).readFileSync(join(cfg, "project.json"), "utf8"),
    ) as { projects: { id: string; workspace: string }[] };
    const entry = file.projects.find((p) => p.id === other.id);
    if (entry) entry.workspace = link;
    writeFileSync(join(cfg, "project.json"), JSON.stringify(file));
    s.answer.value = "cible";
    s.send({ type: "deleteProject", projectId: other.id });
    await s.done();
    expect(s.last()?.stage).toContain("lien symbolique");
    expect(existsSync(join(target, "outputs"))).toBe(true);
    expect((await readProjects(cfg))?.projects.some((p) => p.id === other.id)).toBe(false);
  });
});
