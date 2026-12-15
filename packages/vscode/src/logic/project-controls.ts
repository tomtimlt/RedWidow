import { basename } from "node:path";
import {
  adoptProjectDirectory,
  associateContainer,
  CodedError,
  createManagedProject,
  type DockerClient,
  dissociateContainer,
  lookupContainer,
  readProjects,
  removeProject,
  renameProject,
  setActiveProject,
  setPrimaryContainer,
} from "@redwidow/core";
import { t } from "@redwidow/messages";

export interface ProjectChoices {
  activeId: string | null;
  projects: { id: string; name: string; workspace: string }[];
}

/** Liste réelle des projets ; les erreurs de lecture restent observables par l'hôte. */
export async function readProjectChoices(configDir: string): Promise<ProjectChoices> {
  const file = await readProjects(configDir);
  return {
    activeId: file?.activeId ?? null,
    projects: file?.projects.map(({ id, name, workspace }) => ({ id, name, workspace })) ?? [],
  };
}

/** L'id est validé et recherché par le cœur, sans cible d'exécution implicite. */
export async function activateSelectedProject(configDir: string, projectId: string): Promise<void> {
  await setActiveProject(configDir, projectId);
}

/**
 * Boîte préférée d'un projet : `containers` ne contient plus qu'elle et `primary` la désigne ;
 * `""` vide la liste. Le nom est résolu dans la liste Docker relue côté hôte : inconnu ou ambigu,
 * `project.notFound` et rien n'est écrit. Les fonctions du cœur font chaque écriture.
 */
export async function choosePreferredBox(
  configDir: string,
  projectId: string,
  name: string,
  docker: Pick<DockerClient, "listLabelPrefix">,
): Promise<void> {
  const project = (await readProjects(configDir))?.projects.find((p) => p.id === projectId);
  if (project === undefined) throw new CodedError("project.absent");
  if (name === "") {
    for (const other of project.containers) await dissociateContainer(configDir, projectId, other);
    return;
  }
  const real = lookupContainer(name, await docker.listLabelPrefix());
  if (real === null) throw new CodedError("project.notFound", { name });
  await associateContainer(configDir, projectId, real, docker);
  for (const other of project.containers)
    if (other !== real) await dissociateContainer(configDir, projectId, other);
  await setPrimaryContainer(configDir, projectId, real);
}

/** Le projet est créé sous la racine des projets du serveur (ADR 0055) ; la boîte est facultative. */
export async function createManagedSelectedProject(
  configDir: string,
  name: string,
  dataDir: string,
  container?: string,
) {
  const project = await createManagedProject(configDir, name, dataDir, {
    ...(container !== undefined && { container }),
  });
  await activateSelectedProject(configDir, project.id);
  return project;
}

/**
 * Choix de création venu de la webview : aucun chemin, seulement un nom et une boîte préférée
 * facultative (`""` : aucune, ADR 0055).
 */
export type ProjectCreationChoice =
  | { kind: "create"; name: string; container: string }
  /** `name` vide : l'hôte propose le nom de base du dossier choisi. */
  | { kind: "adopt"; name: string; container: string };

/** Dialogues et relectures de l'hôte : c'est lui seul qui fournit les chemins (ADR 0050, 0055). */
export interface ProjectCreationHost {
  /** Sélecteur natif de dossier ; `undefined` si annulé. */
  pickExisting(): Promise<string | undefined>;
  /** Nom proposé puis éventuellement modifié ; `undefined` si annulé. */
  askName(proposed: string): Promise<string | undefined>;
  /** Vrai si le conteneur est connu de l'hôte (relu côté hôte, jamais fourni par la webview). */
  containerKnown(container: string): Promise<boolean>;
}

/** Ce qu'il reste à écrire une fois les dialogues terminés ; aucune écriture n'a eu lieu. */
export type ProjectCreationPlan =
  | { kind: "create"; name: string; container: string }
  | { kind: "adopt"; name: string; folder: string; container: string };

/** Nom de base du dossier, borné comme un nom de projet. */
export function proposedProjectName(folder: string): string {
  return basename(folder)
    .replace(/[\0\r\n]/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * Une annulation d'un dialogue renvoie `undefined` : rien n'est créé. Une boîte nommée mais
 * inconnue de l'hôte est refusée ; sans boîte (`""`), rien d'autre n'est exigé (ADR 0055).
 */
export async function planProjectCreation(
  choice: ProjectCreationChoice,
  host: ProjectCreationHost,
): Promise<ProjectCreationPlan | undefined> {
  if (choice.container !== "" && !(await host.containerKnown(choice.container)))
    throw new CodedError("project.notFound", { name: choice.container });
  if (choice.kind === "create")
    return { kind: "create", name: choice.name, container: choice.container };
  const folder = await host.pickExisting();
  if (folder === undefined) return undefined;
  const name = choice.name !== "" ? choice.name : await host.askName(proposedProjectName(folder));
  if (name === undefined || name === "") return undefined;
  return { kind: "adopt", name, folder, container: choice.container };
}

/** Crée ou reprend le dossier, puis active le projet. Les contrôles de chemin restent ceux du cœur. */
export async function applyProjectPlan(
  configDir: string,
  dataDir: string,
  plan: ProjectCreationPlan,
) {
  if (plan.kind === "create")
    return createManagedSelectedProject(configDir, plan.name, dataDir, plan.container);
  const project = await adoptProjectDirectory(configDir, plan.name, plan.folder, {
    container: plan.container,
  });
  await activateSelectedProject(configDir, project.id);
  return project;
}

export interface ProjectManagementHost {
  isCurrent(): boolean;
  busy(): boolean;
  rename(name: string): Promise<string | undefined>;
  confirmRemove(name: string): Promise<boolean>;
}

/** Relecture après dialogue : une action périmée ne modifie jamais un autre projet. */
export async function manageSelectedProject(
  configDir: string,
  projectId: string,
  action: "rename" | "remove",
  host: ProjectManagementHost,
): Promise<boolean> {
  const file = await readProjects(configDir);
  const selected = file?.projects.find((project) => project.id === projectId);
  if (!selected) throw new Error(t("Ce projet n’existe plus."));
  if (host.busy() || !host.isCurrent()) return false;
  const name = action === "rename" ? await host.rename(selected.name) : undefined;
  if (action === "rename" && name === undefined) return false;
  if (action === "remove" && !(await host.confirmRemove(selected.name))) return false;
  const fresh = await readProjects(configDir);
  if (
    host.busy() ||
    !host.isCurrent() ||
    fresh?.activeId !== file?.activeId ||
    JSON.stringify(fresh?.projects.find((project) => project.id === projectId)) !==
      JSON.stringify(selected)
  )
    throw new Error(t("Le projet ou le travail en cours a changé. Recommencez l’action."));
  if (action === "rename") await renameProject(configDir, projectId, name?.trim() ?? "");
  else await removeProject(configDir, projectId);
  return true;
}
