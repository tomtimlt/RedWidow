import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";
import { MAX_CREATE_NAME } from "../project.js";
import { CodedError, REASON_CODES, type ReasonCode, type ReasonParams } from "../reason.js";

/**
 * Task d'agent (ADR 0058) : une session d'agent indépendante, décrite par `<données>/tasks/<id>/task.json`.
 * Ne pas confondre avec les commandes de fond `task_start` (`core/src/tasks`).
 */

export const AGENT_TASK_STATES = [
  "created",
  "running",
  "waiting",
  "done",
  "failed",
  "cancelled",
  "interrupted",
] as const;
export type AgentTaskState = (typeof AGENT_TASK_STATES)[number];

/** Erreur d'une task échouée : un motif codé, jamais un texte libre (aucun secret n'y transite). */
export interface AgentTaskError {
  code: ReasonCode;
  params?: ReasonParams;
}

export interface AgentTask {
  /** 16 caractères hexadécimaux, égal au nom du dossier. */
  id: string;
  title: string;
  /** Consigne de l'utilisateur : une donnée à exécuter dans le cadre de la politique, pas une exemption. */
  objective: string;
  target: string;
  /** Projet existant du serveur auquel la task est rattachée (absent tant que `newProject` est posé). */
  projectId?: string;
  /**
   * Nom d'un projet à créer avant le démarrage (task lancée par l'agent). Exclusif de `projectId`,
   * valable seulement à l'état `created` : le serveur crée le projet, renseigne `projectId` et le retire.
   */
  newProject?: string;
  state: AgentTaskState;
  createdAt: string;
  updatedAt: string;
  error?: AgentTaskError;
}

export const AGENT_TASK_TITLE_MAX = 120;
export const AGENT_TASK_OBJECTIVE_MAX = 8000;
export const AGENT_TASK_TARGET_MAX = 500;
/** Taille maximale de `task.json` lue (entrée non fiable) : 8000 caractères en UTF-8 tiennent largement. */
export const AGENT_TASK_FILE_MAX_BYTES = 128 * 1024;
/** Plafond de tasks listées. */
export const AGENT_TASKS_MAX = 1000;

const TASKS_DIR = "tasks";
const TASK_FILE = "task.json";
const RUNS_DIR = "runs";
const ID_RE = /^[0-9a-f]{16}$/;
const PROJECT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const FIELDS = new Set([
  "id",
  "title",
  "objective",
  "target",
  "projectId",
  "newProject",
  "state",
  "createdAt",
  "updatedAt",
  "error",
]);
const ERROR_PARAMS_MAX = 8;
const ERROR_PARAM_CHARS = 200;

export const isAgentTaskId = (value: unknown): value is string =>
  typeof value === "string" && ID_RE.test(value);

/** Nouvel identifiant : 8 octets aléatoires, 16 hexadécimaux. */
export const newAgentTaskId = (): string => randomBytes(8).toString("hex");

/** Racine des tasks : `<données>/tasks`. */
export const tasksRoot = (dataDir: string): string => join(resolve(dataDir), TASKS_DIR);

/** Dossier d'une task ; un identifiant mal formé est refusé avant toute composition de chemin. */
export function taskDir(dataDir: string, id: string): string {
  if (!isAgentTaskId(id)) throw new CodedError("agentTask.invalid", { field: "id" });
  return join(tasksRoot(dataDir), id);
}

export const taskFilePath = (dataDir: string, id: string): string =>
  join(taskDir(dataDir, id), TASK_FILE);

/** Dossier des journaux des runs de la task (`<task>/runs`). */
export const taskRunsDir = (dataDir: string, id: string): string =>
  join(taskDir(dataDir, id), RUNS_DIR);

const invalid = (field: string): CodedError => new CodedError("agentTask.invalid", { field });

// Titre et cible tiennent sur une ligne ; la consigne garde ses retours à la ligne et tabulations.
const SINGLE_LINE_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

