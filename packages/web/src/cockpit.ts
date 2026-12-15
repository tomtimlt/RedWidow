import {
  CodedError,
  createDockerClient,
  createManagedProject,
  createRecorder,
  defaultConfigDir,
  type LabelPrefixContainer,
  readProjects,
  removeProject,
  resolveBinary,
  setActiveProject,
} from "@redwidow/core";
import {
  type CockpitCapabilities,
  type CockpitViewPayload,
  listCockpitImages,
  loadCockpitView,
} from "@redwidow/vscode/logic/cockpit";
import { removeListedContainer } from "@redwidow/vscode/logic/container-remove";
import type { Host } from "@redwidow/vscode/logic/host";
import { type ExchangeKept, removeExchangeFolder } from "./boxes.js";
import type { CockpitDocker, ServerConfig } from "./config.js";
import { createKaliBox, KaliRefused, type Report } from "./kali.js";
import { classifyProjectFolder, eraseProjectFolder } from "./projects.js";
import type { ViewRegistry } from "./registry.js";
import type { CockpitWebMessage } from "./views.js";

/** Ce que le cockpit web sait faire : pas de terminal ni de création Exegol ; copie de commande, projets. */
export const WEB_CAPABILITIES: CockpitCapabilities = {
  terminal: false,
  copyExec: true,
  createExegol: false,
  manageProjects: true,
};

/** Message affiché quand une opération sur un projet échoue (jamais de chemin ni de détail interne). */
const PROJECT_FAILURE = "L'opération sur le projet a échoué.";
const KALI_FAILURE =
  "La création de la boîte a échoué (image, démon Docker ou dossier d'échange). Réessayez.";
const TURN_RUNNING = "Arrêtez les tours en cours avant de changer de projet.";
const PROJECT_KEPT_REASON = {
  absent: "son dossier est introuvable",
  link: "son dossier est un lien symbolique",
  outside: "son dossier n'est pas dans le dossier des projets du serveur",
  failed: "son dossier n'a pas pu être vérifié",
} as const;

/** Erreur dont le message est écrit par nous (français, sans détail interne) : affichée telle quelle. */
class UserError extends Error {}

const KEPT_REASON: Record<ExchangeKept, string> = {
  none: "",
  link: "c'est un lien symbolique",
  outside: "il n'est pas directement sous la racine des boîtes (ancien montage)",
  shared: "un autre conteneur le monte encore",
  failed: "la suppression a échoué",
};

/** Message affiché au navigateur : jamais la sortie de Docker ni un détail interne. */
function shown(error: unknown, fallback?: string): string {
  if (error instanceof UserError || error instanceof KaliRefused) return error.message;
  if (fallback !== undefined) return fallback;
  if (error instanceof CodedError && error.code === "process.notFound")
    return "Docker est introuvable sur le serveur.";
  return "Docker n'a pas pu exécuter l'opération (démon injoignable ou action refusée).";
}

/**
 * Branche la vue `cockpit` (ADR 0056, lot 3) : lecture des boîtes, démarrage, arrêt, copie de la
 * commande `docker exec` et destruction. Seul un message validé d'une session authentifiée déclenche
 * une action ; le serveur ne reçoit que des noms de conteneurs déjà listés, jamais un chemin.
 */
