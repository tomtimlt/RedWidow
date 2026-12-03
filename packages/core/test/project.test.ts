import { chmod, mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  activeProject,
  appendFinding,
  associateContainer,
  CodedError,
  createDockerClient,
  createProject,
  createRecorder,
  dissociateContainer,
  link,
  readFindings,
  readProjects,
  readSummary,
  removeProject,
  renameProject,
  setActiveProject,
  setChmodProjectFileForTests,
  setPrimaryContainer,
  status,
  USER_FINDINGS_FILE,
  USER_PROJECT_FILE,
  unlink,
  writeSummary,
} from "../src/index.js";
import { fakeDocker } from "./helpers.js";

const FIXED = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const setup = async () => {
  const fake = await fakeDocker();
  const recorder = createRecorder({ runId: "r" });
  const docker = createDockerClient({ recorder, binary: fake.bin, argsPrefix: fake.argsPrefix });
  const configDir = await mkdtemp(join(tmpdir(), "redwidow-project-"));
  return { fake, docker, configDir };
};

const textOf = (configDir: string) => readFile(join(configDir, USER_PROJECT_FILE), "utf8");

const row = (
  name: string,
  extra: {
    state?: "running" | "stopped";
    family?: "exegol" | "kali";
    workspace?: string;
  } = {},
) => ({
  state: extra.state ?? ("running" as const),
  name,
  image: "img",
  family: extra.family ?? ("exegol" as const),
  ...(extra.workspace !== undefined && { workspace: extra.workspace }),
});

