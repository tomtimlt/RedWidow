import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendFinding,
  associateContainer,
  readFindings,
  readProjects,
  readSummary,
  renameProject,
  USER_PROJECT_FILE,
  writeSummary,
} from "@redwidow/core";
import { afterEach, expect, it, vi } from "vitest";
import {
  activateSelectedProject,
  applyProjectPlan,
  choosePreferredBox,
  createManagedSelectedProject,
  manageSelectedProject,
  type ProjectCreationHost,
  planProjectCreation,
  proposedProjectName,
  readProjectChoices,
} from "../src/logic/project-controls.js";
import { createSelectedProject } from "./fixtures/projects.js";

const dirs: string[] = [];
const temp = async () => {
  const dir = await mkdtemp(join(tmpdir(), "redwidow-project-ui-"));
  dirs.push(dir);
  return dir;
};

it("crée et active le projet sans dialogue sous la racine des projets, sans conteneur", async () => {
  const config = await temp();
  const root = await temp();
  const project = await createManagedSelectedProject(config, "Mission Démo", root);
  expect(project.workspace).toBe(join(root, "projects", "mission-demo"));
  expect(project.containers).toEqual([]);
  expect((await readProjectChoices(config)).activeId).toBe(project.id);
  expect(await readFile(join(config, USER_PROJECT_FILE), "utf8")).toContain(project.id);
});
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

it("crée et active un projet, conserve les précédents et permet de les sélectionner", async () => {
  const dir = await temp();
  expect(await readProjectChoices(dir)).toEqual({ activeId: null, projects: [] });
  const first = await createSelectedProject(dir, "Premier", dir, "kali-1");
  const second = await createSelectedProject(dir, "Second", dir, "kali-1");
  expect(await readProjectChoices(dir)).toEqual({
    activeId: second,
    projects: [
      { id: first, name: "Premier", workspace: dir },
      { id: second, name: "Second", workspace: dir },
    ],
  });
  await activateSelectedProject(dir, first);
  expect((await readProjectChoices(dir)).activeId).toBe(first);
  await expect(
    activateSelectedProject(dir, "11111111-1111-4111-8111-111111111111"),
  ).rejects.toMatchObject({ code: "project.absent" });
  expect((await readProjectChoices(dir)).activeId).toBe(first);
});

it("une erreur de lecture n'est pas présentée comme une liste vide", async () => {
  const dir = await temp();
  await writeFile(join(dir, USER_PROJECT_FILE), "cassé");
  await expect(readProjectChoices(dir)).rejects.toMatchObject({ code: "project.invalid" });
});

it("renomme une fiche inactive sans déplacer son dossier ni changer les identités", async () => {
  const dir = await temp();
  const first = await createSelectedProject(dir, "Premier", dir, "kali-1");
  const second = await createSelectedProject(dir, "Second", dir, "kali-1");
  await writeFile(join(dir, "preuve.txt"), "conservée");
  expect(
    await manageSelectedProject(dir, first, "rename", {
      busy: () => false,
      isCurrent: () => true,
      rename: async (name) => {
        expect(name).toBe("Premier");
        return "  Nouveau nom  ";
      },
      confirmRemove: async () => false,
    }),
  ).toBe(true);
  const result = await readProjectChoices(dir);
  expect(result.activeId).toBe(second);
  expect(result.projects[0]).toEqual({ id: first, name: "Nouveau nom", workspace: dir });
  expect(await readFile(join(dir, "preuve.txt"), "utf8")).toBe("conservée");
});

it("supprime la fiche active sans activer une autre ni supprimer ses données", async () => {
  const dir = await temp();
  const first = await createSelectedProject(dir, "Premier", dir, "kali-1");
  const second = await createSelectedProject(dir, "Second", dir, "kali-1");
  await writeSummary(dir, second, "Mémoire à conserver");
  await appendFinding(dir, second, { kind: "host", label: "Hôte à conserver", state: "confirmed" });
  const snapshot = await readFindings(dir, second);
  await associateContainer(dir, second, "kali-test", {
    listLabelPrefix: async () => [
      { name: "kali-test", family: "kali", state: "running", image: "kali", labels: {} },
    ],
  });
  await manageSelectedProject(dir, second, "remove", {
    busy: () => false,
    isCurrent: () => true,
    rename: async () => undefined,
    confirmRemove: async () => true,
  });
  expect(await readProjectChoices(dir)).toEqual({
    activeId: null,
    projects: [{ id: first, name: "Premier", workspace: dir }],
  });
  expect(await readSummary(dir, second)).toBe("Mémoire à conserver");
  expect(await readFindings(dir, second)).toEqual(snapshot);
});

