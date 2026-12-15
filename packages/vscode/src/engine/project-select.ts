import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { activeProject, CodedError, type ProjectFile, type StoredProject } from "@redwidow/core";

/** Chemin canonique, ou `null` si le dossier est absent ou illisible (jamais d'exception). */
async function canonical(path: string): Promise<string | null> {
  if (path === "" || !isAbsolute(path)) return null;
  try {
    return await realpath(path);
  } catch {
    return null;
  }
}

/**
 * Projet du moteur pour un dossier de travail : celui dont le `workspace` a le même `realpath`
 * que `dir` (le premier dans l'ordre du fichier si plusieurs partagent ce dossier) ; à défaut,
 * le projet actif. Un workspace absent ne correspond à rien. Permet à des tasks de projets
 * différents de tourner en parallèle, chacune dans son projet (VS Code et chat : repli inchangé).
 */
export async function selectProject(file: ProjectFile, dir: string): Promise<StoredProject | null> {
  const wanted = await canonical(dir);
  if (wanted !== null) {
    for (const project of file.projects) {
      if ((await canonical(project.workspace)) === wanted) return project;
    }
  }
  return activeProject(file);
}

/**
 * Contrôle bloquant : le dossier du projet sélectionné doit être celui du moteur, sinon
 * `project.invalid` (aucune action ne part vers un autre dossier de mission).
 */
export async function assertProjectCoherent(
  project: StoredProject,
  projectRoot: string,
): Promise<void> {
  if ((await realpath(project.workspace)) !== (await realpath(projectRoot)))
    throw new CodedError("project.invalid");
}
