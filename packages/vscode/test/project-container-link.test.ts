import { randomUUID } from "node:crypto";
import { resolveExegolContainer, resolveKaliContainer, type StoredProject } from "@redwidow/core";
import { expect, it, vi } from "vitest";
import { parseWebviewMessage } from "../src/logic/approval.js";
import {
  linkContainerToProject,
  unlinkedContainerMentions,
} from "../src/logic/project-container-link.js";

it("une mention existante non liée propose la liaison sans autoriser l’exécution", () => {
  const rows = [
    { name: "kali-1", family: "kali" },
    { name: "exegol-lab", family: "exegol" },
  ];
  expect(
    unlinkedContainerMentions("tester @kali-1 @lab @inexistant", rows, ["exegol-lab"]),
  ).toEqual(["kali-1"]);
  const target = { allowed: [], mentions: ["kali-1"], projectId: randomUUID() };
  expect(() => resolveKaliContainer(target, "kali-1", rows)).toThrow();
});

it("un conteneur lié est utilisable sans mention, pour les deux familles", () => {
  const rows = [
    { name: "kali-1", family: "kali" },
    { name: "exegol-lab", family: "exegol" },
  ];
  const target = { allowed: rows.map((row) => row.name), mentions: [], projectId: randomUUID() };
  expect(resolveKaliContainer(target, "kali-1", rows)).toBe("kali-1");
  expect(resolveExegolContainer(target, "exegol-lab", rows)).toBe("exegol-lab");
});

it("la carte et le cockpit partagent le même parcours, avant et après liaison", async () => {
  const project: StoredProject = {
    id: randomUUID(),
    name: "Démo",
    workspace: "/projet",
    containers: [],
  };
  const read = async () => ({ activeId: project.id, projects: [project] });
  const link = vi.fn(async () => {
    project.containers = [...project.containers, "kali-1"];
    return "lié";
  });
  expect(
    await linkContainerToProject("kali-1", { read, prepareRuntime: async () => undefined, link }),
  ).toBe("lié");
  expect(link).toHaveBeenCalledOnce();
});

it("refuse une liaison si le projet change pendant la préparation", async () => {
  const project: StoredProject = {
    id: randomUUID(),
    name: "Démo",
    workspace: "/projet",
    containers: [],
  };
  let activeId = project.id;
  const link = vi.fn(async () => undefined);
  await expect(
    linkContainerToProject("kali-1", {
      read: async () => ({ activeId, projects: [project] }),
      prepareRuntime: async () => {
        activeId = randomUUID();
      },
      link,
    }),
  ).rejects.toMatchObject({ code: "project.absent" });
  expect(link).not.toHaveBeenCalled();
});

it("vérifie l’identité de la proposition avant toute préparation", async () => {
  const project: StoredProject = {
    id: randomUUID(),
    name: "Démo",
    workspace: "/projet",
    containers: [],
  };
  const prepareRuntime = vi.fn(async () => undefined);
  const link = vi.fn(async () => undefined);
  await expect(
    linkContainerToProject("kali-1", {
      expectedProjectId: randomUUID(),
      read: async () => ({ activeId: project.id, projects: [project] }),
      prepareRuntime,
      link,
    }),
  ).rejects.toMatchObject({ code: "project.absent" });
  expect(prepareRuntime).not.toHaveBeenCalled();
  expect(link).not.toHaveBeenCalled();
});

it("revalide les messages de la carte et du bandeau", () => {
  expect(parseWebviewMessage({ type: "openCockpit" })).toEqual({ type: "openCockpit" });
  expect(parseWebviewMessage({ type: "linkMention", name: "kali-1" })).toEqual({
    type: "linkMention",
    name: "kali-1",
  });
  expect(parseWebviewMessage({ type: "linkMention", name: "../../secret" })).toBeNull();
  expect(
    parseWebviewMessage({ type: "linkMention", name: "kali-1", projectId: "forgé" }),
  ).toBeNull();
});

it("un changement de dossier sous le même id annule la liaison avant l’allowlist", async () => {
  const project: StoredProject = {
    id: randomUUID(),
    name: "Démo",
    workspace: "/projet",
    containers: [],
  };
  let current = project;
  const link = vi.fn(async () => undefined);
  await expect(
    linkContainerToProject("kali-1", {
      read: async () => ({ activeId: project.id, projects: [current] }),
      prepareRuntime: async () => {
        current = { ...project, workspace: "/autre" };
      },
      link,
    }),
  ).rejects.toMatchObject({ code: "project.absent" });
  expect(link).not.toHaveBeenCalled();
});