it("une annulation, un tour en cours ou une cible périmée ne modifie rien", async () => {
  const dir = await temp();
  const id = await createSelectedProject(dir, "Projet", dir, "kali-1");
  const before = await readFile(join(dir, USER_PROJECT_FILE), "utf8");
  const host = {
    busy: () => false,
    isCurrent: () => true,
    rename: async () => undefined,
    confirmRemove: async () => false,
  };
  expect(await manageSelectedProject(dir, id, "rename", host)).toBe(false);
  expect(await manageSelectedProject(dir, id, "remove", host)).toBe(false);
  expect(
    await manageSelectedProject(dir, id, "remove", {
      ...host,
      busy: () => true,
      confirmRemove: async () => {
        throw Error("Dialogue interdit");
      },
    }),
  ).toBe(false);
  await expect(
    manageSelectedProject(dir, id, "rename", { ...host, rename: async () => "\0nom" }),
  ).rejects.toMatchObject({ code: "project.invalid" });
  expect(await readFile(join(dir, USER_PROJECT_FILE), "utf8")).toBe(before);
  let current = true;
  await expect(
    manageSelectedProject(dir, id, "remove", {
      ...host,
      isCurrent: () => current,
      confirmRemove: async () => {
        current = false;
        return true;
      },
    }),
  ).rejects.toThrow("changé");
  expect(await readFile(join(dir, USER_PROJECT_FILE), "utf8")).toBe(before);
});

it("revalide la fiche après le dialogue et refuse un projet modifié ailleurs", async () => {
  const dir = await temp();
  const id = await createSelectedProject(dir, "Projet", dir, "kali-1");
  await expect(
    manageSelectedProject(dir, id, "remove", {
      busy: () => false,
      isCurrent: () => true,
      rename: async () => undefined,
      confirmRemove: async () => {
        await renameProject(dir, id, "Renommé ailleurs");
        return true;
      },
    }),
  ).rejects.toThrow("changé");
  expect((await readProjectChoices(dir)).projects[0]?.name).toBe("Renommé ailleurs");
});

const creationHost = (over: Partial<ProjectCreationHost> = {}) => {
  const calls: string[] = [];
  const host: ProjectCreationHost = {
    pickExisting: async () => {
      calls.push("pick");
      return undefined;
    },
    askName: async (proposed) => {
      calls.push(`ask:${proposed}`);
      return undefined;
    },
    containerKnown: async (container) => {
      calls.push(`known:${container}`);
      return false;
    },
    ...over,
  };
  return { host, calls };
};

it("conteneur nommé mais inconnu : project.notFound, aucun dialogue, rien d'écrit", async () => {
  const config = await temp();
  const { host, calls } = creationHost();
  for (const kind of ["create", "adopt"] as const)
    await expect(
      planProjectCreation({ kind, name: "Mission", container: "inconnu" }, host),
    ).rejects.toMatchObject({ code: "project.notFound" });
  expect(calls).toEqual(["known:inconnu", "known:inconnu"]);
  expect(await readProjects(config)).toBeNull();
});

it("création sans conteneur : aucune relecture de l'hôte, projet autonome actif", async () => {
  const config = await temp();
  const data = await temp();
  const { host, calls } = creationHost();
  const plan = await planProjectCreation({ kind: "create", name: "Seul", container: "" }, host);
  expect(plan).toEqual({ kind: "create", name: "Seul", container: "" });
  expect(calls).toEqual([]);
  if (!plan) throw Error("plan absent");
  const project = await applyProjectPlan(config, data, plan);
  expect(project.workspace).toBe(join(data, "projects", "seul"));
  expect(project.containers).toEqual([]);
  expect((await readProjectChoices(config)).activeId).toBe(project.id);
});

it("création avec une boîte connue : projet sous la racine des projets, boîte préférée liée", async () => {
  const config = await temp();
  const data = await temp();
  const known = creationHost({ containerKnown: async (c) => c === "exegol-a" });
  const plan = await planProjectCreation(
    { kind: "create", name: "Dans conteneur", container: "exegol-a" },
    known.host,
  );
  expect(plan).toEqual({ kind: "create", name: "Dans conteneur", container: "exegol-a" });
  if (!plan) throw Error("plan absent");
  const project = await applyProjectPlan(config, data, plan);
  expect(project.workspace).toBe(join(data, "projects", "dans-conteneur"));
  expect(project.containers).toEqual(["exegol-a"]);
  expect(project.primary).toBe("exegol-a");
  expect((await readProjectChoices(config)).activeId).toBe(project.id);
});

it("dossier existant : le nom est proposé puis le projet adopté, sans conteneur", async () => {
  const config = await temp();
  const data = await temp();
  const folder = join(await temp(), "client");
  await mkdir(folder);
  const calls: string[] = [];
  const { host } = creationHost({
    pickExisting: async () => {
      calls.push("pick");
      return folder;
    },
    askName: async (proposed) => {
      calls.push(`ask:${proposed}`);
      return "Client";
    },
  });
  const plan = await planProjectCreation({ kind: "adopt", name: "", container: "" }, host);
  expect(calls).toEqual(["pick", "ask:client"]);
  expect(plan).toEqual({ kind: "adopt", name: "Client", folder, container: "" });
  if (!plan) throw Error("plan absent");
  const project = await applyProjectPlan(config, data, plan);
  expect(project.containers).toEqual([]);
  expect((await readProjectChoices(config)).activeId).toBe(project.id);
});

