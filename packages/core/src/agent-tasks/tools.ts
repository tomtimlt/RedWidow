import { lstat } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { z } from "zod";
import type { DockerToolSpec } from "../docker/tool-specs.js";
import { MAX_CREATE_NAME, readProjects } from "../project.js";
import { CodedError } from "../reason.js";
import type { Recorder } from "../recorder.js";
import { createRedactor, secretsFromEnv } from "../redact.js";
import {
  appendNode,
  EXPLORATION_NODE_TYPES,
  GRAPH_CONTENT_MAX,
  GRAPH_EVIDENCE_CHARS,
  GRAPH_EVIDENCE_MAX,
  GRAPH_PARENTS_MAX,
  GRAPH_TITLE_MAX,
  updateStatus,
} from "./graph.js";
import {
  AGENT_TASK_OBJECTIVE_MAX,
  AGENT_TASK_TARGET_MAX,
  AGENT_TASK_TITLE_MAX,
  type AgentTask,
  isAgentTaskId,
  newAgentTaskId,
  tasksRoot,
} from "./model.js";
import { readTask, writeTaskFile } from "./store.js";

export * from "./tool-names.js";

/**
 * Outils d'agent des tasks (ADR 0058, décisions 4 et 5). Deux contextes exclusifs :
 * - moteur du CHAT PRINCIPAL : `create` seulement (jamais de cascade) ;
 * - moteur d'une TASK : `graph_add` et `graph_update` seulement, bornés au dossier de SA task.
 * Le contexte se déduit du `journalDir` de la session (voir `resolveTaskToolContext`).
 */
export type TaskToolContext =
  | {
      kind: "chat";
      /** Dossier de données du serveur : les tasks vivent dans `<dataDir>/tasks`. */
      dataDir: string;
      configDir: string;
      /** Projet courant du moteur (celui que `selectProject` a retrouvé), ou `null` en chat libre. */
      currentProject: () => string | null;
    }
  | { kind: "task"; taskId: string; taskDir: string };

export const TASK_CHAT_SERVER_INSTRUCTIONS =
  "Tu peux lancer une task autonome avec create : une session d'agent indépendante qui poursuit un objectif " +
  "dans un projet. Chaque lancement est demandé à l'utilisateur. Donne un titre court, un objectif complet, " +
  "la cible, et un projet existant (id) ou nouveau (new) ; sans projet, le projet courant est utilisé. " +
  "Tu reçois l'identifiant et le lien de la task ; tu ne la pilotes pas ensuite.";

export const TASK_RUN_SERVER_INSTRUCTIONS =
  "Tu consignes ton raisonnement dans le graphe d'exploration de ta task. graph_add ajoute une hypothèse, " +
  "un fait (avec ses preuves : identifiants d'événements ou d'appels d'outil) ou un finding, relié à son parent " +
  "(l'objectif est le nœud n1). graph_update change le statut d'une hypothèse (open, confirmed, refuted) " +
  "ou d'un finding (confirmed, hypothesis, failed). N'y mets jamais de secret.";

const invalidInput = (error: z.ZodError): CodedError => {
  const issue = error.issues[0];
  const field = issue?.path.length ? issue.path.join(".") : "entrée";
  return new CodedError("finding.invalidInput", { field });
};

const redact = createRedactor({ values: secretsFromEnv(process.env) });

// ---- détection du contexte --------------------------------------------------------------------

