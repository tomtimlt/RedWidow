import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { extname, join, sep } from "node:path";
import { pipeline } from "node:stream/promises";

/** Types servis depuis `media/` : liste blanche, rien d'autre (ni .md, ni .map, ni .json). */
export const MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

export type MediaResult = "not-found" | "forbidden";

/**
 * Résout une URL `/media/...` vers un fichier réel, contenu dans `root` (liens symboliques
 * résolus), à l'extension autorisée. Renvoie le chemin réel ou la cause du refus.
 */
export async function resolveMedia(
  root: string,
  urlPath: string,
): Promise<{ file: string; type: string } | MediaResult> {
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return "forbidden";
  }
  if (rel.includes("\0") || rel.includes("\\")) return "forbidden";
  const segments = rel.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return "forbidden";
  const type = MEDIA_TYPES[extname(rel).toLowerCase()];
  if (!type) return "forbidden";
  try {
    const realRoot = await realpath(root);
    const real = await realpath(join(realRoot, ...segments));
    if (!real.startsWith(realRoot + sep)) return "forbidden";
    if (!(await stat(real)).isFile()) return "not-found";
    return { file: real, type };
  } catch {
    return "not-found";
  }
}

/** Envoie un fichier de `media/` avec des en-têtes prudents. */
export async function sendFile(
  res: ServerResponse,
  file: string,
  type: string,
  headers: Record<string, string> = {},
): Promise<void> {
  const info = await stat(file);
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": info.size,
    "Cache-Control": "private, max-age=60",
    ...headers,
  });
  await pipeline(createReadStream(file), res);
}