function text(
  value: unknown,
  field: string,
  max: number,
  options: { multiline?: boolean; empty?: boolean } = {},
): string {
  if (typeof value !== "string") throw invalid(field);
  if (value.length > max || (!options.empty && value.trim() === "")) throw invalid(field);
  if (SINGLE_LINE_FORBIDDEN.test(options.multiline ? value.replace(/[\n\r\t]/g, "") : value))
    throw invalid(field);
  return value;
}

/** Date au format canonique de `Date#toISOString` (`2026-01-01T00:00:00.000Z`) : aller-retour exact. */
function isoDate(value: unknown, field: string): string {
  if (typeof value !== "string") throw invalid(field);
  const time = Date.parse(value);
  if (Number.isNaN(time) || new Date(time).toISOString() !== value) throw invalid(field);
  return value;
}

function parseError(value: unknown): AgentTaskError {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid("error");
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record))
    if (key !== "code" && key !== "params") throw invalid("error");
  const code = record.code;
  if (typeof code !== "string" || !(REASON_CODES as readonly string[]).includes(code))
    throw invalid("error.code");
  if (record.params === undefined) return { code: code as ReasonCode };
  const params = record.params;
  if (typeof params !== "object" || params === null || Array.isArray(params))
    throw invalid("error.params");
  const entries = Object.entries(params as Record<string, unknown>);
  if (entries.length > ERROR_PARAMS_MAX) throw invalid("error.params");
  const clean: ReasonParams = {};
  for (const [key, item] of entries) {
    if (key === "__proto__" || key.length > 40) throw invalid("error.params");
    if (typeof item === "number" && Number.isFinite(item)) clean[key] = item;
    else if (
      typeof item === "string" &&
      item.length <= ERROR_PARAM_CHARS &&
      !SINGLE_LINE_FORBIDDEN.test(item)
    )
      clean[key] = item;
    else throw invalid("error.params");
  }
  return { code: code as ReasonCode, params: clean };
}

/**
 * Validateur STRICT de `task.json` : le fichier peut être écrit par un moteur, c'est une entrée non
 * fiable. L'identifiant doit être celui du dossier (`dirName`), les longueurs bornées, l'état connu,
 * les dates canoniques, et aucun champ en trop n'est toléré. Lève `agentTask.invalid` (champ en cause).
 */
export function parseTaskFile(raw: string, dirName: string): AgentTask {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > AGENT_TASK_FILE_MAX_BYTES)
    throw invalid("file");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw invalid("json");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw invalid("object");
  const record = data as Record<string, unknown>;
  for (const key of Object.keys(record)) if (!FIELDS.has(key)) throw invalid(key);
  const id = record.id;
  if (!isAgentTaskId(id) || id !== dirName) throw invalid("id");
  const state = record.state;
  if (typeof state !== "string" || !(AGENT_TASK_STATES as readonly string[]).includes(state))
    throw invalid("state");
  // Un seul des deux : un projet existant, ou un projet à créer (seulement avant le premier démarrage).
  const hasId = record.projectId !== undefined;
  const hasNew = record.newProject !== undefined;
  if (hasId === hasNew) throw invalid(hasId ? "newProject" : "projectId");
  if (hasId && (typeof record.projectId !== "string" || !PROJECT_ID_RE.test(record.projectId)))
    throw invalid("projectId");
  if (hasNew && state !== "created") throw invalid("newProject");
  return {
    id,
    title: text(record.title, "title", AGENT_TASK_TITLE_MAX),
    objective: text(record.objective, "objective", AGENT_TASK_OBJECTIVE_MAX, { multiline: true }),
    target: text(record.target, "target", AGENT_TASK_TARGET_MAX, { empty: true }),
    ...(hasId && { projectId: record.projectId as string }),
    ...(hasNew && { newProject: text(record.newProject, "newProject", MAX_CREATE_NAME) }),
    state: state as AgentTaskState,
    createdAt: isoDate(record.createdAt, "createdAt"),
    updatedAt: isoDate(record.updatedAt, "updatedAt"),
    ...(record.error !== undefined && { error: parseError(record.error) }),
  };
}