export function attachCockpit(options: {
  config: ServerConfig;
  host: Host;
  registry: ViewRegistry;
  /** Racine des dossiers d'échange, déjà validée (`<données>/boxes`). */
  boxesRoot: string;
  /** Le chat : refus pendant un tour, et redémarrage du moteur quand le projet actif change. */
  chat: { busy(): boolean; restartForProject(): boolean };
  log: (line: string) => void;
}): void {
  const { config, host, registry, boxesRoot, chat, log } = options;
  const override = config.cockpit ?? {};
  const configDir = override.configDir ?? defaultConfigDir();
  const docker = (): CockpitDocker =>
    override.createDocker?.() ??
    createDockerClient({ recorder: createRecorder(), binary: "docker", timeoutMs: 15_000 });
  /** Création de boîte : pas de délai court de 15 s, `docker run` peut être lent. */
  const kaliDocker = (): CockpitDocker =>
    override.createDocker?.() ??
    createDockerClient({ recorder: createRecorder(), binary: "docker" });
  let busy = false;
  /** Annulation de l'opération longue en cours (création d'une boîte Kali). */
  let abort: AbortController | null = null;

  const pushView = async (reply: (message: unknown) => void): Promise<void> => {
    try {
      const view: CockpitViewPayload = await loadCockpitView({
        configDir,
        resolveBin: override.resolveBin ?? resolveBinary,
        createDocker: docker,
        capabilities: WEB_CAPABILITIES,
        containersRoot: () => boxesRoot,
      });
      reply(view);
    } catch (error) {
      log(`cockpit : lecture impossible (${error instanceof Error ? error.name : "inconnue"})`);
      reply({ type: "operation", busy: false, stage: "Lecture impossible", error: shown(error) });
    }
  };

  const listed = async (name: string): Promise<LabelPrefixContainer> => {
    const row = (await docker().listLabelPrefix()).find((r) => r.name === name);
    if (row === undefined) throw new UserError("Boîte introuvable : actualisez la liste.");
    return row;
  };

  /** Détruit le conteneur (confirmation par saisie du nom), puis son dossier d'échange. */
  async function destroy(name: string): Promise<string> {
    const row = await listed(name);
    const result = await removeListedContainer(name, {
      configDir,
      createDocker: docker,
      confirm: async (info) => {
        const projects = info.projects.map((p) => p.name).join(", ") || "aucun";
        const answer = await host.dialogs.inputBox({
          title: "Détruire la boîte",
          prompt:
            `Détruire « ${info.name} » (${info.family}) ?${info.force ? " Elle est en cours et sera arrêtée de force." : ""} ` +
            "Les fichiers internes non montés seront perdus. Son dossier d'échange sera supprimé : " +
            "seul outputs/ a déjà été rapatrié dans les projets. " +
            `Projets associés : ${projects}. Saisissez le nom exact de la boîte pour confirmer.`,
          placeHolder: info.name,
        });
        return answer === info.name;
      },
    });
    if (result.status === "cancelled") return "Opération annulée";
    // Le conteneur n'existe plus : le dossier est jugé sur une liste relue (échec de relecture = conservé).
    let folder: Awaited<ReturnType<typeof removeExchangeFolder>>;
    try {
      folder = await removeExchangeFolder(
        boxesRoot,
        row.workspace,
        await docker().listLabelPrefix(),
      );
    } catch {
      folder = { status: "kept", reason: "failed" };
    }
    const notes: string[] = [];
    if (result.status === "partial")
      notes.push("Le conteneur est supprimé, mais ses associations restent à nettoyer.");
    if (folder.status === "kept" && folder.reason !== "none")
      notes.push(`Le dossier d'échange est conservé : ${KEPT_REASON[folder.reason]}.`);
    if (notes.length > 0) throw new UserError(notes.join(" "));
    return folder.status === "removed"
      ? "Boîte détruite, dossier d'échange supprimé."
      : "Boîte détruite.";
  }

  /** Une seule opération longue à la fois ; l'annulation (`cancelOperation`) coupe son signal. */
  async function operation(
    reply: (message: unknown) => void,
    stage: string,
    work: (signal: AbortSignal, report: Report) => Promise<string>,
    failure?: string,
  ): Promise<void> {
    busy = true;
    const controller = new AbortController();
    abort = controller;
    let lastAt = 0;
    let lastStage: string | undefined;
    const report: Report = (fields) => {
      const now = Date.now();
      if (fields.stage === lastStage && now - lastAt < 120) return;
      lastStage = fields.stage;
      lastAt = now;
      reply({ type: "operation", busy: true, ...fields });
    };
    reply({ type: "operation", busy: true, stage });
    try {
      reply({ type: "operation", busy: false, stage: await work(controller.signal, report) });
    } catch (error) {
      if (controller.signal.aborted)
        reply({ type: "operation", busy: false, stage: "Opération annulée" });
      else {
        const what = error instanceof CodedError ? error.code : (error as Error)?.name;
        log(`cockpit : échec de l'opération (${what ?? "inconnue"})`);
        reply({
          type: "operation",
          busy: false,
          stage: "Échec de l'opération",
          error: shown(error, failure),
        });
      }
    } finally {
      busy = false;
      abort = null;
      await pushView(reply);
    }
  }

  /** Active un projet : refus pendant un tour ; le moteur du chat redémarre (Bypass éteint). */
  async function activate(projectId: string): Promise<string> {
    if (chat.busy()) throw new UserError(TURN_RUNNING);
    const file = await readProjects(configDir);
    const project = file?.projects.find((p) => p.id === projectId);
    if (project === undefined)
      throw new UserError("Ce projet n'existe plus : actualisez la liste.");
    if (file?.activeId === projectId) return "Ce projet est déjà actif.";
    await setActiveProject(configDir, projectId);
    chat.restartForProject();
    return `Projet « ${project.name} » activé.`;
  }

  /** Crée le projet (nom seulement ; dossier choisi par le cœur) ; le moteur redémarre si l'actif change. */
  async function create(name: string): Promise<string> {
    const before = (await readProjects(configDir))?.activeId ?? null;
    const project = await createManagedProject(configDir, name, config.dataDir);
    if (((await readProjects(configDir))?.activeId ?? null) !== before) chat.restartForProject();
    return `Projet « ${project.name} » créé.`;
  }

  /** Supprime un projet : saisie du nom exact, jamais le projet actif ni pendant un tour (ADR 0056, 3.7). */
  async function deleteProject(projectId: string): Promise<string> {
    if (chat.busy()) throw new UserError(TURN_RUNNING);
    const file = await readProjects(configDir);
    const project = file?.projects.find((p) => p.id === projectId);
    if (file === null || project === undefined)
      throw new UserError("Ce projet n'existe plus : actualisez la liste.");
    if (file.activeId === projectId)
      throw new UserError(
        "Le projet actif ne peut pas être supprimé : activez-en un autre d'abord.",
      );
    const verdict = await classifyProjectFolder(config.dataDir, project.workspace);
    const answer = await host.dialogs.inputBox({
      title: "Supprimer le projet",
      prompt:
        verdict.kind === "managed"
          ? `Supprimer « ${project.name} » ? Son dossier sera effacé définitivement, avec les journaux et les résultats rapatriés qu'il contient. `
          : `Retirer « ${project.name} » de la liste ? Son dossier ne sera pas effacé (${verdict.reason === "absent" ? PROJECT_KEPT_REASON.absent : PROJECT_KEPT_REASON[verdict.reason]}). `,
      placeHolder: project.name,
    });
    if (answer !== project.name) return "Opération annulée";
    // Relecture après le dialogue : un tour ou un changement de projet entre-temps annule la suppression.
    const fresh = await readProjects(configDir);
    if (
      chat.busy() ||
      fresh?.activeId === projectId ||
      !fresh?.projects.some((p) => p.id === projectId)
    )
      throw new UserError("Le projet ou le travail en cours a changé : recommencez l'action.");
    const erased = await eraseProjectFolder(config.dataDir, project.workspace);
    await removeProject(configDir, projectId);
    return erased.kind === "managed"
      ? "Projet supprimé, dossier effacé."
      : `Projet retiré de la liste ; son dossier est conservé (${PROJECT_KEPT_REASON[erased.reason]}).`;
  }

  registry.register<CockpitWebMessage>("cockpit", async (message, ctx) => {
    const { reply } = ctx;
    if (message.type === "ready" || message.type === "refresh") return pushView(reply);
    // Accusé de rendu envoyé par la vue à chaque chargement : sans effet.
    if (message.type === "rendered") return;
    if (message.type === "cancelOperation") return void abort?.abort();
    if (message.type === "listImages") {
      // Liste fermée : celle du serveur, jamais une référence libre du navigateur.
      try {
        return reply({ type: "images", images: await listCockpitImages({ createDocker: docker }) });
      } catch (error) {
        return reply({
          type: "operation",
          busy: false,
          stage: "Échec de l'opération",
          error: shown(error),
        });
      }
    }
    if (message.type === "unsupported") {
      log("cockpit : action non prise en charge dans cette version, ignorée");
      return reply({
        type: "operation",
        busy: false,
        stage: "Action non disponible",
        error: "Cette action n'est pas encore disponible dans l'interface web.",
      });
    }
    if (busy)
      return reply({ type: "operation", busy: false, stage: "Une opération est déjà en cours." });
    switch (message.type) {
      case "createKali":
        return operation(
          reply,
          "Préparation de l’image Kali…",
          async (signal, report) => {
            const created = await createKaliBox({
              docker: kaliDocker(),
              boxesRoot,
              image: message.image,
              name: message.name,
              signal,
              report,
              ...(override.kali === undefined ? {} : { steps: override.kali }),
            });
            return `Boîte « ${created} » créée.`;
          },
          KALI_FAILURE,
        );
      case "createProject":
        return operation(reply, "Création du projet…", () => create(message.name), PROJECT_FAILURE);
      case "activateProject":
        return operation(
          reply,
          "Activation du projet…",
          () => activate(message.projectId),
          PROJECT_FAILURE,
        );
      case "deleteProject":
        return operation(
          reply,
          "Suppression du projet…",
          () => deleteProject(message.projectId),
          PROJECT_FAILURE,
        );
    }
    if (!("name" in message)) return;
    const { name } = message;
    switch (message.type) {
      case "copyExec": {
        // Commande construite ici d'après un nom listé ; le serveur ne l'exécute jamais.
        try {
          const row = await listed(name);
          reply({ type: "rw.copyText", text: `docker exec -it ${row.name} bash` });
        } catch (error) {
          reply({
            type: "operation",
            busy: false,
            stage: "Échec de l'opération",
            error: shown(error),
          });
        }
        return;
      }
      case "start":
        return operation(reply, "Démarrage de la boîte…", async () => {
          await docker().start((await listed(name)).name);
          return "Boîte démarrée.";
        });
      case "stop":
        return operation(reply, "Arrêt de la boîte…", async () => {
          await docker().stop((await listed(name)).name);
          return "Boîte arrêtée.";
        });
      case "remove":
        return operation(reply, "Destruction de la boîte…", () => destroy(name));
    }
  });
}
