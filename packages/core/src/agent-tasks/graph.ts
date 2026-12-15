import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { join, resolve } from "node:path";
import { CodedError } from "../reason.js";

/**
 * Graphe d'exploration d'une task (ADR 0058, décision 4) : `<task>/graph.jsonl`, en AJOUT SEULEMENT.
 * Une ligne = un nœud, ou une mise à jour de statut `{ update, status }`. L'agent l'alimente par des
 * outils : tout ce qui vient de lui est une entrée non fiable, validée avant d'atteindre le disque
 * (identifiants par motif, longueurs bornées, parents existants). Le fichier est borné (2000 nœuds,
 * 4 Mio) ; la lecture est tolérante (une ligne invalide est ignorée).
 */

export const EXPLORATION_NODE_TYPES = ["objective", "hypothesis", "fact", "finding"] as const;
export type ExplorationNodeType = (typeof EXPLORATION_NODE_TYPES)[number];

export const HYPOTHESIS_STATUSES = ["open", "confirmed", "refuted"] as const;
/** Aligné sur `FINDING_STATES` (`core/src/exegol/findings.ts`). */
export const FINDING_STATUSES = ["confirmed", "hypothesis", "failed"] as const;
export type ExplorationStatus =
  | (typeof HYPOTHESIS_STATUSES)[number]
  | (typeof FINDING_STATUSES)[number];

export interface ExplorationNode {
  /** `n<seq>`. */
  id: string;
  seq: number;
  type: ExplorationNodeType;
  title: string;
  content: string;
  parents: string[];
  evidence: string[];
  status?: ExplorationStatus;
  createdAt: string;
}

/** Ce que l'appelant fournit : l'identifiant, `seq` et la date sont attribués par le magasin. */
export interface ExplorationNodeInput {
  type: ExplorationNodeType;
  title: string;
  content: string;
  parents: readonly string[];
  evidence?: readonly string[] | undefined;
  status?: string | undefined;
}

export interface ExplorationGraph {
  nodes: ExplorationNode[];
  /** Le fichier ou le nombre de nœuds dépasse les plafonds : la lecture est partielle. */
  truncated: boolean;
}

export const GRAPH_TITLE_MAX = 200;
export const GRAPH_CONTENT_MAX = 4000;
export const GRAPH_PARENTS_MAX = 8;
export const GRAPH_EVIDENCE_MAX = 10;
export const GRAPH_EVIDENCE_CHARS = 200;
export const GRAPH_NODES_MAX = 2000;
export const GRAPH_FILE_MAX_BYTES = 4 * 1024 * 1024;
export const GRAPH_FILE = "graph.jsonl";

const NODE_ID_RE = /^n[1-9][0-9]{0,5}$/;
/** Une ligne nœud ne dépasse jamais ceci (titre, contenu, parents et preuves au maximum, JSON échappé). */
const LINE_MAX_BYTES = 64 * 1024;

export const isGraphNodeId = (value: unknown): value is string =>
  typeof value === "string" && NODE_ID_RE.test(value);

const invalid = (field: string): CodedError => new CodedError("task.graphInvalid", { field });

const LINE_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

function text(value: unknown, field: string, max: number, multiline = false): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > max) throw invalid(field);
  if (LINE_FORBIDDEN.test(multiline ? value.replace(/[\n\r\t]/g, "") : value)) throw invalid(field);
  return value;
}

/** Statuts admis pour un type ; `[]` : le type n'a pas de statut. */
export function statusesOf(type: ExplorationNodeType): readonly string[] {
  if (type === "hypothesis") return HYPOTHESIS_STATUSES;
  if (type === "finding") return FINDING_STATUSES;
  return [];
}

const defaultStatus = (type: ExplorationNodeType): ExplorationStatus | undefined =>
  type === "hypothesis" ? "open" : type === "finding" ? "hypothesis" : undefined;

function checkStatus(type: ExplorationNodeType, status: unknown): ExplorationStatus | undefined {
  if (status === undefined) return defaultStatus(type);
  if (typeof status !== "string" || !statusesOf(type).includes(status))
    throw new CodedError("task.graphStatus", { type, status: String(status).slice(0, 40) });
  return status as ExplorationStatus;
}

// ---- lecture ----------------------------------------------------------------------------------

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

function stringList(value: unknown, max: number, chars: number): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item === "" || item.length > chars) return null;
    if (LINE_FORBIDDEN.test(item)) return null;
    out.push(item);
  }
  return out;
}

