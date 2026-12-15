import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProjectFile, StoredProject } from "@redwidow/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertProjectCoherent, selectProject } from "../src/engine/project-select.js";

let base: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "rw-select-"));
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const dir = (name: string): string => {
  const path = join(base, name);
  mkdirSync(path);
  return path;
};
const project = (id: string, workspace: string, containers: string[] = []): StoredProject =>
  ({ id, name: id, workspace, containers }) as unknown as StoredProject;
const file = (projects: StoredProject[], activeId: string | null): ProjectFile =>
  ({ projects, activeId }) as unknown as ProjectFile;

describe("selectProject (projet du moteur par dossier de travail)", () => {
  it("un cwd égal au workspace d'un projet non actif sélectionne ce projet", async () => {
    const a = dir("a");
    const b = dir("b");
    const f = file([project("pa", a, ["ca"]), project("pb", b, ["cb"])], "pa");
    const chosen = await selectProject(f, b);
    expect(chosen?.id).toBe("pb");
    expect(chosen?.containers).toEqual(["cb"]);
  });

  it("un cwd hors projet retombe sur le projet actif, ou null sans actif", async () => {
    const a = dir("a");
    const other = dir("autre");
    const f = file([project("pa", a)], "pa");
    expect((await selectProject(f, other))?.id).toBe("pa");
    expect(await selectProject(file([project("pa", a)], null), other)).toBeNull();
  });

  it("un workspace absent ne correspond à rien et ne lève pas", async () => {
    const a = dir("a");
    const f = file([project("pgone", join(base, "disparu")), project("pa", a)], "pa");
    expect((await selectProject(f, join(base, "disparu")))?.id).toBe("pa");
  });

  it("deux projets au même workspace : le premier dans l'ordre du fichier", async () => {
    const a = dir("a");
    const f = file([project("p1", a), project("p2", a)], "p2");
    expect((await selectProject(f, a))?.id).toBe("p1");
  });
});

describe("assertProjectCoherent", () => {
  it("accepte le même dossier et lève project.invalid sinon", async () => {
    const a = dir("a");
    const b = dir("b");
    await expect(assertProjectCoherent(project("pa", a), a)).resolves.toBeUndefined();
    await expect(assertProjectCoherent(project("pa", a), b)).rejects.toMatchObject({
      code: "project.invalid",
    });
  });
});
