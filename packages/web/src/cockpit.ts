import {
  CodedError,
  createDockerClient,
  createRecorder,
  defaultConfigDir,
  type LabelPrefixContainer,
  resolveBinary,
} from "@redwidow/core";
import {
  type CockpitCapabilities,
  type CockpitViewPayload,
  loadCockpitView,
} from "@redwidow/vscode/logic/cockpit";
import { removeListedContainer } from "@redwidow/vscode/logic/container-remove";
import type { Host } from "@redwidow/vscode/logic/host";
import { type ExchangeKept, removeExchangeFolder } from "./boxes.js";
import type { CockpitDocker, ServerConfig } from "./config.js";
import type { ViewRegistry } from "./registry.js";
import type { CockpitWebMessage } from "./views.js";

/** Ce que le cockpit web sait faire : pas de terminal, copie de commande, pas de création Exegol. */
export const WEB_CAPABILITIES: CockpitCapabilities = {
  terminal: false,
  copyExec: true,
  createExegol: false,
};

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
function shown(error: unknown): string {
  if (error instanceof UserError) return error.message;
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
  log: (line: string) => void;
}): void {
  const { config, host, registry, boxesRoot, log } = options;
  const override = config.cockpit ?? {};
  const configDir = override.configDir ?? defaultConfigDir();
  const docker = (): CockpitDocker =>
    override.createDocker?.() ??
    createDockerClient({ recorder: createRecorder(), binary: "docker", timeoutMs: 15_000 });
  let busy = false;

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

  async function operation(
    reply: (message: unknown) => void,
    stage: string,
    work: () => Promise<string>,
  ): Promise<void> {
    busy = true;
    reply({ type: "operation", busy: true, stage });
    try {
      reply({ type: "operation", busy: false, stage: await work() });
    } catch (error) {
      log(`cockpit : échec de l'opération (${error instanceof Error ? error.name : "inconnue"})`);
      reply({ type: "operation", busy: false, stage: "Échec de l'opération", error: shown(error) });
    } finally {
      busy = false;
      await pushView(reply);
    }
  }

  registry.register<CockpitWebMessage>("cockpit", async (message, ctx) => {
    const { reply } = ctx;
    if (message.type === "ready" || message.type === "refresh") return pushView(reply);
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
