import { lstat, mkdir, realpath, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { CodedError, mountExposesSensitive, validateProjectFolder } from "@redwidow/core";
import { boxesRootPath } from "./config.js";

/** Refuse un lien symbolique ou un non-dossier sur le chemin ; les maillons absents sont tolérés. */
async function assertPlainChain(path: string): Promise<void> {
  let current = parse(path).root;
  for (const part of relative(current, path).split(sep).filter(Boolean)) {
    current = join(current, part);
    try {
      const info = await lstat(current);
      if (!info.isDirectory() || info.isSymbolicLink())
        throw new CodedError("path.outside", { path: current });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
  }
}

/**
 * Crée la racine des dossiers d'échange `<données>/boxes` au besoin (0o700) et la valide comme la
 * racine des projets : aucun lien symbolique suivi, aucun chemin sensible, rien de créé si refus.
 */
export async function ensureBoxesRoot(dataDir: string): Promise<string> {
  const root = boxesRootPath(dataDir);
  try {
    await assertPlainChain(root);
  } catch {
    throw new CodedError("project.parentInvalid");
  }
  const data = resolve(dataDir);
  if (
    mountExposesSensitive(data, { cwd: data }) !== null ||
    mountExposesSensitive(root, { cwd: root }) !== null
  )
    throw new CodedError("project.parentInvalid");
  await mkdir(root, { recursive: true, mode: 0o700 });
  return validateProjectFolder(root);
}

/** Pourquoi le dossier d'échange a été conservé. */
export type ExchangeKept = "none" | "link" | "outside" | "shared" | "failed";
export type ExchangeRemoval = { status: "removed" } | { status: "kept"; reason: ExchangeKept };

const nested = (parent: string, child: string): boolean => {
  const rel = relative(parent, child);
  return rel === "" || !(isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`));
};

/**
 * Supprime le dossier d'échange d'une boîte déjà détruite (ADR 0056, 3.4). Trois conditions : son
 * `realpath` est un enfant direct du `realpath` de la racine des boîtes, l'entrée n'est pas un lien
 * symbolique, et aucun conteneur de `others` (liste relue après la suppression) ne le monte encore.
 * Sinon le dossier est conservé. La suppression récursive ne suit aucun lien (`fs.rm` supprime le
 * lien lui-même). Un montage hors de la racine (ancien montage) n'est jamais supprimé.
 */
export async function removeExchangeFolder(
  root: string,
  workspace: string | undefined,
  others: readonly { workspace?: string | undefined }[],
): Promise<ExchangeRemoval> {
  if (workspace === undefined || !isAbsolute(workspace)) return { status: "kept", reason: "none" };
  try {
    const info = await lstat(workspace).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (info === null) return { status: "kept", reason: "none" };
    if (info.isSymbolicLink()) return { status: "kept", reason: "link" };
    if (!info.isDirectory()) return { status: "kept", reason: "outside" };
    const realRoot = await realpath(root);
    const real = await realpath(workspace);
    if (dirname(real) !== realRoot || real === realRoot)
      return { status: "kept", reason: "outside" };
    for (const other of others) {
      if (other.workspace === undefined) continue;
      const mounted = await realpath(other.workspace).catch(() =>
        resolve(other.workspace as string),
      );
      if (nested(real, mounted) || nested(mounted, real))
        return { status: "kept", reason: "shared" };
    }
    await rm(real, { recursive: true, force: false });
    return { status: "removed" };
  } catch {
    return { status: "kept", reason: "failed" };
  }
}
