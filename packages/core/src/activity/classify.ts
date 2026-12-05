import { extractPaths } from "../approval/paths.js";
import { parseShell, programName } from "../approval/shell.js";
import { HTTP_REQUEST_TOOL, programTargets } from "../program/scope.js";

/** Ce que fait un appel d'outil, en une catégorie grossière. */
export type ActivityVerb = "read" | "search" | "write" | "execute" | "fetch" | "delegate" | "other";

/** Nature de la cible visée par l'action. */
export type ActivityTargetKind = "file" | "command" | "host" | "query" | "agent" | "tool";

export interface ActivityTarget {
  kind: ActivityTargetKind;
  value: string;
}

export interface ToolAction {
  verb: ActivityVerb;
  target: ActivityTarget;
  /** Précision de l'action (ex. `PUT /api/x`), plafonnée ; `null` si la cible suffit. */
  detail: string | null;
  /** Hôtes supplémentaires visés par le même appel (ADR 0055), plafonnés à `ACTIVITY_MORE_MAX`. */
  more?: ActivityTarget[];
}

/** Nombre maximal d'hôtes supplémentaires portés par une action. */
export const ACTIVITY_MORE_MAX = 5;

/** Longueur maximale d'une valeur de cible. */
export const ACTIVITY_VALUE_MAX = 120;

type Family = "read" | "search-file" | "write" | "shell" | "web-fetch" | "web-search" | "delegate";

/** Noms Claude et OpenCode (comparés en minuscules) → famille. */
const FAMILIES: Record<string, Family> = {
  read: "read",
  notebookread: "read",
  glob: "search-file",
  list: "search-file",
  grep: "search-file",
  write: "write",
  edit: "write",
  multiedit: "write",
  notebookedit: "write",
  bash: "shell",
  powershell: "shell",
  webfetch: "web-fetch",
  websearch: "web-search",
  task: "delegate",
  agent: "delegate",
};

/** Nom canonique attendu par `extractPaths` (clés de `PATH_FIELDS`). */
const CANONICAL: Record<string, string> = {
  read: "Read",
  glob: "Glob",
  list: "Glob",
  grep: "Grep",
  write: "Write",
  edit: "Edit",
  multiedit: "MultiEdit",
  notebookedit: "NotebookEdit",
};

const FALLBACK_PATH_FIELDS = ["file_path", "filePath", "notebook_path", "path"];
const FETCH_PROGRAMS = new Set(["curl", "wget", "http", "https", "httpie"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

/** Chaîne non vide plafonnée, sinon le repli. */
function cap(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  const out = (text === "" ? fallback.trim() : text).slice(0, ACTIVITY_VALUE_MAX);
  return out === "" ? "?" : out;
}

/** Détail plafonné, `null` si vide ou absent. */
function capDetail(value: string | undefined): string | null {
  const out = (value ?? "").trim().slice(0, ACTIVITY_VALUE_MAX);
  return out === "" ? null : out;
}

function str(input: Record<string, unknown>, key: string): string | undefined {
  const v = input[key];
  return typeof v === "string" && v.trim() !== "" ? v : undefined;
}

function parseHttpUrl(url: string | undefined): URL | null {
  if (url === undefined) return null;
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "" ? u : null;
  } catch {
    return null;
  }
}

function hostOf(url: string | undefined): string | null {
  return parseHttpUrl(url)?.host ?? null;
}

const HTTP_METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/i;

/** Méthode HTTP déduite des arguments d'un client (curl, wget, httpie). */
function fetchMethod(program: string, args: readonly string[]): string {
  const wget = program === "wget";
  let hasBody = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (wget) {
      if (arg === "--method") return (args[i + 1] ?? "GET").toUpperCase();
      if (arg.startsWith("--method=")) return arg.slice(9).toUpperCase() || "GET";
      if (/^--post-(data|file)(=|$)/.test(arg)) hasBody = true;
      continue;
    }
    if (arg === "-X" || arg === "--request") return (args[i + 1] ?? "GET").toUpperCase();
    if (arg.startsWith("--request=")) return arg.slice(10).toUpperCase() || "GET";
    if (/^-X[^-]/.test(arg)) return arg.slice(2).toUpperCase();
    if (/^(--data[\w-]*|--form[\w-]*|--json)(=|$)/.test(arg) || /^-[dF]/.test(arg)) hasBody = true;
    // httpie : méthode positionnelle avant l'URL.
    if (program !== "curl" && HTTP_METHOD.test(arg)) return arg.toUpperCase();
  }
  return hasBody ? "POST" : "GET";
}

