import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renameWithRetry } from "../project.js";
import { CodedError } from "../reason.js";
import {
  AGENT_TASK_FILE_MAX_BYTES,
  AGENT_TASKS_MAX,
  type AgentTask,
  type AgentTaskError,
  type AgentTaskState,
  isAgentTaskId,
  parseTaskFile,
  taskDir,
  taskFilePath,
  taskRunsDir,
  tasksRoot,
} from "./model.js";

/** Nombre maximal d'entrées du dossier examinées (un dossier pollué ne bloque pas le balayage). */
const SCAN_ENTRIES_MAX = 5000;

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

/** Le chemin existe et est un vrai dossier (jamais un lien symbolique) ; absent : `false`. */
async function isRealDirectory(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    return info.isDirectory() && !info.isSymbolicLink();
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

/** Crée un dossier 0o700 sans jamais suivre de lien : un lien ou un non-dossier est refusé. */
async function ensureRealDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  if (!(await isRealDirectory(path))) throw new CodedError("agentTask.invalid", { field: "path" });
}

/** Crée `<données>/tasks` (0o700) ; refusé si c'est un lien symbolique. */
export async function ensureTasksRoot(dataDir: string): Promise<string> {
  const root = tasksRoot(dataDir);
  await ensureRealDirectory(root);
  return root;
}

/** Crée le dossier de la task et son dossier `runs/` (0o700) ; renvoie le dossier des journaux. */
export async function ensureTaskRunsDir(dataDir: string, id: string): Promise<string> {
  await ensureTasksRoot(dataDir);
  await ensureRealDirectory(taskDir(dataDir, id));
  const runs = taskRunsDir(dataDir, id);
  await ensureRealDirectory(runs);
  return runs;
}

/**
 * Écrit `task.json` de façon atomique : validation stricte du contenu sérialisé (jamais de fichier
 * invalide sur disque), temporaire créé en exclusif (0o600) dans le même dossier, puis renommage.
 */
export async function writeTaskFile(dataDir: string, task: AgentTask): Promise<void> {
  const content = `${JSON.stringify(task, null, 2)}\n`;
  parseTaskFile(content, task.id);
  const dir = taskDir(dataDir, task.id);
  await ensureTasksRoot(dataDir);
  await ensureRealDirectory(dir);
  const path = taskFilePath(dataDir, task.id);
  const temp = join(dir, `task.json.${process.pid}.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, content, { encoding: "utf8", mode: 0o600, flag: "wx" });
    await renameWithRetry(temp, path);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
  await chmod(path, 0o600).catch(() => undefined);
}

/**
 * Lit une task. Dossier ou fichier absent : `agentTask.notFound`. Lien symbolique, fichier non
 * régulier, trop gros ou invalide : `agentTask.invalid`. Le fichier n'est jamais lu sans `parseTaskFile`.
 */
export async function readTask(dataDir: string, id: string): Promise<AgentTask> {
  const dir = taskDir(dataDir, id);
  const path = taskFilePath(dataDir, id);
  let raw: string;
  try {
    if (!(await isRealDirectory(tasksRoot(dataDir))) || !(await isRealDirectory(dir)))
      throw new CodedError("agentTask.notFound", { id });
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink())
      throw new CodedError("agentTask.invalid", { field: "file" });
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      if (!(await handle.stat()).isFile())
        throw new CodedError("agentTask.invalid", { field: "file" });
      const buffer = Buffer.alloc(AGENT_TASK_FILE_MAX_BYTES + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      raw = buffer.toString("utf8", 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof CodedError) throw error;
    if (missing(error)) throw new CodedError("agentTask.notFound", { id });
    throw new CodedError("agentTask.invalid", { field: "file" });
  }
  return parseTaskFile(raw, id);
}

/**
 * Liste les tasks valides, de la plus ancienne à la plus récente. Les dossiers invalides (nom qui
 * n'est pas un identifiant, lien symbolique, `task.json` illisible ou non conforme) sont ignorés sans
 * planter. Plafond : `AGENT_TASKS_MAX` tasks.
 */
export async function listTasks(dataDir: string): Promise<AgentTask[]> {
  const root = tasksRoot(dataDir);
  let names: import("node:fs").Dirent[];
  try {
    if (!(await isRealDirectory(root))) return [];
    names = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const tasks: AgentTask[] = [];
  for (const entry of names.slice(0, SCAN_ENTRIES_MAX)) {
    if (tasks.length >= AGENT_TASKS_MAX) break;
    // `isDirectory()` est faux pour un lien symbolique : il est ignoré.
    if (!entry.isDirectory() || !isAgentTaskId(entry.name)) continue;
    try {
      tasks.push(await readTask(dataDir, entry.name));
    } catch {
      // Task invalide : ignorée.
    }
  }
  return tasks.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** Change l'état (relit puis réécrit atomiquement). `error` absent efface l'erreur précédente. */
export async function updateTaskState(
  dataDir: string,
  id: string,
  state: AgentTaskState,
  error?: AgentTaskError,
  now: Date = new Date(),
): Promise<AgentTask> {
  const { error: _previous, ...rest } = await readTask(dataDir, id);
  const next: AgentTask = {
    ...rest,
    state,
    updatedAt: now.toISOString(),
    ...(error !== undefined && { error }),
  };
  await writeTaskFile(dataDir, next);
  return next;
}

/**
 * Rattache la task à un projet créé pour elle : `projectId` posé, `newProject` retiré (ADR 0058).
 * Seulement à l'état `created` (avant le premier démarrage) ; relit puis réécrit atomiquement.
 */
export async function setTaskProject(
  dataDir: string,
  id: string,
  projectId: string,
  now: Date = new Date(),
): Promise<AgentTask> {
  const { newProject: _created, ...rest } = await readTask(dataDir, id);
  const next: AgentTask = { ...rest, projectId, updatedAt: now.toISOString() };
  await writeTaskFile(dataDir, next);
  return next;
}
