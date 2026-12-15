import { lstat, realpath, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { projectsRoot } from "@redwidow/core";

/** Verdict sur le dossier d'un projet : effaçable (`managed`) ou conservé, avec la raison. */
export type ProjectFolder =
  | { kind: "managed"; real: string }
  | { kind: "kept"; reason: "absent" | "link" | "outside" | "failed" };

/**
 * Juge le dossier d'un projet (ADR 0056, 3.7). Il n'est effaçable que si son `realpath` est un enfant
 * direct du `realpath` de `<données>/projects` et que l'entrée n'est pas un lien symbolique. Un dossier
 * adopté ailleurs, un lien, un non-dossier ou une erreur de lecture : conservé, jamais effacé.
 */
export async function classifyProjectFolder(
  dataDir: string,
  workspace: string,
): Promise<ProjectFolder> {
  try {
    const info = await lstat(workspace).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (info === null) return { kind: "kept", reason: "absent" };
    if (info.isSymbolicLink()) return { kind: "kept", reason: "link" };
    if (!info.isDirectory()) return { kind: "kept", reason: "outside" };
    const root = await realpath(projectsRoot(dataDir)).catch(() => null);
    if (root === null) return { kind: "kept", reason: "outside" };
    const real = await realpath(workspace);
    if (real === root || dirname(real) !== root) return { kind: "kept", reason: "outside" };
    return { kind: "managed", real };
  } catch {
    return { kind: "kept", reason: "failed" };
  }
}

/**
 * Efface le dossier d'un projet géré. `rm` récursif ne suit aucun lien : un lien interne est supprimé
 * lui-même, jamais sa cible. Le verdict est recalculé ici (pas de confiance dans un verdict ancien).
 * Renvoie le verdict ; une erreur d'effacement remonte (le registre n'est alors pas modifié).
 */
export async function eraseProjectFolder(
  dataDir: string,
  workspace: string,
): Promise<ProjectFolder> {
  const verdict = await classifyProjectFolder(dataDir, workspace);
  if (verdict.kind === "managed") await rm(verdict.real, { recursive: true, force: false });
  return verdict;
}
