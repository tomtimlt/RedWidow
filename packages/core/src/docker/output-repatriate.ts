import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  rmSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { isInside } from "../cours/confine.js";
import {
  createOutputCapture,
  OUTPUT_DIR_PREFIX,
  OUTPUT_MAX_BYTES,
  type OutputCapture,
  type OutputStream,
  type StreamSummary,
} from "./output-capture.js";

/** Plafonds du rapatriement (ADR 0055) : au-delà, les entrées restantes sont « non copiées ». */
export const REPATRIATE_MAX_FILES = 256;
export const REPATRIATE_MAX_FILE_BYTES = OUTPUT_MAX_BYTES;
export const REPATRIATE_MAX_TOTAL_BYTES = 128 * 1024 * 1024;
export const REPATRIATE_MAX_DEPTH = 8;
/** Entrées visitées au plus par commande lors du rapatriement du dossier d'échange complet. */
export const REPATRIATE_MAX_VISITED = 2000;
/** Nombre de chemins cités à l'agent après un rapatriement. */
const REPATRIATE_CITED = 10;

const SAFE_NAME = /^[A-Za-z0-9._-]+$/;

/** Nom de boîte utilisable comme dossier du projet ; `undefined` si refusé. */
export function safeBoxName(name: string): string | undefined {
  return SAFE_NAME.test(name) && name !== "." && name !== ".." && name.length <= 128
    ? name
    : undefined;
}

/** Nom d'entrée copiable : ni `..`, ni `.`, ni séparateur, ni NUL. */
function safeEntry(name: string): boolean {
  return (
    name !== "" &&
    name !== "." &&
    name !== ".." &&
    !name.includes("\0") &&
    !name.includes("/") &&
    !name.includes("\\")
  );
}

/** Bilan d'une copie. `copied` : chemins relatifs au dossier d'exécution, séparés par `/`. */
export interface RepatriateReport {
  copied: string[];
  /** Liens, sockets, FIFO, périphériques ignorés. */
  ignored: number;
  /** Noms dangereux refusés. */
  refused: number;
  /** Entrées au-delà d'un plafond (nombre, taille, profondeur). */
  notCopied: number;
  /** Destinations déjà présentes, non écrasées. */
  existing: number;
  /** Parcours arrêté au plafond d'entrées visitées. */
  truncated: boolean;
  /** Copie impossible en bloc (destination hors du projet, erreur), sinon `undefined`. */
  failed?: string;
}

function emptyReport(): RepatriateReport {
  return { copied: [], ignored: 0, refused: 0, notCopied: 0, existing: 0, truncated: false };
}

/** Crée un dossier de destination, sans suivre ni accepter un lien. Un dossier existant est toléré. */
export function ensureDir(path: string): void {
  try {
    mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const st = lstatSync(path);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error("destination invalide");
}

/**
 * Chemin réel du fichier ouvert. `O_NOFOLLOW` ne couvre que le dernier élément : une boîte peut
 * remplacer un dossier intermédiaire par un lien entre le contrôle et l'ouverture. On relit donc le
 * chemin du descripteur lui-même (Linux), à défaut celui du chemin.
 */
function openedPath(fd: number, src: string): string {
  try {
    return realpathSync(`/proc/self/fd/${fd}`);
  } catch {
    return realpathSync(src);
  }
}

/** Copie un fichier régulier en création exclusive ; `false` si le plafond d'octets est dépassé. */
export function copyFile(
  src: string,
  dst: string,
  limit: number,
  sourceRoot: string,
): number | "exists" | "capped" | "outside" {
  const rfd = openSync(src, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!fstatSync(rfd).isFile()) return "capped";
    // Avant toute création ou lecture : le fichier réellement ouvert doit rester dans la source.
    if (!isInside(sourceRoot, openedPath(rfd, src), process.platform)) return "outside";
    let wfd: number;
    try {
      wfd = openSync(
        dst,
        constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0),
        0o600,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return "exists";
      throw error;
    }
    let total = 0;
    let capped = false;
    try {
      const buffer = Buffer.alloc(65_536);
      for (;;) {
        const n = readSync(rfd, buffer, 0, buffer.length, null);
        if (n === 0) break;
        total += n;
        if (total > limit) {
          capped = true;
          break;
        }
        writeSync(wfd, buffer, 0, n);
      }
    } finally {
      closeSync(wfd);
    }
    if (capped) {
      rmSync(dst, { force: true });
      return "capped";
    }
    return total;
  } finally {
    closeSync(rfd);
  }
}

