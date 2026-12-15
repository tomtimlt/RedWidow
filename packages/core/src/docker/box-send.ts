import { lstatSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { checkPathAccess } from "../approval/paths.js";
import { checkRelativePath, isInside } from "../cours/confine.js";
import { type ExegolTargets, lookupContainer } from "../exegol/targets.js";
import { CodedError } from "../reason.js";
import type { CallOptions, DockerClient } from "./client.js";
import { copyFile, ensureDir } from "./output-repatriate.js";
import type { DockerToolContext, DockerToolSpec } from "./tool-specs.js";

/**
 * Envoi d'un fichier du projet vers une boîte (ADR 0055, lot 5). Seule porte d'entrée de données du
 * projet dans une boîte : le dossier du projet n'y est plus monté. Copie hôte vers hôte, dans
 * `<échange de la boîte>/inputs/` (vu `/workspace/inputs/` par la boîte), sans `docker cp` ni `exec`.
 */
export const BOX_SERVER_NAME = "box";
export const BOX_TOOL_PREFIX = `mcp__${BOX_SERVER_NAME}__`;
/** Outil toujours demandé et jamais mémorisable (politique et gate). */
export const BOX_SEND_TOOL = `${BOX_TOOL_PREFIX}send_file`;
export const BOX_SERVER_INSTRUCTIONS =
  "Tu envoies un fichier du projet dans une boîte déjà lancée avec send_file. " +
  "Chaque envoi est demandé à l'utilisateur. Le chemin est relatif au dossier du projet. " +
  "La boîte reçoit le fichier sous /workspace/inputs/. Un fichier existant n'est jamais écrasé.";

/** Taille maximale d'un fichier envoyé. */
export const SEND_MAX_BYTES = 32 * 1024 * 1024;
const NAME_MAX_LENGTH = 255;

/** Résultat d'un envoi : chemin vu par la boîte et taille copiée. */
export interface SentFile {
  guestPath: string;
  size: number;
}

/** Dossiers et fichiers de secrets d'un projet : jamais envoyés (comparaison sans casse). */
const SECRET_DIRS = new Set([".git", ".claude", ".ssh", ".aws", ".gnupg", ".kube", ".redwidow"]);
const SECRET_FILES = new Set([".git-credentials", ".claude.json", ".netrc", ".npmrc", ".pgpass"]);
const SECRET_FILE_PATTERN =
  /^(?:\.env(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:\..*)?|.*\.(?:pem|key|p12|pfx|kdbx))$/i;

/** Vrai si un segment du chemin relatif désigne un secret de projet. */
function isSecretPath(segments: readonly string[]): boolean {
  return segments.some((segment, i) => {
    const lower = segment.toLowerCase();
    if (SECRET_DIRS.has(lower)) return true;
    return (
      i === segments.length - 1 && (SECRET_FILES.has(lower) || SECRET_FILE_PATTERN.test(lower))
    );
  });
}

/** Nom de destination : un seul élément, sans séparateur, NUL ni caractère de contrôle. */
function checkName(name: string): string {
  if (
    name === "" ||
    name === "." ||
    name === ".." ||
    name.length > NAME_MAX_LENGTH ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: refus volontaire des caractères de contrôle.
    /[\\/\u0000-\u001f\u007f]/.test(name)
  )
    throw new CodedError("box.nameInvalid", { name: name.slice(0, 64) });
  return name;
}

/**
 * Valide puis copie `path` (relatif à `projectRoot`) vers `<workspace>/inputs/<name>`. Toutes les
 * vérifications précèdent la première écriture ; le contenu n'est ni lu ni renvoyé hors de la copie.
 */
export function sendFileToBox(options: {
  projectRoot: string;
  path: string;
  name?: string | undefined;
  box: string;
  workspace: string | undefined;
}): SentFile {
  const { projectRoot, path, box, workspace } = options;
  if (workspace === undefined) throw new CodedError("box.noExchange", { box });
  const segments = checkRelativePath(path);
  if (segments.length === 0)
    throw new CodedError("path.unsupported", { path, form: "unresolvable" });
  const name = checkName(options.name ?? segments[segments.length - 1] ?? "");
  if (isSecretPath(segments)) throw new CodedError("box.sendRefused", { path });

  let projectReal: string;
  let real: string;
  let exchange: string;
  try {
    projectReal = realpathSync(projectRoot);
    exchange = realpathSync(workspace);
  } catch {
    throw new CodedError("box.noExchange", { box });
  }
  const source = join(projectReal, ...segments);
  let size: number;
  try {
    const st = lstatSync(source);
    if (!st.isFile()) throw new CodedError("box.sendNotFile", { path });
    size = st.size;
    real = realpathSync(source);
  } catch (error) {
    if (error instanceof CodedError) throw error;
    throw new CodedError("path.unsupported", { path, form: "unresolvable" });
  }
  if (!isInside(projectReal, real, process.platform))
    throw new CodedError("path.outside", { path });
  const relative = real.slice(projectReal.length).split(/[\\/]/).filter(Boolean);
  if (
    isSecretPath(relative) ||
    checkPathAccess([real], { cwd: projectReal, roots: [projectReal] })?.kind === "sensitive"
  )
    throw new CodedError("box.sendRefused", { path });
  if (size > SEND_MAX_BYTES)
    throw new CodedError("box.sendTooLarge", { path, max: SEND_MAX_BYTES });

  const inputs = join(exchange, "inputs");
  try {
    ensureDir(inputs);
    if (!isInside(exchange, realpathSync(inputs), process.platform))
      throw new Error("hors échange");
  } catch {
    throw new CodedError("box.noExchange", { box });
  }
  let done: ReturnType<typeof copyFile>;
  try {
    done = copyFile(real, join(inputs, name), SEND_MAX_BYTES, projectReal);
  } catch (error) {
    // Lien substitué entre le contrôle et l'ouverture : même refus qu'un lien.
    if ((error as NodeJS.ErrnoException).code === "ELOOP")
      throw new CodedError("box.sendNotFile", { path });
    throw new CodedError("box.noExchange", { box });
  }
  if (done === "exists") throw new CodedError("box.sendExists", { name });
  if (done === "capped") throw new CodedError("box.sendTooLarge", { path, max: SEND_MAX_BYTES });
  if (done === "outside") throw new CodedError("path.outside", { path });
  return { guestPath: `/workspace/inputs/${name}`, size: done };
}

const SEND_INPUT = {
  box: z.string().describe("Nom (court ou Docker) d'une boîte lancée, liée au projet"),
  path: z.string().describe("Chemin du fichier RELATIF au dossier du projet, jamais absolu"),
  name: z.string().optional().describe("Nom du fichier côté boîte (défaut : nom d'origine)"),
};

function callOf(ctx: DockerToolContext): CallOptions {
  return {
    parentId: ctx.parentId,
    ...(ctx.correlation && { correlation: ctx.correlation }),
    ...(ctx.signal && { signal: ctx.signal }),
  };
}

/**
 * Outil `send_file`. Absent sans dossier de projet connu (`targets.outputRoot`) : le projet est le
 * parent de ce dossier. La boîte doit être lancée, de la liste courante et liée au projet.
 */
export function boxToolSpecs(docker: DockerClient, targets: ExegolTargets): DockerToolSpec[] {
  if (targets.outputRoot === undefined) return [];
  const schema = z.object(SEND_INPUT);
  return [
    {
      name: "send_file",
      description:
        "Envoie UN fichier du projet dans une boîte lancée : il y apparaît sous /workspace/inputs/<nom>. " +
        "Seule façon de donner un fichier du projet à une boîte. Chemin relatif au dossier du projet ; " +
        "secrets, liens, dossiers et fichiers de plus de 32 Mio refusés ; un fichier existant n'est jamais écrasé. " +
        "Toujours demandé à l'utilisateur.",
      input: SEND_INPUT,
      async run(args, ctx) {
        const parsed = schema.safeParse(args);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          const field = issue?.path.length ? issue.path.join(".") : "entrée";
          throw new CodedError("finding.invalidInput", { field });
        }
        const root = targets.outputRoot?.();
        if (root === undefined) throw new CodedError("project.absent");
        const rows = await docker.listLabelPrefix(callOf(ctx));
        const real = lookupContainer(parsed.data.box, rows);
        const row = rows.find((r) => r.name === real);
        if (real === null || row === undefined || !targets.current().allowed.includes(real))
          throw new CodedError("exegol.containerDenied", { name: parsed.data.box.trim() });
        if (row.state !== "running") throw new CodedError("box.notRunning", { box: real });
        const sent = sendFileToBox({
          projectRoot: dirname(root),
          path: parsed.data.path,
          name: parsed.data.name,
          box: real,
          workspace: row.workspace,
        });
        return `fichier envoyé : ${sent.guestPath} (${sent.size} octets)`;
      },
    },
  ];
}
