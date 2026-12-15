import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  REPATRIATE_MAX_DEPTH,
  REPATRIATE_MAX_FILES,
  repatriateOutputs,
  safeBoxName,
} from "../src/docker/output-repatriate.js";

/** Projet `<tmp>/projet` (dossier outputs absent) et dossier d'exécution `<échange>/outputs/redwidow-exec-x`. */
async function setup() {
  const base = await mkdtemp(join(tmpdir(), "redwidow-rep-"));
  const project = join(base, "projet");
  await mkdir(project);
  const source = join(base, "echange", "outputs", "redwidow-exec-x");
  await mkdir(source, { recursive: true });
  const projectOutputs = join(project, "outputs");
  return { base, project, projectOutputs, source };
}

describe("safeBoxName", () => {
  it("accepte lettres, chiffres, - _ . et refuse le reste", () => {
    expect(safeBoxName("kali-1_a.b")).toBe("kali-1_a.b");
    for (const bad of ["", ".", "..", "a/b", "a b", "a\0b", "é"])
      expect(safeBoxName(bad)).toBeUndefined();
  });
});

describe("repatriateOutputs", () => {
  it("copie nominale, avec sous-dossier et modes restreints", async () => {
    const { source, projectOutputs } = await setup();
    await writeFile(join(source, "stdout.txt"), "bonjour");
    await mkdir(join(source, "sous"));
    await writeFile(join(source, "sous", "a.txt"), "a");
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied.sort()).toEqual(["sous/a.txt", "stdout.txt"]);
    const dest = join(projectOutputs, "lab", "redwidow-exec-x");
    expect(await readFile(join(dest, "stdout.txt"), "utf8")).toBe("bonjour");
    if (process.platform !== "win32") {
      const { statSync } = await import("node:fs");
      expect(statSync(join(dest, "stdout.txt")).mode & 0o777).toBe(0o600);
      expect(statSync(join(dest, "sous")).mode & 0o777).toBe(0o700);
    }
  });

  it("ignore les liens symboliques, y compris vers /etc/passwd", async () => {
    const { source, projectOutputs, base } = await setup();
    await writeFile(join(source, "ok.txt"), "ok");
    await symlink("/etc/passwd", join(source, "passwd"));
    await mkdir(join(base, "dehors"));
    await writeFile(join(base, "dehors", "secret"), "s");
    await symlink(join(base, "dehors"), join(source, "dossier"));
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied).toEqual(["ok.txt"]);
    expect(report.ignored).toBe(2);
    const dest = join(projectOutputs, "lab", "redwidow-exec-x");
    expect(existsSync(join(dest, "passwd"))).toBe(false);
    expect(existsSync(join(dest, "dossier"))).toBe(false);
  });

  it("refuse un nom de boîte dangereux", async () => {
    const { source, projectOutputs } = await setup();
    await writeFile(join(source, "a.txt"), "a");
    for (const box of ["..", "a/b", ""]) {
      const report = repatriateOutputs({ source, projectOutputs, box });
      expect(report.failed).toBeDefined();
      expect(report.copied).toEqual([]);
    }
    expect(existsSync(projectOutputs)).toBe(false);
  });

  it("refuse un nom d'entrée dangereux", async () => {
    if (process.platform === "win32") return;
    const { source, projectOutputs } = await setup();
    await writeFile(join(source, "ok.txt"), "ok");
    // Le seul nom dangereux représentable sous POSIX : un antislash dans le nom.
    await writeFile(join(source, "a\\b"), "x");
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied).toEqual(["ok.txt"]);
    expect(report.refused).toBe(1);
  });

  it("signale le dépassement du nombre de fichiers", async () => {
    const { source, projectOutputs } = await setup();
    for (let i = 0; i < REPATRIATE_MAX_FILES + 3; i++)
      await writeFile(join(source, `f${String(i).padStart(4, "0")}`), "x");
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied).toHaveLength(REPATRIATE_MAX_FILES);
    expect(report.notCopied).toBe(3);
  });

  it("signale le dépassement de profondeur", async () => {
    const { source, projectOutputs } = await setup();
    let dir = source;
    for (let i = 0; i < REPATRIATE_MAX_DEPTH + 2; i++) {
      await writeFile(join(dir, "f.txt"), "x");
      dir = join(dir, `d${i}`);
      await mkdir(dir);
    }
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied).toHaveLength(REPATRIATE_MAX_DEPTH + 1);
    expect(report.notCopied).toBe(1);
  });

  it("signale un fichier trop gros (plafond de taille)", async () => {
    const { source, projectOutputs } = await setup();
    await writeFile(join(source, "petit.txt"), "x");
    // Fichier creux de 33 Mio : dépasse le plafond par fichier sans occuper de disque.
    const { truncateSync, writeFileSync } = await import("node:fs");
    writeFileSync(join(source, "gros.bin"), "");
    truncateSync(join(source, "gros.bin"), 33 * 1024 * 1024);
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.copied).toEqual(["petit.txt"]);
    expect(report.notCopied).toBe(1);
  });

  it("n'écrase pas une destination existante", async () => {
    const { source, projectOutputs } = await setup();
    await writeFile(join(source, "a.txt"), "nouveau");
    const dest = join(projectOutputs, "lab", "redwidow-exec-x");
    await mkdir(dest, { recursive: true });
    await writeFile(join(dest, "a.txt"), "ancien");
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.existing).toBe(1);
    expect(report.copied).toEqual([]);
    expect(readFileSync(join(dest, "a.txt"), "utf8")).toBe("ancien");
  });

  it("refuse une sortie du projet par un lien dans le chemin de destination", async () => {
    if (process.platform === "win32") return;
    const { source, projectOutputs, base } = await setup();
    await writeFile(join(source, "a.txt"), "a");
    const dehors = join(base, "dehors");
    await mkdir(dehors);
    await mkdir(projectOutputs);
    await symlink(dehors, join(projectOutputs, "lab"));
    const report = repatriateOutputs({ source, projectOutputs, box: "lab" });
    expect(report.failed).toBeDefined();
    expect(existsSync(join(dehors, "redwidow-exec-x"))).toBe(false);
    // Le dossier outputs lui-même, lien vers l'extérieur, est refusé aussi.
    const second = await setup();
    await writeFile(join(second.source, "a.txt"), "a");
    const out2 = join(second.base, "dehors2");
    await mkdir(out2);
    await symlink(out2, second.projectOutputs);
    const again = repatriateOutputs({
      source: second.source,
      projectOutputs: second.projectOutputs,
      box: "lab",
    });
    expect(again.failed).toBeDefined();
    expect(existsSync(join(out2, "lab"))).toBe(false);
  });
});