/**
 * Copie `source` (dossier d'exécution côté hôte, dans le dossier d'échange de la boîte) vers
 * `<projectOutputs>/<boîte>/<dossier d'exécution>/`. Ne supprime rien dans la boîte. Les liens et
 * fichiers spéciaux sont ignorés, les noms dangereux refusés, la destination est créée sans
 * écrasement ni suivi de lien et confinée au dossier du projet (parent de `projectOutputs`).
 *
 * Avec `exchange`, `source` est tout le dossier `<échange>/outputs` : il est copié vers
 * `<projectOutputs>/<boîte>/` avec son arborescence. Un dossier `redwidow-exec-*` dont la destination
 * existe déjà (tour précédent) compte comme visité mais n'est pas parcouru. Le parcours s'arrête
 * après `maxVisited` entrées (`truncated`).
 */
export function repatriateOutputs({
  source,
  projectOutputs,
  box,
  exchange = false,
  maxVisited = REPATRIATE_MAX_VISITED,
}: {
  source: string;
  projectOutputs: string;
  box: string;
  exchange?: boolean;
  maxVisited?: number;
}): RepatriateReport {
  const report = emptyReport();
  const boxName = safeBoxName(box);
  const execName = source.split(/[\\/]/).pop() ?? "";
  if (boxName === undefined || (!exchange && !safeEntry(execName))) {
    report.failed = "nom de boîte ou de dossier invalide";
    return report;
  }
  let destRoot: string;
  try {
    const sourceStat = lstatSync(source);
    if (sourceStat.isSymbolicLink() || !sourceStat.isDirectory()) {
      report.failed = "dossier source invalide";
      return report;
    }
    const projectReal = realpathSync(dirname(projectOutputs));
    ensureDir(projectOutputs);
    const boxDir = join(projectOutputs, boxName);
    ensureDir(boxDir);
    destRoot = exchange ? boxDir : join(boxDir, execName);
    ensureDir(destRoot);
    if (!isInside(projectReal, realpathSync(destRoot), process.platform)) {
      report.failed = "destination hors du projet";
      return report;
    }
  } catch {
    report.failed = "destination inutilisable";
    return report;
  }
  let sourceRoot: string;
  try {
    // Racine ancrée sur le parent réel + le nom, jamais sur le `realpath` du dossier lui-même : une
    // boîte qui remplacerait le dossier source par un lien après le `lstat` ferait sinon de la cible du
    // lien la racine de confinement. Le chemin réel de chaque fichier ouvert doit rester sous ce nom.
    sourceRoot = join(realpathSync(dirname(source)), basename(source));
  } catch {
    report.failed = "dossier source invalide";
    return report;
  }
  let files = 0;
  let total = 0;
  let visited = 0;
  const walk = (src: string, dst: string, rel: string, depth: number): void => {
    let names: string[];
    try {
      names = readdirSync(src).sort();
    } catch {
      report.notCopied++;
      return;
    }
    for (const name of names) {
      if (report.truncated) return;
      if (++visited > maxVisited) {
        report.truncated = true;
        return;
      }
      if (!safeEntry(name)) {
        report.refused++;
        continue;
      }
      const from = join(src, name);
      const to = join(dst, name);
      const path = rel === "" ? name : `${rel}/${name}`;
      try {
        const st = lstatSync(from);
        if (st.isDirectory()) {
          if (depth + 1 > REPATRIATE_MAX_DEPTH) {
            report.notCopied++;
            continue;
          }
          // Dossier d'exécution déjà rapatrié à un tour précédent : visité, pas recopié.
          if (exchange && depth === 0 && name.startsWith(OUTPUT_DIR_PREFIX) && existsSync(to))
            continue;
          ensureDir(to);
          walk(from, to, path, depth + 1);
        } else if (st.isFile()) {
          if (
            files >= REPATRIATE_MAX_FILES ||
            st.size > REPATRIATE_MAX_FILE_BYTES ||
            total + st.size > REPATRIATE_MAX_TOTAL_BYTES
          ) {
            report.notCopied++;
            continue;
          }
          const done = copyFile(
            from,
            to,
            Math.min(REPATRIATE_MAX_FILE_BYTES, REPATRIATE_MAX_TOTAL_BYTES - total),
            sourceRoot,
          );
          if (done === "exists") report.existing++;
          else if (done === "capped") report.notCopied++;
          else if (done === "outside") report.ignored++;
          else {
            files++;
            total += done;
            report.copied.push(path);
          }
        } else report.ignored++;
      } catch (error) {
        // Lien substitué entre l'inspection et l'ouverture (ELOOP) : traité comme un lien.
        if ((error as NodeJS.ErrnoException).code === "ELOOP") report.ignored++;
        else report.notCopied++;
      }
    }
  };
  walk(source, destRoot, "", 0);
  return report;
}

