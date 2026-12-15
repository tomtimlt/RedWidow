import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import {
  createManagedProject,
  createProject,
  PROJECT_OUTPUTS_DIR,
  PROJECT_WORKSPACE_FOLDERS,
  projectsRoot,
  projectWorkspacesRoot,
  readProjects,
} from "../src/index.js";

const dirs: string[] = [];
const fixture = async () => {
  const base = await mkdtemp(join(tmpdir(), "managed-project-"));
  dirs.push(base);
  await mkdir(join(base, "workspaces"));
  return {
    base,
    config: join(base, "config"),
    root: join(base, "workspaces"),
    data: join(base, "data"),
  };
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

it("réglage de racine : absolu explicite uniquement, plus de défaut Exegol", () => {
  expect(() => projectWorkspacesRoot(undefined)).toThrow();
  expect(() => projectWorkspacesRoot("")).toThrow();
  expect(() => projectWorkspacesRoot("../autre")).toThrow();
  expect(() => projectWorkspacesRoot({ root: "/autre" })).toThrow();
});

const FOLDERS = [...PROJECT_WORKSPACE_FOLDERS, PROJECT_OUTPUTS_DIR].sort();

it("racine des projets : <données>/projects", () => {
  expect(projectsRoot("/srv/redwidow")).toBe(join("/srv/redwidow", "projects"));
  expect(() => projectsRoot("relatif")).toThrow();
});

it("sans conteneur : crée le dossier sous la racine, avec les sous-dossiers et outputs", async () => {
  const { config, data } = await fixture();
  const first = await createManagedProject(config, "Démo / Projet", data);
  expect(first.workspace).toBe(join(data, "projects", "demo-projet"));
  expect(first.containers).toEqual([]);
  expect(first.primary).toBeUndefined();
  expect(await readdir(first.workspace)).toEqual(FOLDERS);
  await writeFile(join(first.workspace, "notes", "preuve.txt"), "à conserver");
  const second = await createManagedProject(config, "Démo / Projet", data);
  expect(second.workspace).toBe(join(data, "projects", "demo-projet-2"));
  expect(await readFile(join(first.workspace, "notes", "preuve.txt"), "utf8")).toBe("à conserver");
  expect((await readProjects(config))?.projects).toHaveLength(2);
  if (process.platform !== "win32") expect((await stat(second.workspace)).mode & 0o777).toBe(0o700);
});

it("un conteneur fourni devient la boîte préférée, sans effet sur le dossier", async () => {
  const { config, data } = await fixture();
  const project = await createManagedProject(config, "Avec boîte", data, { container: "kali-1" });
  expect(project).toMatchObject({ containers: ["kali-1"], primary: "kali-1" });
  expect(project.workspace).toBe(join(data, "projects", "avec-boite"));
  const none = await createManagedProject(config, "Vide", data, { container: "" });
  expect(none.containers).toEqual([]);
});

it.each(["CON", "NUL", "COM1", "LPT9", "...", "../../dossier"])(
  "nom %s : slug portable sans sortie de racine",
  async (name) => {
    const { config, data } = await fixture();
    const project = await createManagedProject(config, name, data);
    expect(project.workspace).toBe(join(data, "projects", basename(project.workspace)));
    expect(basename(project.workspace)).toMatch(/^[a-z0-9_-]{1,60}$/);
    expect(basename(project.workspace)).not.toMatch(/^(con|nul|com1|lpt9)$/i);
  },
);

it("un nom invalide ne crée rien et les projets existants restent à leur place", async () => {
  const { config, data, base } = await fixture();
  await expect(createManagedProject(config, "", data)).rejects.toThrow();
  await expect(stat(data)).rejects.toMatchObject({ code: "ENOENT" });
  const legacy = await createProject(config, {
    containers: ["kali-1"],
    name: "Existant",
    workspace: base,
  });
  await createManagedProject(config, "Nouveau", data);
  expect(
    (await readProjects(config))?.projects.find((project) => project.id === legacy.id)?.workspace,
  ).toBe(base);
});

it("refuse une racine symbolique et un ancêtre symbolique sans écrire dans leur cible", async () => {
  const { config, base } = await fixture();
  const other = await fixture();
  const link = join(base, "raccourci");
  await symlink(other.base, link, process.platform === "win32" ? "junction" : "dir");
  await expect(createManagedProject(config, "Projet", link)).rejects.toMatchObject({
    code: "project.parentInvalid",
  });
  await expect(createManagedProject(config, "Projet", join(link, "nouveau"))).rejects.toMatchObject(
    { code: "project.parentInvalid" },
  );
  expect(await readdir(other.base)).toEqual(["workspaces"]);
});

it("conteneur au nom invalide : refusé, rien n'est créé", async () => {
  const { config, data } = await fixture();
  await expect(
    createManagedProject(config, "Projet", data, { container: "a\0b" }),
  ).rejects.toMatchObject({ code: "project.invalid" });
  await expect(stat(data)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readProjects(config)).toBeNull();
});

it("createProject bas niveau : une liste de conteneurs vide ou absente est valide", async () => {
  const { config, base } = await fixture();
  const a = await createProject(config, { name: "x", workspace: base, containers: [] });
  const b = await createProject(config, { name: "y", workspace: base });
  expect(a.containers).toEqual([]);
  expect(b.containers).toEqual([]);
  expect((await readProjects(config))?.projects).toHaveLength(2);
  await expect(
    createProject(config, { name: "z", workspace: base, containers: ["k"], primary: "autre" }),
  ).rejects.toMatchObject({ code: "project.invalid" });
});

it("fichier ancien relu à l'identique : conteneurs liés ; clé containers absente = vide", async () => {
  const { config, base } = await fixture();
  const id = "11111111-1111-4111-8111-111111111111";
  const old = {
    activeId: id,
    projects: [
      {
        id,
        name: "Ancien",
        workspace: base,
        containers: ["kali-1", "exegol-a"],
        primary: "kali-1",
      },
    ],
  };
  await mkdir(config, { recursive: true });
  await writeFile(join(config, "project.json"), JSON.stringify(old));
  expect(await readProjects(config)).toEqual(old);
  const bare = { activeId: id, projects: [{ id, name: "Nu", workspace: base }] };
  await writeFile(join(config, "project.json"), JSON.stringify(bare));
  expect((await readProjects(config))?.projects[0]?.containers).toEqual([]);
});

it("racine des projets sensible ou relative : refusée sans rien créer", async () => {
  const { config } = await fixture();
  await expect(createManagedProject(config, "Projet", "relatif/dossier")).rejects.toThrow();
  if (process.platform !== "win32")
    await expect(createManagedProject(config, "Projet", "/etc")).rejects.toThrow();
  expect(await readProjects(config)).toBeNull();
});