it("dossier existant : un nom fourni évite la question ; annulation = rien", async () => {
  const config = await temp();
  const inside = join(await temp(), "client");
  await mkdir(inside);
  const ask = vi.fn(async () => "x");
  const pick = vi.fn<() => Promise<string | undefined>>();
  const { host } = creationHost({ pickExisting: pick, askName: ask });
  pick.mockResolvedValueOnce(inside);
  expect(
    await planProjectCreation({ kind: "adopt", name: "Nommé", container: "" }, host),
  ).toMatchObject({ kind: "adopt", name: "Nommé" });
  expect(ask).not.toHaveBeenCalled();
  pick.mockResolvedValueOnce(undefined);
  expect(
    await planProjectCreation({ kind: "adopt", name: "", container: "" }, host),
  ).toBeUndefined();
  pick.mockResolvedValueOnce(inside);
  ask.mockResolvedValueOnce(undefined as never);
  expect(
    await planProjectCreation({ kind: "adopt", name: "", container: "" }, host),
  ).toBeUndefined();
  expect(await readProjects(config)).toBeNull();
});

it("dossier existant (plan direct) : déjà projet refusé par le cœur", async () => {
  const config = await temp();
  const data = await temp();
  const folder = join(await temp(), "client");
  await mkdir(folder);
  const plan = { kind: "adopt", name: "Un", folder, container: "kali-1" } as const;
  await applyProjectPlan(config, data, plan);
  await expect(applyProjectPlan(config, data, { ...plan, name: "Deux" })).rejects.toMatchObject({
    code: "project.folderAlreadyProject",
  });
});

it("proposedProjectName borne le nom de base du dossier", () => {
  expect(proposedProjectName("/a/b/Client X")).toBe("Client X");
  expect(proposedProjectName(`/a/${"x".repeat(200)}`)).toHaveLength(80);
});

const boxRow = (name: string) => ({
  state: "running" as const,
  name,
  image: "i",
  family: "kali" as const,
});
const fakeDocker = (...names: string[]) => ({
  listLabelPrefix: async () => names.map(boxRow),
});

it("boîte préférée : écrit containers et primary, remplace l'ancienne et reste unique", async () => {
  const config = await temp();
  const data = await temp();
  const project = await createManagedSelectedProject(config, "Pref", data, "kali-a");
  const docker = fakeDocker("kali-a", "kali-b");
  await choosePreferredBox(config, project.id, "kali-b", docker);
  const stored = (await readProjects(config))?.projects[0];
  expect(stored?.containers).toEqual(["kali-b"]);
  expect(stored?.primary).toBe("kali-b");
  // Répéter le même choix ne change rien.
  await choosePreferredBox(config, project.id, "kali-b", docker);
  expect((await readProjects(config))?.projects[0]?.containers).toEqual(["kali-b"]);
});

it("boîte préférée « aucune » : vide containers et primary", async () => {
  const config = await temp();
  const data = await temp();
  const project = await createManagedSelectedProject(config, "Pref", data, "kali-a");
  await choosePreferredBox(config, project.id, "", fakeDocker("kali-a"));
  const stored = (await readProjects(config))?.projects[0];
  expect(stored?.containers).toEqual([]);
  expect(stored?.primary).toBeUndefined();
});

it("boîte préférée : un nom inconnu de Docker ou un projet inconnu n'écrit rien", async () => {
  const config = await temp();
  const data = await temp();
  const project = await createManagedSelectedProject(config, "Pref", data, "kali-a");
  await expect(
    choosePreferredBox(config, project.id, "kali-fantome", fakeDocker("kali-a")),
  ).rejects.toMatchObject({ code: "project.notFound" });
  await expect(
    choosePreferredBox(
      config,
      "33333333-3333-4333-8333-333333333333",
      "kali-a",
      fakeDocker("kali-a"),
    ),
  ).rejects.toMatchObject({ code: "project.absent" });
  const stored = (await readProjects(config))?.projects[0];
  expect(stored?.containers).toEqual(["kali-a"]);
  expect(stored?.primary).toBe("kali-a");
});

it("boîte préférée : le nom court est résolu en nom réel", async () => {
  const config = await temp();
  const data = await temp();
  const project = await createManagedSelectedProject(config, "Pref", data);
  await choosePreferredBox(config, project.id, "exegol-lab", {
    listLabelPrefix: async () => [{ ...boxRow("exegol-lab"), family: "exegol" as const }],
  });
  expect((await readProjects(config))?.projects[0]?.primary).toBe("exegol-lab");
});