/** Phrase du résultat : ce qui a été copié et ce qui ne l'a pas été. Vide si rien à signaler. */
export function describeRepatriation(report: RepatriateReport, box: string): string[] {
  if (report.failed !== undefined) return [`résultats non rapatriés : ${report.failed}`];
  const lines: string[] = [];
  if (report.copied.length > 0) {
    // Les fichiers de l'outil d'abord : stdout/stderr sont déjà cités par le marqueur de sortie.
    const own = report.copied.filter((p) => !p.startsWith(OUTPUT_DIR_PREFIX));
    const exec = report.copied.filter((p) => p.startsWith(OUTPUT_DIR_PREFIX));
    const cited = [...own, ...exec].slice(0, REPATRIATE_CITED).map((p) => `${box}/${p}`);
    const more = report.copied.length > cited.length ? ", …" : "";
    lines.push(
      `résultats rapatriés dans le projet : outputs/${box}/ (${report.copied.length} fichier(s)) : ${cited.join(", ")}${more}`,
    );
  }
  const skipped: string[] = [];
  if (report.notCopied > 0) skipped.push(`${report.notCopied} non copié(s) (plafond ou erreur)`);
  if (report.truncated) skipped.push(`non parcouru : plafond de ${REPATRIATE_MAX_VISITED} entrées`);
  if (report.ignored > 0)
    skipped.push(`${report.ignored} lien(s) ou fichier(s) spécial(aux) ignoré(s)`);
  if (report.refused > 0) skipped.push(`${report.refused} nom(s) dangereux refusé(s)`);
  if (report.existing > 0)
    skipped.push(
      `${report.existing} déjà présent(s), non écrasé(s) (utilise un autre nom de fichier)`,
    );
  if (skipped.length > 0) lines.push(`entrées non rapatriées : ${skipped.join(", ")}`);
  return lines;
}

/** Note citée avec un fichier rapatrié. */
export const REPATRIATED_NOTE =
  "Les fichiers cités sont lisibles avec read_output (chemin relatif au dossier outputs du projet).";

/** Vrai si le dossier existe et contient au moins une entrée (évite de créer des dossiers pour rien). */
function hasEntries(dir: string): boolean {
  try {
    return readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

export interface BoxOutputsTarget {
  /** Nom du conteneur (dossier de destination sous `outputs/`). */
  box: string;
  /** Dossier hôte monté sur /workspace de la boîte ; absent si la boîte n'en a pas. */
  workspace: string | undefined;
  /** Dossier `outputs` du projet ; absent sans projet ouvert. */
  projectOutputs: string | undefined;
}

export interface BoxCapture {
  capture: OutputCapture;
  /** Clôt la capture, rapatrie, et ne cite que les fichiers effectivement copiés. */
  finish(): { out: Record<OutputStream, StreamSummary>; notes: string[]; note: string };
}

/**
 * Capture d'une commande exécutée dans une boîte : écrite dans `<échange>/outputs/redwidow-exec-<id>/`
 * (vu `/workspace/outputs/…` par la boîte). Après la commande, le moteur copie tout
 * `<échange>/outputs/` (dont les fichiers écrits par l'outil) dans `<projet>/outputs/<boîte>/`.
 * Le chemin cité pour la sortie est relatif à `outputs/` (`<boîte>/redwidow-exec-<id>/stdout.txt`).
 * Sans dossier d'échange, sans projet ou avec un nom de boîte refusé : rien n'est sauvegardé.
 */
export function openBoxCapture(target: BoxOutputsTarget): BoxCapture {
  const box = safeBoxName(target.box);
  let reason: string | undefined;
  if (target.workspace === undefined) reason = "la boîte n'a pas de dossier d'échange";
  else if (target.projectOutputs === undefined) reason = "aucun dossier de projet disponible";
  else if (box === undefined) reason = "nom de boîte non utilisable comme dossier";
  const usable = reason === undefined && target.workspace !== undefined && box !== undefined;
  const capture = createOutputCapture(
    usable ? join(target.workspace as string, "outputs") : undefined,
    { cite: (dir, file) => `${box}/${dir}/${file}` },
  );
  return {
    capture,
    finish() {
      const out = capture.finish();
      const notes: string[] = [];
      let kept: Set<string> | undefined;
      if (!usable) {
        // Silence pour une sortie courte : rien n'avait besoin d'être sauvegardé.
        if (out.stdout.unsaved || out.stderr.unsaved)
          notes.push(`résultats non rapatriés : ${reason}`);
      } else if (hasEntries(join(target.workspace as string, "outputs"))) {
        const report = repatriateOutputs({
          source: join(target.workspace as string, "outputs"),
          projectOutputs: target.projectOutputs as string,
          box: box as string,
          exchange: true,
        });
        kept = new Set(report.copied);
        notes.push(...describeRepatriation(report, box as string));
      }
      const result = { ...out };
      for (const stream of ["stdout", "stderr"] as const) {
        const s = out[stream];
        if (s.file === undefined) continue;
        // `s.file` = `<boîte>/redwidow-exec-<id>/<fichier>` ; la copie est relative à `outputs/`.
        if (kept?.has(s.file.split("/").slice(1).join("/"))) continue;
        const { file: _dropped, ...rest } = s;
        result[stream] = { ...rest, unsaved: true };
      }
      return { out: result, notes, note: REPATRIATED_NOTE };
    },
  };
}