/** Nœud d'une ligne relue ; `null` si la ligne n'est pas un nœud valide cohérent avec ce qui précède. */
function parseNode(
  data: Record<string, unknown>,
  byId: Map<string, ExplorationNode>,
  last: number,
) {
  const { id, seq, type } = data;
  if (!isGraphNodeId(id) || typeof seq !== "number" || !Number.isInteger(seq)) return null;
  if (id !== `n${seq}` || seq <= last || byId.has(id)) return null;
  if (typeof type !== "string" || !(EXPLORATION_NODE_TYPES as readonly string[]).includes(type))
    return null;
  const nodeType = type as ExplorationNodeType;
  const parents = stringList(data.parents, GRAPH_PARENTS_MAX, 8);
  const evidence = stringList(data.evidence, GRAPH_EVIDENCE_MAX, GRAPH_EVIDENCE_CHARS);
  if (parents === null || evidence === null) return null;
  if (!parents.every((parent) => byId.has(parent)) || new Set(parents).size !== parents.length)
    return null;
  if (nodeType === "objective" ? parents.length !== 0 || byId.size !== 0 : parents.length === 0)
    return null;
  try {
    const status = checkStatus(nodeType, data.status);
    const createdAt = data.createdAt;
    if (typeof createdAt !== "string" || createdAt.length > 40) return null;
    return {
      id,
      seq,
      type: nodeType,
      title: text(data.title, "title", GRAPH_TITLE_MAX),
      content: text(data.content, "content", GRAPH_CONTENT_MAX, true),
      parents,
      evidence,
      ...(status !== undefined && { status }),
      createdAt,
    } satisfies ExplorationNode;
  } catch {
    return null;
  }
}

/** Lit le fichier (jamais via un lien symbolique), borné à `GRAPH_FILE_MAX_BYTES + 1` octets. */
async function readRaw(file: string): Promise<{ raw: string; size: number } | null> {
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  } catch (error) {
    if (missing(error)) return null;
    // Lien symbolique (ELOOP) ou autre refus : graphe illisible, traité comme vide.
    return null;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) return null;
    const buffer = Buffer.alloc(Math.min(info.size, GRAPH_FILE_MAX_BYTES + 1));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return { raw: buffer.toString("utf8", 0, bytesRead), size: info.size };
  } finally {
    await handle.close();
  }
}

/** Reconstruit les nœuds d'un texte JSONL : lignes invalides ignorées, plafonds appliqués. */
function parseGraph(raw: string, size: number): ExplorationGraph {
  const nodes = new Map<string, ExplorationNode>();
  let last = 0;
  let truncated = size > GRAPH_FILE_MAX_BYTES;
  const lines = raw.split("\n");
  // Un fichier coupé au plafond finit par une ligne incomplète : elle est ignorée.
  if (truncated) lines.pop();
  for (const line of lines) {
    if (line === "" || line.length > LINE_MAX_BYTES) continue;
    let data: unknown;
    try {
      data = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof data !== "object" || data === null || Array.isArray(data)) continue;
    const record = data as Record<string, unknown>;
    if ("update" in record) {
      const target = typeof record.update === "string" ? nodes.get(record.update) : undefined;
      if (target === undefined || typeof record.status !== "string") continue;
      try {
        const status = checkStatus(target.type, record.status);
        if (status !== undefined) target.status = status;
      } catch {
        // Statut invalide pour ce type : ligne ignorée.
      }
      continue;
    }
    if (nodes.size >= GRAPH_NODES_MAX) {
      truncated = true;
      break;
    }
    const node = parseNode(record, nodes, last);
    if (node === null) continue;
    nodes.set(node.id, node);
    last = node.seq;
  }
  return { nodes: [...nodes.values()], truncated };
}

/**
 * Lit le graphe de la task. Tolérant : fichier absent, lien symbolique ou non régulier = graphe vide ;
 * une ligne invalide est ignorée ; au plus `GRAPH_NODES_MAX` nœuds et `GRAPH_FILE_MAX_BYTES` octets
 * (`truncated` le signale).
 */
export async function readGraph(taskDir: string): Promise<ExplorationGraph> {
  const file = join(taskDir, GRAPH_FILE);
  try {
    if (!(await lstat(file)).isFile()) return { nodes: [], truncated: false };
  } catch {
    return { nodes: [], truncated: false };
  }
  const read = await readRaw(file);
  return read === null ? { nodes: [], truncated: false } : parseGraph(read.raw, read.size);
}

// ---- écriture ---------------------------------------------------------------------------------

// Un seul écrivain à la fois par fichier dans le processus (l'identifiant `seq` se déduit du fichier).
const chains = new Map<string, Promise<unknown>>();

function serialize<T>(key: string, job: () => Promise<T>): Promise<T> {
  const previous = chains.get(key) ?? Promise.resolve();
  const next = previous.then(job, job);
  const tail = next.catch(() => undefined);
  chains.set(key, tail);
  void tail.then(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return next;
}

/** Dossier de la task : vrai dossier (jamais un lien), créé en 0o700 s'il manque. */
async function ensureDirectory(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink()) throw invalid("path");
}