async function isRealDirectory(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    return info.isDirectory() && !info.isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Déduit le contexte des outils du `journalDir` de la session, sans nouveau message de protocole :
 * - `<données>/tasks/<id>/runs` avec un `task.json` valide (id = nom du dossier) : moteur de TASK ;
 * - `<données>/runs` dont le frère `<données>/tasks` existe (créé par le serveur web) : CHAT web.
 * Tout autre cas (extension VS Code, CLI, task invalide) : `null`, aucun outil `task` n'est offert.
 */
export async function resolveTaskToolContext(
  journalDir: string | undefined,
  options: { configDir: string; currentProject: () => string | null },
): Promise<TaskToolContext | null> {
  if (journalDir === undefined || journalDir === "") return null;
  const runs = resolve(journalDir);
  if (basename(runs) !== "runs") return null;
  const parent = dirname(runs);
  if (basename(dirname(parent)) === "tasks") {
    const id = basename(parent);
    if (!isAgentTaskId(id)) return null;
    const dataDir = dirname(dirname(parent));
    try {
      await readTask(dataDir, id);
    } catch {
      return null;
    }
    return { kind: "task", taskId: id, taskDir: parent };
  }
  if (!(await isRealDirectory(tasksRoot(parent)))) return null;
  return { kind: "chat", dataDir: parent, ...options };
}

// ---- create (chat) ----------------------------------------------------------------------------

const PROJECT_INPUT = z
  .object({
    id: z.string().min(1).max(64).optional().describe("Identifiant d'un projet existant"),
    new: z
      .string()
      .min(1)
      .max(MAX_CREATE_NAME)
      .optional()
      .describe("Nom d'un projet à créer pour cette task"),
  })
  .strict();

const CREATE_INPUT = {
  title: z.string().min(1).max(AGENT_TASK_TITLE_MAX).describe("Titre court de la task"),
  objective: z
    .string()
    .min(1)
    .max(AGENT_TASK_OBJECTIVE_MAX)
    .describe("Objectif complet, que l'agent de la task exécutera seul"),
  target: z.string().max(AGENT_TASK_TARGET_MAX).describe("Cible (hôte, URL, périmètre)"),
  project: PROJECT_INPUT.optional().describe(
    "{ id } projet existant, ou { new } nom d'un projet à créer ; omis : projet courant",
  ),
};

/** Projet de la task : `projectId` d'un projet existant, ou `newProject` à créer par le serveur. */
async function chooseProject(
  context: Extract<TaskToolContext, { kind: "chat" }>,
  project: z.infer<typeof PROJECT_INPUT> | undefined,
  title: string,
): Promise<{ projectId: string } | { newProject: string }> {
  if (project?.id !== undefined && project.new !== undefined)
    throw new CodedError("task.projectUnknown");
  if (project?.new !== undefined) return { newProject: project.new };
  const wanted = project?.id ?? context.currentProject();
  if (wanted === null) {
    // Chat libre sans projet : un projet nommé d'après le titre.
    const name = title
      .replace(/[\p{Cc}\p{Cf}]/gu, " ")
      .trim()
      .slice(0, MAX_CREATE_NAME)
      .trim();
    if (name === "") throw new CodedError("task.projectUnknown");
    return { newProject: name };
  }
  let file: Awaited<ReturnType<typeof readProjects>>;
  try {
    file = await readProjects(context.configDir);
  } catch {
    throw new CodedError("task.projectUnknown");
  }
  if (file?.projects.find((p) => p.id === wanted) === undefined)
    throw new CodedError("task.projectUnknown");
  return { projectId: wanted };
}

function createSpec(context: Extract<TaskToolContext, { kind: "chat" }>): DockerToolSpec {
  const schema = z.object(CREATE_INPUT);
  return {
    name: "create",
    description:
      "Lance une task autonome (session d'agent indépendante) pour un objectif, dans un projet. " +
      "Toujours demandé à l'utilisateur. Renvoie task_id, title et link (#tasks/<id>). " +
      "Une task ne peut pas en lancer une autre.",
    input: CREATE_INPUT,
    async run(args) {
      const parsed = schema.safeParse(args);
      if (!parsed.success) throw invalidInput(parsed.error);
      const input = redact(parsed.data);
      const project = await chooseProject(context, input.project, input.title);
      const now = new Date().toISOString();
      const id = newAgentTaskId();
      const task: AgentTask = {
        id,
        title: input.title,
        objective: input.objective,
        target: input.target,
        ...project,
        state: "created",
        createdAt: now,
        updatedAt: now,
      };
      // Validation stricte et écriture atomique : le serveur relira ce fichier comme une entrée non fiable.
      await writeTaskFile(context.dataDir, task);
      return JSON.stringify({ task_id: id, title: input.title, link: `#tasks/${id}` });
    },
  };
}

// ---- graph_add / graph_update (task) ----------------------------------------------------------

const GRAPH_ADD_INPUT = {
  type: z.enum(["hypothesis", "fact", "finding"]).describe("Type du nœud"),
  title: z.string().min(1).max(GRAPH_TITLE_MAX).describe("Titre court"),
  content: z
    .string()
    .min(1)
    .max(GRAPH_CONTENT_MAX)
    .describe("Détail du raisonnement ou du résultat"),
  parents: z
    .array(z.string().max(8))
    .min(1)
    .max(GRAPH_PARENTS_MAX)
    .describe("Identifiants des nœuds dont celui-ci découle (n1 : l'objectif)"),
  evidence: z
    .array(z.string().max(GRAPH_EVIDENCE_CHARS))
    .max(GRAPH_EVIDENCE_MAX)
    .optional()
    .describe("Preuves : identifiants d'événements ou d'appels d'outil"),
  status: z
    .string()
    .max(20)
    .optional()
    .describe("hypothèse : open|confirmed|refuted ; finding : confirmed|hypothesis|failed"),
};

const GRAPH_UPDATE_INPUT = {
  node_id: z.string().max(8).describe("Identifiant du nœud (n<numéro>)"),
  status: z.string().max(20).describe("Nouveau statut (selon le type du nœud)"),
};

function graphSpecs(
  context: Extract<TaskToolContext, { kind: "task" }>,
  recorder: Recorder | undefined,
): DockerToolSpec[] {
  const addSchema = z.object(GRAPH_ADD_INPUT);
  const updateSchema = z.object(GRAPH_UPDATE_INPUT);
  return [
    {
      name: "graph_add",
      description:
        "Ajoute un nœud (hypothesis, fact ou finding) au graphe d'exploration de ta task, relié à ses parents. " +
        "Renvoie node_id. Borné : 2000 nœuds.",
      input: GRAPH_ADD_INPUT,
      async run(args, ctx) {
        const parsed = addSchema.safeParse(args);
        if (!parsed.success) throw invalidInput(parsed.error);
        // Les secrets sont masqués avant tout disque, comme le recorder le fait pour les événements.
        const input = redact(parsed.data);
        const node = await appendNode(context.taskDir, input);
        recorder?.emit(
          {
            kind: "exploration.node",
            nodeId: node.id,
            nodeType: node.type,
            title: node.title,
            content: node.content,
            parents: node.parents,
            evidence: node.evidence,
            ...(node.status !== undefined && { status: node.status }),
          },
          ctx.parentId,
        );
        return JSON.stringify({ node_id: node.id });
      },
    },
    {
      name: "graph_update",
      description:
        "Change le statut d'une hypothèse (open, confirmed, refuted) ou d'un finding (confirmed, hypothesis, failed) de ton graphe.",
      input: GRAPH_UPDATE_INPUT,
      async run(args, ctx) {
        const parsed = updateSchema.safeParse(args);
        if (!parsed.success) throw invalidInput(parsed.error);
        const node = await updateStatus(context.taskDir, parsed.data.node_id, parsed.data.status);
        recorder?.emit(
          { kind: "exploration.status", nodeId: node.id, status: parsed.data.status },
          ctx.parentId,
        );
        return JSON.stringify({ node_id: node.id, status: parsed.data.status });
      },
    },
  ];
}

/** Définitions neutres des outils offerts à ce contexte (voir le commentaire de `TaskToolContext`). */
export function agentTaskToolSpecs(
  context: TaskToolContext,
  recorder?: Recorder,
): DockerToolSpec[] {
  return context.kind === "chat" ? [createSpec(context)] : graphSpecs(context, recorder);
}

/** Instructions du serveur `task` selon le contexte. */
export const taskServerInstructions = (context: TaskToolContext): string =>
  context.kind === "chat" ? TASK_CHAT_SERVER_INSTRUCTIONS : TASK_RUN_SERVER_INSTRUCTIONS;