describe("link", () => {
  it("écrit un projet actif pour un conteneur en cours avec workspace", async () => {
    const { docker, configDir } = await setup();
    const projectPath = join(configDir, USER_PROJECT_FILE);
    const chmodCalls: Array<{ path: string; mode: number }> = [];
    setChmodProjectFileForTests(async (path, mode) => {
      chmodCalls.push({ path, mode });
      await chmod(path, mode);
    });
    try {
      await link(configDir, "with-ws", docker);
      const file = await readProjects(configDir);
      const active = file === null ? null : activeProject(file);
      expect(active).toMatchObject({
        name: "with-ws",
        workspace: "/host/ws",
        primary: "with-ws",
      });
      expect(file?.activeId).toBe(active?.id);
      expect(chmodCalls.some((c) => c.path === projectPath && c.mode === 0o600)).toBe(true);
      if (process.platform !== "win32") {
        const mode = (await stat(projectPath)).mode & 0o777;
        expect(mode).toBe(0o600);
      }
    } finally {
      setChmodProjectFileForTests(undefined);
    }
  });

  it("une carte de liaison ne peut pas modifier un autre projet actif", async () => {
    const { docker, configDir } = await setup();
    const first = await createProject(configDir, {
      containers: ["kali-1"],
      name: "Premier",
      workspace: "/host/premier",
    });
    const second = await createProject(configDir, {
      containers: ["kali-1"],
      name: "Second",
      workspace: "/host/second",
    });
    await setActiveProject(configDir, second.id);
    const before = await textOf(configDir);
    await expect(link(configDir, "with-ws", docker, first.id)).rejects.toMatchObject({
      code: "project.absent",
    });
    expect(await textOf(configDir)).toBe(before);
  });

  it("adopte la source d'un montage et n'écrit aucune liste de conteneurs", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [
        {
          ...row("box"),
          mounts: [
            { source: "rel/ignore", target: "/a", readonly: false },
            { source: "/host/racine/projets", target: "/projets", readonly: false },
          ],
        },
      ],
    };
    await link(configDir, "box", docker);
    const file = await readProjects(configDir);
    const active = file === null ? null : activeProject(file);
    expect(active).toMatchObject({ workspace: "/host/racine/projets", primary: "box" });
    expect(await textOf(configDir)).not.toContain('"containers"');
  });

  it("refuse un conteneur arrêté", async () => {
    const { docker, configDir } = await setup();
    await expect(link(configDir, "paused", docker)).rejects.toMatchObject({
      code: "project.notRunning",
      params: { name: "paused" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("refuse un conteneur sans workspace", async () => {
    const { docker, configDir } = await setup();
    await expect(link(configDir, "no-ws", docker)).rejects.toMatchObject({
      code: "project.noVisibleContainer",
      params: { project: "no-ws" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("refuse un montage qui n'est pas absolu", async () => {
    const { configDir } = await setup();
    const docker = { listLabelPrefix: async () => [row("box", { workspace: "rel/ws" })] };
    await expect(link(configDir, "box", docker)).rejects.toMatchObject({
      code: "project.noVisibleContainer",
      params: { project: "box" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("refuse un nom inconnu", async () => {
    const { docker, configDir } = await setup();
    await expect(link(configDir, "missing", docker)).rejects.toMatchObject({
      code: "project.notFound",
      params: { name: "missing" },
    });
  });

  it("écrit le nom réel d'un Kali en cours avec workspace", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [row("kali-box", { family: "kali", workspace: "/host/kali" })],
    };
    await link(configDir, "kali-box", docker);
    const file = await readProjects(configDir);
    expect(file).not.toBeNull();
    if (file === null) return;
    expect(activeProject(file)).toMatchObject({
      name: "kali-box",
      workspace: "/host/kali",
      primary: "kali-box",
    });
  });

  it("n'écrit pas pour un Kali arrêté", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [
        row("kali-box", { state: "stopped", family: "kali", workspace: "/host/ws" }),
      ],
    };
    await expect(link(configDir, "kali-box", docker)).rejects.toMatchObject({
      code: "project.notRunning",
      params: { name: "kali-box" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("n'écrit pas pour un Kali sans montage", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [
        {
          state: "running" as const,
          name: "kali-box",
          image: "kalilinux/kali-rolling",
          family: "kali" as const,
        },
      ],
    };
    await expect(link(configDir, "kali-box", docker)).rejects.toMatchObject({
      code: "project.noVisibleContainer",
      params: { project: "kali-box" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("refuse une famille qui n'est ni Exegol ni Kali et n'écrit rien", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [
        {
          state: "running" as const,
          name: "other",
          image: "debian",
          workspace: "/host/ws",
          family: "debian" as "exegol",
        },
      ],
    };
    await expect(link(configDir, "other", docker)).rejects.toMatchObject({
      code: "project.notExegol",
      params: { name: "other" },
    });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("un second lien garde le premier nom et le premier workspace", async () => {
    const { configDir } = await setup();
    const docker = {
      listLabelPrefix: async () => [
        row("exegol-a", { workspace: "/host/a" }),
        row("exegol-b", { workspace: "/host/b" }),
      ],
    };
    await link(configDir, "exegol-a", docker);
    await link(configDir, "exegol-b", docker);
    const file = await readProjects(configDir);
    expect(file).not.toBeNull();
    if (file === null) return;
    expect(activeProject(file)).toMatchObject({
      name: "a",
      workspace: "/host/a",
      primary: "exegol-a",
    });
  });
});

describe("readProjects", () => {
  it("renvoie null si le fichier est absent", async () => {
    const { configDir } = await setup();
    expect(await readProjects(configDir)).toBeNull();
  });

  it("migre l'ancien objet, même id à la seconde lecture, et déplace les trouvailles", async () => {
    const { configDir } = await setup();
    const legacy = `${JSON.stringify({ container: "exegol-htb1", workspace: "/host/ws" }, null, 2)}\n`;
    await writeFile(join(configDir, USER_PROJECT_FILE), legacy, "utf8");
    const global = "{\n  pas du json de trouvailles\n";
    await writeFile(join(configDir, USER_FINDINGS_FILE), global, "utf8");
    const first = await readProjects(configDir);
    const second = await readProjects(configDir, () => {
      throw new Error("nouvel id");
    });
    expect(second).toEqual(first);
    const active = first === null ? null : activeProject(first);
    expect(active).toMatchObject({
      name: "htb1",
      workspace: "/host/ws",
      primary: "exegol-htb1",
    });
    expect(first?.activeId).toBe(active?.id);
    const dest = join(configDir, "projects", active?.id ?? "x", USER_FINDINGS_FILE);
    expect(await readFile(dest, "utf8")).toBe(global);
    await expect(readFile(join(configDir, USER_FINDINGS_FILE), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("laisse le fichier global si la destination existe déjà", async () => {
    const { configDir } = await setup();
    await mkdir(join(configDir, "projects", FIXED), { recursive: true });
    await writeFile(join(configDir, "projects", FIXED, USER_FINDINGS_FILE), "DEST", "utf8");
    await writeFile(join(configDir, USER_FINDINGS_FILE), "GLOBAL", "utf8");
    await writeFile(
      join(configDir, USER_PROJECT_FILE),
      JSON.stringify({ container: "box", workspace: "/host/ws" }),
      "utf8",
    );
    const file = await readProjects(configDir, () => FIXED);
    expect(file?.activeId).toBe(FIXED);
    expect(await readFile(join(configDir, USER_FINDINGS_FILE), "utf8")).toBe("GLOBAL");
    expect(await readFile(join(configDir, "projects", FIXED, USER_FINDINGS_FILE), "utf8")).toBe(
      "DEST",
    );
  });

  it("activeId null avec une liste est valide et n'est pas réécrit", async () => {
    const { configDir } = await setup();
    const body = `${JSON.stringify(
      {
        activeId: null,
        projects: [{ id: FIXED, name: "n", workspace: "/host/ws", containers: [] }],
      },
      null,
      2,
    )}\n`;
    await writeFile(join(configDir, USER_PROJECT_FILE), body, "utf8");
    const file = await readProjects(configDir, () => {
      throw new Error("nouvel id");
    });
    expect(file === null ? null : activeProject(file)).toBeNull();
    expect(await textOf(configDir)).toBe(body);
  });

  it.each([
    ["{pas json", "json tronqué"],
    ['{"container":"","workspace":"/x"}', "container vide"],
    ['{"container":"a","workspace":""}', "workspace vide"],
    ['{"container":"a"}', "clé manquante"],
    ['{"container":"a","workspace":"rel"}', "workspace relatif ancien"],
    ['{"container":"a","workspace":"/w","extra":1}', "clé en trop ancien"],
    [
      JSON.stringify({
        activeId: FIXED,
        projects: [{ id: FIXED, name: "n", workspace: "rel", containers: [] }],
      }),
      "workspace relatif",
    ],
    [
      JSON.stringify({
        activeId: OTHER,
        projects: [{ id: FIXED, name: "n", workspace: "/w", containers: [] }],
      }),
      "activeId inconnu",
    ],
    [
      JSON.stringify({
        activeId: null,
        projects: [{ id: FIXED, name: "n", workspace: "/w", containers: [] }],
        extra: 1,
      }),
      "clé en trop",
    ],
    [
      JSON.stringify({
        activeId: FIXED,
        projects: [
          { id: FIXED, name: "n", workspace: "/w", containers: ["a"], primary: "hors-liste" },
        ],
      }),
      "primary hors containers",
    ],
  ])("project.invalid sans réécriture (%s)", async (body) => {
    const { configDir } = await setup();
    await writeFile(join(configDir, USER_PROJECT_FILE), body, "utf8");
    await expect(readProjects(configDir)).rejects.toMatchObject({
      code: "project.invalid",
      params: { reason: "json" },
    });
    expect(await textOf(configDir)).toBe(body);
  });
});

describe("écriture des projets", () => {
  it("createProject active le premier et laisse l'actif inchangé ensuite", async () => {
    const { configDir } = await setup();
    const a = await createProject(configDir, {
      containers: ["kali-1"],
      name: "un",
      workspace: "/host/un",
    });
    const b = await createProject(configDir, {
      containers: ["kali-1"],
      name: "deux",
      workspace: "/host/deux",
    });
    const file = await readProjects(configDir);
    expect(file?.activeId).toBe(a.id);
    expect(file?.projects.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(b.primary).toBe("kali-1");
    expect(b).not.toHaveProperty("containers");
  });

  it("refuse un nom ou un workspace illégal sans écrire", async () => {
    const { configDir } = await setup();
    await expect(
      createProject(configDir, { containers: ["kali-1"], name: "a\nb", workspace: "/host/ok" }),
    ).rejects.toMatchObject({ code: "project.invalid" });
    await expect(
      createProject(configDir, { containers: ["kali-1"], name: "ok", workspace: "rel" }),
    ).rejects.toMatchObject({
      code: "project.invalid",
    });
    await expect(
      createProject(configDir, {
        containers: ["kali-1"],
        name: "x".repeat(81),
        workspace: "/host/ok",
      }),
    ).rejects.toMatchObject({ code: "project.invalid" });
    expect(await readdir(configDir)).toEqual([]);
  });

  it("setActiveProject refuse un id inconnu", async () => {
    const { configDir } = await setup();
    const a = await createProject(configDir, {
      containers: ["kali-1"],
      name: "un",
      workspace: "/host/un",
    });
    const before = await textOf(configDir);
    await expect(setActiveProject(configDir, OTHER)).rejects.toMatchObject({
      code: "project.absent",
    });
    expect(await textOf(configDir)).toBe(before);
    await setActiveProject(configDir, a.id);
    expect((await readProjects(configDir))?.activeId).toBe(a.id);
  });

  it("removeProject du dernier supprime le fichier et garde les trouvailles", async () => {
    const { configDir } = await setup();
    const a = await createProject(configDir, {
      containers: ["kali-1"],
      name: "un",
      workspace: "/host/un",
    });
    await appendFinding(configDir, a.id, { kind: "host", label: "h", state: "confirmed" });
    await removeProject(configDir, a.id);
    expect(await readProjects(configDir)).toBeNull();
    expect(await readFindings(configDir, a.id)).toHaveLength(1);
  });

  it("unlink retire l'actif sans en activer un autre", async () => {
    const { configDir } = await setup();
    const a = await createProject(configDir, {
      containers: ["kali-1"],
      name: "un",
      workspace: "/host/un",
    });
    const b = await createProject(configDir, {
      containers: ["kali-1"],
      name: "deux",
      workspace: "/host/deux",
    });
    await unlink(configDir);
    const file = await readProjects(configDir);
    expect(file?.activeId).toBeNull();
    expect(file?.projects.map((p) => p.id)).toEqual([b.id]);
    await unlink(configDir);
    expect((await readProjects(configDir))?.projects.map((p) => p.id)).toEqual([b.id]);
    await expect(removeProject(configDir, a.id)).rejects.toMatchObject({ code: "project.absent" });
  });

  it("unlink sans fichier ne fait rien", async () => {
    const { configDir } = await setup();
    await unlink(configDir);
    expect(await readdir(configDir)).toEqual([]);
  });

  it("associateContainer pose primary avec le nom réel (y compris un Kali), sans écraser un primary existant", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, { name: "p", workspace: "/host/p" });
    const docker = {
      listLabelPrefix: async () => [row("exegol-htb1", { family: "kali", workspace: "/host/k" })],
    };
    await associateContainer(configDir, project.id, "htb1", docker);
    expect((await readProjects(configDir))?.projects[0]?.primary).toBe("exegol-htb1");
    const again = await textOf(configDir);
    await associateContainer(configDir, project.id, "htb1", docker);
    expect(await textOf(configDir)).toBe(again);
    const other = { listLabelPrefix: async () => [row("autre")] };
    await associateContainer(configDir, project.id, "autre", other);
    expect(await textOf(configDir)).toBe(again);
  });

  it("associateContainer refuse un projet inconnu et un nom ambigu sans écrire", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, {
      primary: "kali-1",
      name: "p",
      workspace: "/host/p",
    });
    const ambiguous = {
      listLabelPrefix: async () => [row("exegol-htb1"), row("htb1")],
    };
    const before = await textOf(configDir);
    await expect(associateContainer(configDir, OTHER, "htb1", ambiguous)).rejects.toMatchObject({
      code: "project.absent",
    });
    await expect(
      associateContainer(configDir, project.id, "htb1", ambiguous),
    ).rejects.toMatchObject({
      code: "project.notFound",
      params: { name: "htb1" },
    });
    expect(await textOf(configDir)).toBe(before);
  });

  it("dissociateContainer efface primary s'il désigne ce conteneur, sinon rien", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, {
      primary: "box-a",
      name: "p",
      workspace: "/host/p",
    });
    await dissociateContainer(configDir, project.id, "box-b");
    expect((await readProjects(configDir))?.projects[0]?.primary).toBe("box-a");
    await dissociateContainer(configDir, project.id, "box-a");
    expect((await readProjects(configDir))?.projects[0]?.primary).toBeUndefined();
    await dissociateContainer(configDir, project.id, "box-a");
    await expect(dissociateContainer(configDir, OTHER, "box-a")).rejects.toMatchObject({
      code: "project.absent",
    });
  });
});

describe("fiche v2 (ADR 0054)", () => {
  const V1 = "00000000-0000-4000-8000-0000000000a1";
  const writeV1 = (configDir: string, project: Record<string, unknown>) =>
    writeFile(
      join(configDir, USER_PROJECT_FILE),
      JSON.stringify({
        activeId: V1,
        projects: [{ id: V1, name: "p", workspace: "/host/p", ...project }],
      }),
      "utf8",
    );

  it("lit une fiche v1 : primary ?? containers[0], containers ignoré", async () => {
    const { configDir } = await setup();
    await writeV1(configDir, { containers: ["kali-1", "kali-2"] });
    const sans = (await readProjects(configDir))?.projects[0];
    expect(sans).toEqual({ id: V1, name: "p", workspace: "/host/p", primary: "kali-1" });
    await writeV1(configDir, { containers: ["kali-1", "kali-2"], primary: "kali-2" });
    expect((await readProjects(configDir))?.projects[0]?.primary).toBe("kali-2");
    await writeV1(configDir, { containers: [] });
    expect((await readProjects(configDir))?.projects[0]).not.toHaveProperty("primary");
  });

  it("une fiche v1 est réécrite sans containers", async () => {
    const { configDir } = await setup();
    await writeV1(configDir, { containers: ["kali-1"] });
    await renameProject(configDir, V1, "q");
    const stored = JSON.parse(await textOf(configDir));
    expect(stored.projects[0]).toEqual({
      id: V1,
      name: "q",
      workspace: "/host/p",
      primary: "kali-1",
    });
  });

  it("lit une fiche v2 sans conteneur ; une v1 incohérente ou une v2 invalide est refusée", async () => {
    const { configDir } = await setup();
    await writeV1(configDir, {});
    expect((await readProjects(configDir))?.projects[0]).toEqual({
      id: V1,
      name: "p",
      workspace: "/host/p",
    });
    await writeV1(configDir, { primary: "box" });
    expect((await readProjects(configDir))?.projects[0]?.primary).toBe("box");
    await writeV1(configDir, { containers: ["a"], primary: "b" });
    await expect(readProjects(configDir)).rejects.toMatchObject({ code: "project.invalid" });
    await writeV1(configDir, { primary: "" });
    await expect(readProjects(configDir)).rejects.toMatchObject({ code: "project.invalid" });
  });

  it("createProject sans conteneur ; containers v1 en entrée donne primary et n'est jamais stocké", async () => {
    const { configDir } = await setup();
    const a = await createProject(configDir, { name: "a", workspace: "/host/a" });
    expect(a).not.toHaveProperty("primary");
    const b = await createProject(configDir, {
      name: "b",
      workspace: "/host/b",
      containers: ["kali-9"],
    });
    expect(b.primary).toBe("kali-9");
    expect(await textOf(configDir)).not.toContain("containers");
  });
});

describe("setPrimaryContainer", () => {
  it("fixe primary sur n'importe quel nom valide (simple préférence)", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, {
      primary: "kali-1",
      name: "p",
      workspace: "/host/p",
    });
    await setPrimaryContainer(configDir, project.id, "box-b");
    expect((await readProjects(configDir))?.projects[0]?.primary).toBe("box-b");
  });

  it("retire primary avec null", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, {
      primary: "kali-1",
      name: "p",
      workspace: "/host/p",
    });
    await setPrimaryContainer(configDir, project.id, null);
    expect((await readProjects(configDir))?.projects[0]?.primary).toBeUndefined();
  });

  it("refuse un nom invalide sans modifier le fichier", async () => {
    const { configDir } = await setup();
    const project = await createProject(configDir, {
      primary: "kali-1",
      name: "p",
      workspace: "/host/p",
    });
    const before = await textOf(configDir);
    await expect(setPrimaryContainer(configDir, project.id, "a\0b")).rejects.toMatchObject({
      code: "project.invalid",
    });
    expect(await textOf(configDir)).toBe(before);
  });

  it("refuse un projet inconnu", async () => {
    const { configDir } = await setup();
    await createProject(configDir, { containers: ["kali-1"], name: "p", workspace: "/host/p" });
    await expect(setPrimaryContainer(configDir, OTHER, null)).rejects.toMatchObject({
      code: "project.absent",
    });
  });
});

describe("status", () => {
  it("refuse si aucun projet", async () => {
    const { docker, configDir } = await setup();
    await expect(status(configDir, docker)).rejects.toMatchObject({ code: "project.absent" });
  });

  it("reflète un conteneur en cours", async () => {
    const { docker, configDir } = await setup();
    await link(configDir, "with-ws", docker);
    expect(await status(configDir, docker)).toEqual({
      container: "with-ws",
      workspace: "/host/ws",
      image: "img:1",
      state: "running",
    });
  });

  it("signale absent si le conteneur n'est plus listé", async () => {
    const { docker, configDir } = await setup();
    await writeFile(
      join(configDir, USER_PROJECT_FILE),
      `${JSON.stringify(
        {
          activeId: FIXED,
          projects: [{ id: FIXED, name: "g", workspace: "/host/ws", containers: ["gone"] }],
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    expect(await status(configDir, docker)).toEqual({
      container: "gone",
      workspace: "/host/ws",
      image: null,
      state: "absent",
    });
  });

  it("reflète un conteneur arrêté encore listé", async () => {
    const { docker, configDir } = await setup();
    const project = await createProject(configDir, {
      containers: ["paused"],
      name: "p",
      workspace: "/host/ws",
    });
    await associateContainer(configDir, project.id, "paused", docker);
    expect(await status(configDir, docker)).toEqual({
      container: "paused",
      workspace: "/host/ws",
      image: "img:3",
      state: "stopped",
    });
  });

  it("ne lève pas sans aucun conteneur : container null", async () => {
    const { docker, configDir } = await setup();
    // Projet existant sans conteneur : toujours lisible (ADR 0053, point 8).
    await writeFile(
      join(configDir, USER_PROJECT_FILE),
      JSON.stringify({
        activeId: FIXED,
        projects: [{ id: FIXED, name: "p", workspace: "/host/ws", containers: [] }],
      }),
      "utf8",
    );
    expect(await status(configDir, docker)).toEqual({
      container: null,
      workspace: "/host/ws",
      image: null,
      state: null,
    });
  });

  it("sans primary : container null même quand des conteneurs existent", async () => {
    const { docker, configDir } = await setup();
    await createProject(configDir, { name: "p", workspace: "/host/ws" });
    expect(await status(configDir, docker)).toEqual({
      container: null,
      workspace: "/host/ws",
      image: null,
      state: null,
    });
  });

  it("préfère primary sur un projet à plusieurs conteneurs", async () => {
    const { docker, configDir } = await setup();
    const project = await createProject(configDir, {
      containers: ["kali-1"],
      name: "p",
      workspace: "/host/ws",
    });
    await associateContainer(configDir, project.id, "paused", docker);
    await associateContainer(configDir, project.id, "with-ws", docker);
    await setPrimaryContainer(configDir, project.id, "paused");
    expect(await status(configDir, docker)).toEqual({
      container: "paused",
      workspace: "/host/ws",
      image: "img:3",
      state: "stopped",
    });
  });
});

describe("link erreurs typées", () => {
  it("lève CodedError", async () => {
    const { docker, configDir } = await setup();
    try {
      await link(configDir, "missing", docker);
      expect.fail("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(CodedError);
    }
  });
});

describe("résumé de session", () => {
  const dirOf = async () => mkdtemp(join(tmpdir(), "redwidow-summary-"));

  it("fichier absent → chaîne vide", async () => {
    const configDir = await dirOf();
    expect(await readSummary(configDir, FIXED)).toBe("");
  });

  it("écrit, relit et remplace (sans ajout), en 0o600", async () => {
    const configDir = await dirOf();
    await writeSummary(configDir, FIXED, "premier");
    await writeSummary(configDir, FIXED, "second");
    expect(await readSummary(configDir, FIXED)).toBe("second");
    if (process.platform !== "win32") {
      const mode = (await stat(join(configDir, "projects", FIXED, "summary.txt"))).mode & 0o777;
      expect(mode).toBe(0o600);
    }
  });

  it("refuse un id non UUID avant toute E/S", async () => {
    const configDir = await dirOf();
    for (const bad of ["../x", "", "pas-un-uuid", "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"]) {
      await expect(writeSummary(configDir, bad, "t")).rejects.toMatchObject({
        code: "project.invalid",
      });
      await expect(readSummary(configDir, bad)).rejects.toBeInstanceOf(CodedError);
    }
    expect(await readdir(configDir)).toEqual([]);
  });

  it("masque un secret connu avant l'écriture", async () => {
    const configDir = await dirOf();
    const secret = "sk-ant-abcdefghijklmnop";
    await writeSummary(configDir, FIXED, `clé ${secret} fin`);
    const raw = await readFile(join(configDir, "projects", FIXED, "summary.txt"), "utf8");
    expect(raw).not.toContain(secret);
    expect(raw).toContain("[REDACTED]");
    expect(await readSummary(configDir, FIXED)).toBe(raw);
  });

  it("tronque au-delà de 8 Kio avec un marqueur", async () => {
    const configDir = await dirOf();
    await writeSummary(configDir, FIXED, "é".repeat(20000));
    const text = await readSummary(configDir, FIXED);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(8192);
    expect(text.endsWith("[… résumé tronqué]")).toBe(true);
  });

  it("renommage en échec : le temporaire est supprimé et l'erreur relancée", async () => {
    const configDir = await dirOf();
    const projectDir = join(configDir, "projects", FIXED);
    // Un dossier à la place du fichier cible fait échouer le renommage.
    await mkdir(join(projectDir, "summary.txt", "occupé"), { recursive: true });
    await expect(writeSummary(configDir, FIXED, "texte")).rejects.toThrow();
    expect((await readdir(projectDir)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });

  it("deux projets ne partagent pas le fichier", async () => {
    const configDir = await dirOf();
    await writeSummary(configDir, FIXED, "A");
    await writeSummary(configDir, OTHER, "B");
    expect(await readSummary(configDir, FIXED)).toBe("A");
    expect(await readSummary(configDir, OTHER)).toBe("B");
  });
});