/** Ajoute une ligne : refuse un lien ou un fichier non régulier, et tout dépassement de taille. */
async function appendLine(taskDir: string, line: string): Promise<void> {
  await ensureDirectory(taskDir);
  const file = join(taskDir, GRAPH_FILE);
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(
      file,
      constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
  } catch {
    throw invalid("path");
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw invalid("path");
    const bytes = Buffer.byteLength(line, "utf8");
    if (info.size + bytes > GRAPH_FILE_MAX_BYTES)
      throw new CodedError("task.graphFull", { max: GRAPH_FILE_MAX_BYTES });
    await handle.chmod(0o600).catch(() => undefined);
    await handle.write(line, null, "utf8");
  } finally {
    await handle.close();
  }
}

function checkNodeInput(
  input: ExplorationNodeInput,
  existing: readonly ExplorationNode[],
): ExplorationNode {
  const { type } = input;
  if (!(EXPLORATION_NODE_TYPES as readonly string[]).includes(type)) throw invalid("type");
  const title = text(input.title, "title", GRAPH_TITLE_MAX);
  const content = text(input.content, "content", GRAPH_CONTENT_MAX, true);
  if (!Array.isArray(input.parents) || input.parents.length > GRAPH_PARENTS_MAX)
    throw invalid("parents");
  if (type === "objective" && (existing.length > 0 || input.parents.length > 0))
    throw new CodedError("task.graphObjective");
  const parents: string[] = [];
  for (const parent of input.parents) {
    if (!isGraphNodeId(parent)) throw invalid("parents");
    if (!existing.some((node) => node.id === parent))
      throw new CodedError("task.graphParentUnknown", { id: parent });
    if (!parents.includes(parent)) parents.push(parent);
  }
  const evidence = input.evidence ?? [];
  if (!Array.isArray(evidence) || evidence.length > GRAPH_EVIDENCE_MAX) throw invalid("evidence");
  for (const item of evidence)
    if (
      typeof item !== "string" ||
      item === "" ||
      item.length > GRAPH_EVIDENCE_CHARS ||
      LINE_FORBIDDEN.test(item)
    )
      throw invalid("evidence");
  if (type === "objective") {
    if (existing.length > 0 || parents.length > 0) throw new CodedError("task.graphObjective");
  } else if (parents.length === 0) throw invalid("parents");
  const status = checkStatus(type, input.status);
  const seq = (existing[existing.length - 1]?.seq ?? 0) + 1;
  return {
    id: `n${seq}`,
    seq,
    type,
    title,
    content,
    parents,
    evidence: [...evidence],
    ...(status !== undefined && { status }),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Ajoute un nœud (validé) et le renvoie avec son `id`/`seq` attribués par le magasin. Les parents
 * doivent exister ; un nœud non `objective` a au moins un parent ; l'`objective` est unique et premier.
 * Écritures sérialisées dans le processus ; refusé au-delà de 2000 nœuds ou 4 Mio (`task.graphFull`).
 */
export function appendNode(taskDir: string, input: ExplorationNodeInput): Promise<ExplorationNode> {
  return serialize(resolve(taskDir), async () => {
    const { nodes } = await readGraph(taskDir);
    if (nodes.length >= GRAPH_NODES_MAX)
      throw new CodedError("task.graphFull", { max: GRAPH_NODES_MAX });
    const node = checkNodeInput(input, nodes);
    const line = `${JSON.stringify(node)}\n`;
    if (Buffer.byteLength(line, "utf8") > LINE_MAX_BYTES) throw invalid("content");
    await appendLine(taskDir, line);
    return node;
  });
}

/** Change le statut d'un nœud (hypothèse ou finding) : une ligne `{ update, status }` est ajoutée. */
export function updateStatus(
  taskDir: string,
  id: string,
  status: string,
): Promise<ExplorationNode> {
  return serialize(resolve(taskDir), async () => {
    if (!isGraphNodeId(id)) throw invalid("node_id");
    if (typeof status !== "string") throw invalid("status");
    const { nodes } = await readGraph(taskDir);
    const node = nodes.find((candidate) => candidate.id === id);
    if (node === undefined) throw new CodedError("task.graphParentUnknown", { id });
    if (!statusesOf(node.type).includes(status))
      throw new CodedError("task.graphStatus", { type: node.type, status: status.slice(0, 40) });
    const line = `${JSON.stringify({ update: id, status, at: new Date().toISOString() })}\n`;
    await appendLine(taskDir, line);
    return { ...node, status: status as ExplorationStatus };
  });
}
