import { extractPaths } from "../approval/paths.js";
import { parseShell, programName } from "../approval/shell.js";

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
}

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

function str(input: Record<string, unknown>, key: string): string | undefined {
  const v = input[key];
  return typeof v === "string" && v.trim() !== "" ? v : undefined;
}

function hostOf(url: string | undefined): string | null {
  if (url === undefined) return null;
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "" ? u.host : null;
  } catch {
    return null;
  }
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
  const words = parsed?.ok ? (parsed.value.segments[0] ?? []) : [];
  const start = words.findIndex((w) => !ASSIGNMENT.test(w));
  const segment = start < 0 ? [] : words.slice(start);
  const program = programName(segment[0]);
  if (FETCH_PROGRAMS.has(program)) {
    for (const arg of segment.slice(1)) {
      if (!/^https?:\/\//i.test(arg)) continue;
      const host = hostOf(arg);
      if (host !== null) return { verb: "fetch", target: { kind: "host", value: cap(host, tool) } };
    }
  }
  const shown = program === "" ? "" : [program, ...segment.slice(1)].join(" ");
  return { verb: "execute", target: { kind: "command", value: cap(shown, command ?? tool) } };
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
        };
      }
      case "search-file": {
        const path = filePath(lower, safeInput, platform);
        if (path !== undefined) {
          return { verb: "search", target: { kind: "file", value: cap(path, name) } };
        }
        return {
          verb: "search",
          target: { kind: "query", value: cap(str(safeInput, "pattern"), name) },
        };
      }
      case "shell":
        return classifyShell(name, safeInput);
      case "web-fetch": {
        const host = hostOf(str(safeInput, "url"));
        return { verb: "fetch", target: { kind: "host", value: cap(host, name) } };
      }
      case "web-search":
        return {
          verb: "search",
          target: { kind: "query", value: cap(str(safeInput, "query"), name) },
        };
      case "delegate":
        return {
          verb: "delegate",
          target: {
            kind: "agent",
            value: cap(str(safeInput, "subagent_type") ?? str(safeInput, "description"), name),
          },
        };
    }
    const mcp = /^mcp__([^_].*?)__.+$/.exec(name);
    return { verb: "other", target: { kind: "tool", value: cap(mcp?.[1], name) } };
  } catch {
    return { verb: "other", target: { kind: "tool", value: cap(name, "?") } };
  }
}