/** Cherche un client HTTP avec URL http(s) valide dans un segment (affectations de tête ignorées). */
function fetchOfSegment(words: readonly string[]): { host: string; detail: string | null } | null {
  const start = words.findIndex((w) => !ASSIGNMENT.test(w));
  if (start < 0) return null;
  const segment = words.slice(start);
  const program = programName(segment[0]);
  if (!FETCH_PROGRAMS.has(program)) return null;
  const args = segment.slice(1);
  for (const arg of args) {
    if (!/^https?:\/\//i.test(arg)) continue;
    const url = parseHttpUrl(arg);
    if (url === null) continue;
    const path = `${url.pathname}${url.search}`;
    return {
      host: url.host,
      detail: capDetail(`${fetchMethod(program, args)} ${path === "" ? "/" : path}`),
    };
  }
  return null;
}

function filePath(
  name: string,
  input: Record<string, unknown>,
  platform: NodeJS.Platform,
): string | undefined {
  const canonical = CANONICAL[name];
  if (canonical !== undefined) {
    const found = extractPaths(canonical, input, platform === "win32" ? "win32" : "posix")[0];
    if (found !== undefined) return found;
  }
  for (const field of FALLBACK_PATH_FIELDS) {
    const v = str(input, field);
    if (v !== undefined) return v;
  }
  return undefined;
}

function classifyShell(tool: string, input: Record<string, unknown>): ToolAction {
  const command = str(input, "command");
  const parsed = command === undefined ? null : parseShell(command);
  if (parsed?.ok) {
    for (const words of parsed.value.segments) {
      const found = fetchOfSegment(words);
      if (found !== null) {
        return {
          verb: "fetch",
          target: { kind: "host", value: cap(found.host, tool) },
          detail: found.detail,
        };
      }
    }
  }
  const words = parsed?.ok ? (parsed.value.segments[0] ?? []) : [];
  const start = words.findIndex((w) => !ASSIGNMENT.test(w));
  const segment = start < 0 ? [] : words.slice(start);
  const program = programName(segment[0]);
  const shown = program === "" ? "" : [program, ...segment.slice(1)].join(" ");
  return {
    verb: "execute",
    target: { kind: "command", value: cap(shown, command ?? tool) },
    detail: null,
  };
}

/** Outils MCP dont l'appel est une requête HTTP (verbe `fetch`). */
const MCP_FETCH_TOOLS = new Set(["mcp__web__read_url", HTTP_REQUEST_TOOL]);

/** Retire les identifiants d'URL (`://user:pass@`) d'un texte affiché. */
const stripUrlCredentials = (text: string): string => text.replace(/:\/\/[^/\s@]*@/g, "://");

/**
 * Outil MCP dont les arguments portent un hôte (Kali, Exegol, web) : cible `host`, détail = outil
 * ou commande (ADR 0055). `null` si aucun hôte n'est extractible.
 */
function classifyMcpNetwork(
  name: string,
  mcpTool: string,
  input: Record<string, unknown>,
): ToolAction | null {
  const found = programTargets(name, input);
  const [first, ...rest] = found?.hosts ?? [];
  if (first === undefined) return null;
  let detail = mcpTool;
  if (typeof input.command === "string") detail = stripUrlCredentials(input.command);
  else if (Array.isArray(input.argv))
    detail = stripUrlCredentials(input.argv.filter((a) => typeof a === "string").join(" "));
  const action: ToolAction = {
    verb: MCP_FETCH_TOOLS.has(name) ? "fetch" : "execute",
    target: { kind: "host", value: cap(first, name) },
    detail: capDetail(detail) ?? capDetail(mcpTool),
  };
  if (rest.length > 0) {
    action.more = rest
      .slice(0, ACTIVITY_MORE_MAX)
      .map((h) => ({ kind: "host" as const, value: cap(h, name) }));
  }
  return action;
}

/** Classe un appel d'outil en (verbe, cible). Pure, ne lève jamais. */
export function classifyTool(
  tool: string,
  input: Record<string, unknown>,
  platform: NodeJS.Platform,
): ToolAction {
  const name = typeof tool === "string" ? tool : "";
  const safeInput: Record<string, unknown> =
    typeof input === "object" && input !== null && !Array.isArray(input) ? input : {};
  try {
    const lower = name.toLowerCase();
    const family = FAMILIES[lower];
    switch (family) {
      case "read":
      case "write": {
        const path = filePath(lower, safeInput, platform);
        return {
          verb: family,
          target: { kind: "file", value: cap(path, name) },
          detail: null,
        };
      }
      case "search-file": {
        const path = filePath(lower, safeInput, platform);
        if (path !== undefined) {
          return { verb: "search", target: { kind: "file", value: cap(path, name) }, detail: null };
        }
        return {
          verb: "search",
          target: { kind: "query", value: cap(str(safeInput, "pattern"), name) },
          detail: null,
        };
      }
      case "shell":
        return classifyShell(name, safeInput);
      case "web-fetch": {
        const url = parseHttpUrl(str(safeInput, "url"));
        const path = url === null ? "" : `${url.pathname}${url.search}`;
        return {
          verb: "fetch",
          target: { kind: "host", value: cap(url?.host, name) },
          detail: url === null ? null : capDetail(`GET ${path === "" ? "/" : path}`),
        };
      }
      case "web-search":
        return {
          verb: "search",
          target: { kind: "query", value: cap(str(safeInput, "query"), name) },
          detail: null,
        };
      case "delegate": {
        const subagent = str(safeInput, "subagent_type");
        return {
          verb: "delegate",
          target: {
            kind: "agent",
            value: cap(subagent ?? str(safeInput, "description"), name),
          },
          detail: subagent === undefined ? null : capDetail(str(safeInput, "description")),
        };
      }
    }
    const mcp = /^mcp__([^_].*?)__(.+)$/.exec(name);
    if (mcp?.[2] !== undefined) {
      const network = classifyMcpNetwork(name, mcp[2], safeInput);
      if (network !== null) return network;
    }
    return {
      verb: "other",
      target: { kind: "tool", value: cap(mcp?.[1], name) },
      detail: capDetail(mcp?.[2]),
    };
  } catch {
    return { verb: "other", target: { kind: "tool", value: cap(name, "?") }, detail: null };
  }
}
