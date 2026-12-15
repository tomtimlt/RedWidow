import {
  createRecorder,
  type DockerImageProgress,
  ensureRedWidowKaliImage,
  prepareKaliContainer,
  pullDockerImage,
  REDWIDOW_KALI_IMAGE,
} from "@redwidow/core";
import { listCockpitImages } from "@redwidow/vscode/logic/cockpit";
import {
  createInReservedFolder,
  listFolderNames,
  planContainer,
} from "@redwidow/vscode/logic/container-root";
import type { CockpitDocker } from "./config.js";

/** Progression envoyée à la vue : même forme que les messages `operation` du cockpit. */
export type Report = (fields: { stage: string; message?: string; layers?: unknown[] }) => void;

/** Refus dont le texte est écrit par nous (affiché tel quel). */
export class KaliRefused extends Error {}

/** Étapes lentes remplaçables en test : image locale (téléchargement, construction) et vérification MCP. */
export interface KaliSteps {
  prepareImage?(image: string, signal: AbortSignal, report: Report): Promise<string>;
  prepareBox?(name: string, signal: AbortSignal, report: Report): Promise<void>;
}

/** Image préparée comme dans l'extension : image RedWidow construite, ou image proposée tirée au besoin. */
async function defaultPrepareImage(
  docker: CockpitDocker,
  image: string,
  signal: AbortSignal,
  report: Report,
): Promise<string> {
  const recorder = createRecorder();
  let last = 0;
  const unsubscribe = recorder.subscribe((event) => {
    if (event.kind === "process.output" && Date.now() - last > 250) {
      last = Date.now();
      report({ stage: "Préparation de l’image Kali…", message: event.line.slice(-512) });
    }
  });
  const options = {
    recorder,
    signal,
    onProgress: (p: DockerImageProgress) =>
      report({
        stage: p.stage === "build" ? "Installation des outils Kali…" : "Téléchargement de l’image…",
        message: p.status,
        layers: p.layers,
      }),
  };
  try {
    if (image === REDWIDOW_KALI_IMAGE) return await ensureRedWidowKaliImage(options);
    const local = await docker.images({ signal });
    if (!local.some((item) => `${item.repository}:${item.tag}` === image || item.id === image))
      await pullDockerImage(image, options);
    return image;
  } finally {
    unsubscribe();
    recorder.close();
  }
}

async function defaultPrepareBox(name: string, signal: AbortSignal, report: Report): Promise<void> {
  const recorder = createRecorder();
  try {
    await prepareKaliContainer(name, {
      recorder,
      signal,
      onStage: (stage) => report({ stage: `Serveur MCP Kali : ${stage}` }),
    });
  } finally {
    recorder.close();
  }
}

/**
 * Crée une boîte Kali (ADR 0056, lot 4). L'image doit figurer dans la liste fermée proposée par le
 * serveur. Le nom est celui demandé, sinon le plus petit `kali-N` libre (conteneurs et dossiers de
 * `boxesRoot`). Le dossier d'échange est réservé par le serveur sous `boxesRoot` (création exclusive,
 * 0o700) puis monté ; si la création échoue ou est annulée, il est supprimé seulement s'il est vide.
 * Renvoie le nom de la boîte.
 */
export async function createKaliBox(options: {
  docker: CockpitDocker;
  boxesRoot: string;
  image: string;
  name: string;
  signal: AbortSignal;
  report: Report;
  steps?: KaliSteps;
}): Promise<string> {
  const { docker, boxesRoot, image, signal, report } = options;
  const steps = options.steps ?? {};
  if (!(await listCockpitImages({ createDocker: () => docker })).includes(image))
    throw new KaliRefused("Cette image n'est pas dans la liste proposée.");
  report({ stage: "Préparation de l’image Kali…" });
  const plan = await planContainer(
    "kali",
    options.name === "" ? undefined : options.name,
    boxesRoot,
    {
      listContainerNames: async () => (await docker.listLabelPrefix({ signal })).map((r) => r.name),
      listRootFolders: listFolderNames,
    },
  );
  if ((await docker.listLabelPrefix({ signal })).some((r) => r.name === plan.name))
    throw new KaliRefused("Cette boîte existe déjà : utilisez Démarrer dans la liste.");
  const ready = await (steps.prepareImage
    ? steps.prepareImage(image, signal, report)
    : defaultPrepareImage(docker, image, signal, report));
  signal.throwIfAborted();
  report({ stage: "Création et démarrage du conteneur…", layers: [] });
  await createInReservedFolder(
    boxesRoot,
    plan.folder,
    (reserved) =>
      docker.createKaliContainer({ image: ready, name: plan.name, source: reserved, signal }),
    {
      containerExists: async () =>
        (await docker.listLabelPrefix()).some((r) => r.name === plan.name),
    },
  );
  signal.throwIfAborted();
  report({ stage: "Vérification du serveur MCP Kali…", layers: [] });
  await (steps.prepareBox ?? defaultPrepareBox)(plan.name, signal, report);
  return plan.name;
}
