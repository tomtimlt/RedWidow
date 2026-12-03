/**
 * Messages de contrôle de la vue `shell` (arrêt d'urgence, Bypass, configuration). Entrée non fiable :
 * clés exactes, types et bornes vérifiés ; tout écart donne `null` et le message est ignoré.
 * Aucune valeur secrète n'apparaît dans un message sortant : ces types ne servent qu'à l'entrée.
 */
import { isContainerRef } from "../docker/containers.js";
import { FS_MAX_PATH, splitPath } from "./files-guard.js";
import { type FsControl, isFsType, parseFsControl } from "./files-messages.js";
import { isExegolTag } from "./images.js";
import { hasControl, isLayoutName, type Layout, validateLayout } from "./layout.js";
import { isPoolProvider, MAX_POOL_KEYS, type PoolProvider } from "./rotation.js";

/** Fournisseurs à jeton et types acceptés (OpenAI : clé d'API seulement, comme `buildChatDeps`). */
export const TOKEN_KINDS = {
  claude: ["api-key", "subscription"],
  openai: ["api-key"],
} as const;
export type TokenProvider = keyof typeof TOKEN_KINDS;
export type TokenKindName = "api-key" | "subscription";

/** Réglages modifiables depuis la coquille : mêmes clés que `redwidow.*` (logic/settings.ts, chat-capabilities.ts). */
export const SETTING_KEYS = [
  "opencodeProviders",
  "burp.enabled",
  "burp.port",
  "burp.transport",
  "integrations",
  "profile",
  "model",
  "maxTurns",
  "ultracode.maxTurns",
  "ultracode.maxBudgetUsd",
  "chat.providers",
  "chat.skills",
  "chat.integrations",
  "chat.webSearch",
  // Apparence (vue studio) : appliquée par la coquille à la réception de `settings`.
  "locale",
  "palette",
  "terminalPrompt",
  // Effets visuels de la coquille (glitch, lignes de scan) : booléen, absent = activés.
  "effects",
] as const;

export const MAX_BYPASS_MINUTES = 48 * 60;
export const MAX_SECRET = 8192;
export const MAX_PATCH_BYTES = 264 * 1024;
export const ACCOUNT_LABEL = /^[A-Z][A-Z0-9_]{0,15}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ShellControl =
  | {
      type:
        | "halt"
        | "resume"
        | "settingsGet"
        | "tokens"
        | "accounts"
        | "layouts"
        | "containersList"
        | "imagesStatus"
        | "exegolEula"
        | "missionsList"
        | "projectsList";
    }
  | { type: "runsList"; project: string | null }
  | { type: "auditTail"; limit: number }
  | { type: "containerStart" | "containerStop"; id: string }
  | { type: "containerCreate"; kind: "kali"; name: string }
  /**
   * Installation d'une image de conteneur depuis le web (ADR 0057) : Kali (`rebuild` : reconstruction) ou Exegol
   * (`tag` validé). Un seul à la fois ; la progression revient en `imageProgress`. Annulation : `imageCancel`.
   */
  | { type: "imageInstall"; kind: "kali"; rebuild: boolean }
  | { type: "imageInstall"; kind: "exegol"; tag: string }
  | { type: "imageCancel"; id: string }
  /** Création d'un projet dans un conteneur choisi explicitement (ADR 0056) : nom du projet et nom du conteneur. */
  | { type: "projectCreate"; name: string; container: string }
  | { type: "setBypass"; active: boolean; durationMinutes: number | null }
  | { type: "settingsSet"; patch: Record<string, unknown> }
  | { type: "tokenSet"; provider: TokenProvider; kind: TokenKindName; value: string }
  | { type: "tokenDelete"; provider: TokenProvider }
  | { type: "poolList" }
  | { type: "poolAdd"; provider: PoolProvider; label: string; value: string }
  | { type: "poolRemove" | "poolActivate"; provider: PoolProvider; id: string }
  | { type: "poolReorder"; provider: PoolProvider; order: string[] }
  | { type: "accountAdd"; programme: string; label: string; login: string; secret: string }
  | { type: "accountReveal" | "accountRemove"; id: string }
  | { type: "findingsList"; project: string | null }
  | { type: "findingGet"; project: string; id: string }
  | { type: "findingDelete"; project: string; id: string; confirmed: boolean }
  | { type: "layoutSave"; name: string | null; layout: Layout }
  | { type: "layoutDelete"; name: string }
  | { type: "dialogResult"; id: string; value: string | string[] | boolean | null }
  | FsControl;

/**
 * Message sortant `openWindow` (à l'émetteur du geste) : le serveur demande à la coquille d'ouvrir une
 * fenêtre. Vues admises : liste fermée ; `frame` : identifiant de cadre valide (par défaut le nom de la vue).
 * `viewer` (Monitor, Sortie, Rapport) porte `mode` (le cadre est alors le chat suivi, ou celui de la page) ;
 * `toolUseId` (mode `watch` seulement) désigne l'appel d'outil à suivre : la page l'enverra par `watch`.
 * `term` : fenêtre de terminal ; `container` (nom d'un conteneur géré, validé) est le conteneur à ouvrir : la
 * fenêtre l'envoie dans son message `open`. `chat` : fenêtre de mission (cadre existant ou nouveau) ; `draft`
 * (au plus 4000 caractères) est un brouillon à placer dans la zone de saisie, jamais envoyé tout seul.
 * `files` : explorateur du projet actif ; `path` (relatif, validé comme ceux de l'API Fichiers : sans `..`,
 * sans séparateur arrière, sans contrôle) est le dossier à afficher ; sans `path`, la racine du projet.
 * La coquille décide de l'affichage ; ce message ne porte aucun chemin hôte ni secret.
 */
export const OPEN_WINDOW_VIEWS = [
  "cockpit",
  "program",
  "engagement",
  "killchain",
  "viewer",
  "term",
  "chat",
  "files",
] as const;
export type OpenWindowView = (typeof OPEN_WINDOW_VIEWS)[number];
export const OPEN_WINDOW_MODES = ["watch", "monitor", "report"] as const;
export type OpenWindowMode = (typeof OPEN_WINDOW_MODES)[number];
export interface OpenWindowMessage {
  type: "openWindow";
  view: OpenWindowView;
  frame: string;
  mode?: OpenWindowMode;
  toolUseId?: string;
  /** `chat` seulement : brouillon du premier message (≤ `MAX_DRAFT` caractères). */
  draft?: string;
  /** `term` seulement : conteneur géré à ouvrir dans la fenêtre. */
  container?: string;
  /** `files` seulement : chemin relatif d'un dossier du projet (même validation que l'API Fichiers). */
  path?: string;
}
/** Plafond d'un brouillon de mission (caractères). */
export const MAX_DRAFT = 4000;
const WINDOW_FRAME = /^[A-Za-z0-9_-]{1,64}$/;
export function openWindowMessage(
  view: OpenWindowView,
  frame: string = view,
  extra: {
    mode?: OpenWindowMode;
    toolUseId?: string;
    draft?: string;
    container?: string;
    path?: string;
  } = {},
): OpenWindowMessage {
  return {
    type: "openWindow",
    view,
    frame,
    ...(extra.mode !== undefined && { mode: extra.mode }),
    ...(extra.toolUseId !== undefined && { toolUseId: extra.toolUseId }),
    ...(extra.draft !== undefined && { draft: extra.draft }),
    ...(extra.container !== undefined && { container: extra.container }),
    ...(extra.path !== undefined && { path: extra.path }),
  };
}
/** Contrôle de forme d'un `openWindow` (tests, et coquille qui voudrait revalider). */
export function isOpenWindowMessage(m: unknown): m is OpenWindowMessage {
  if (
    !isRecord(m) ||
    m.type !== "openWindow" ||
    !(OPEN_WINDOW_VIEWS as readonly unknown[]).includes(m.view) ||
    typeof m.frame !== "string" ||
    !WINDOW_FRAME.test(m.frame)
  )
    return false;
  const allowed = new Set(["type", "view", "frame"]);
  if (m.mode !== undefined) {
    // Le mode n'a de sens que pour le viewer.
    if (m.view !== "viewer" || !(OPEN_WINDOW_MODES as readonly unknown[]).includes(m.mode))
      return false;
    allowed.add("mode");
  }
  if (m.toolUseId !== undefined) {
    if (
      m.mode !== "watch" ||
      typeof m.toolUseId !== "string" ||
      m.toolUseId.length < 1 ||
      m.toolUseId.length > 200 ||
      hasControl(m.toolUseId)
    )
      return false;
    allowed.add("toolUseId");
  }
  if (m.draft !== undefined) {
    // Les sauts de ligne et tabulations sont permis dans un brouillon ; tout autre contrôle est refusé.
    if (
      m.view !== "chat" ||
      typeof m.draft !== "string" ||
      m.draft.length < 1 ||
      m.draft.length > MAX_DRAFT ||
      hasControl(m.draft.replace(/[\n\t]/g, ""))
    )
      return false;
    allowed.add("draft");
  }
  if (m.container !== undefined) {
    if (m.view !== "term" || !isContainerRef(m.container)) return false;
    allowed.add("container");
  }
  if (m.path !== undefined) {
    if (m.view !== "files" || !isRelativeFilesPath(m.path)) return false;
    allowed.add("path");
  }
  return Object.keys(m).every((k) => allowed.has(k));
}

/** Chemin relatif non vide admis par l'API Fichiers (`splitPath` : refus de `..`, absolu, contrôles, protégés). */
export function isRelativeFilesPath(v: unknown): v is string {
  if (typeof v !== "string" || v === "" || v.length > FS_MAX_PATH) return false;
  try {
    splitPath(v, false);
    return true;
  } catch {
    return false;
  }
}

/** Bornes de forme d'un `dialogResult` (le contenu est vérifié par `HostUi.answer`). */
const DIALOG_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_DIALOG_TEXT = 4096;
const MAX_DIALOG_IDS = 500;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const only = (m: Record<string, unknown>, ...keys: string[]) =>
  Object.keys(m).length === keys.length && keys.every((k) => k in m);

const noControl = (s: string) => !hasControl(s);

const isProvider = (v: unknown): v is TokenProvider =>
  typeof v === "string" && Object.hasOwn(TOKEN_KINDS, v);

const isPoolId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Texte court trimmé, non vide, sans caractère de contrôle. */
const shortText = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length >= 1 && v.length <= max && v === v.trim() && noControl(v);

export function parseShellControl(m: Record<string, unknown>): ShellControl | null {
  // API Fichiers : forme exacte vérifiée par son propre parseur (chemins revalidés à chaque opération).
  if (isFsType(m.type)) return parseFsControl(m);
  switch (m.type) {
    case "halt":
    case "resume":
    case "settingsGet":
    case "tokens":
    case "accounts":
    case "layouts":
    case "containersList":
    case "imagesStatus":
    case "exegolEula":
    case "missionsList":
    case "projectsList":
      return only(m, "type") ? { type: m.type } : null;
    case "runsList":
      if (only(m, "type")) return { type: "runsList", project: null };
      return only(m, "type", "project") && isPoolId(m.project)
        ? { type: "runsList", project: m.project }
        : null;
    case "auditTail":
      return only(m, "type", "limit") &&
        Number.isInteger(m.limit) &&
        (m.limit as number) >= 1 &&
        (m.limit as number) <= 200
        ? { type: "auditTail", limit: m.limit as number }
        : null;
    case "containerStart":
    case "containerStop":
      return only(m, "type", "id") && isContainerRef(m.id) ? { type: m.type, id: m.id } : null;
    case "containerCreate":
      // Seul Kali se crée d'ici ; Exegol passe par sa CLI.
      return only(m, "type", "kind", "name") && m.kind === "kali" && isContainerRef(m.name)
        ? { type: "containerCreate", kind: "kali", name: m.name }
        : null;
    case "imageInstall":
      if (m.kind === "kali") {
        if (only(m, "type", "kind")) return { type: "imageInstall", kind: "kali", rebuild: false };
        return only(m, "type", "kind", "rebuild") && typeof m.rebuild === "boolean"
          ? { type: "imageInstall", kind: "kali", rebuild: m.rebuild }
          : null;
      }
      // Seule une étiquette simple va jusqu'à la commande : jamais un chemin, un dépôt ni un espace.
      return m.kind === "exegol" && only(m, "type", "kind", "tag") && isExegolTag(m.tag)
        ? { type: "imageInstall", kind: "exegol", tag: m.tag }
        : null;
    case "imageCancel":
      return only(m, "type", "id") && typeof m.id === "string" && /^[0-9a-f]{16}$/.test(m.id)
        ? { type: "imageCancel", id: m.id }
        : null;
    case "projectCreate":
      // Le conteneur est revalidé contre la liste des conteneurs gérés par le studio ; jamais un chemin.
      return only(m, "type", "name", "container") &&
        typeof m.name === "string" &&
        m.name.trim().length >= 1 &&
        m.name.length <= 80 &&
        noControl(m.name) &&
        isContainerRef(m.container)
        ? { type: "projectCreate", name: m.name.trim(), container: m.container }
        : null;
    case "setBypass": {
      if (!only(m, "type", "active", "durationMinutes") || typeof m.active !== "boolean")
        return null;
      const d = m.durationMinutes;
      if (
        d !== null &&
        !(Number.isInteger(d) && (d as number) >= 1 && (d as number) <= MAX_BYPASS_MINUTES)
      )
        return null;
      return { type: "setBypass", active: m.active, durationMinutes: d as number | null };
    }
    case "settingsSet": {
      if (!only(m, "type", "patch") || !isRecord(m.patch)) return null;
      const keys = Object.keys(m.patch);
      if (keys.length === 0 || keys.length > SETTING_KEYS.length) return null;
      if (!keys.every((k) => (SETTING_KEYS as readonly string[]).includes(k))) return null;
      try {
        if (JSON.stringify(m.patch).length > MAX_PATCH_BYTES) return null;
      } catch {
        return null;
      }
      return { type: "settingsSet", patch: m.patch };
    }
    case "tokenSet": {
      if (!only(m, "type", "provider", "kind", "value") || !isProvider(m.provider)) return null;
      if (!(TOKEN_KINDS[m.provider] as readonly unknown[]).includes(m.kind)) return null;
      if (
        typeof m.value !== "string" ||
        m.value.length < 1 ||
        m.value.length > MAX_SECRET ||
        /\s/.test(m.value) ||
        hasControl(m.value)
      )
        return null;
      return {
        type: "tokenSet",
        provider: m.provider,
        kind: m.kind as TokenKindName,
        value: m.value,
      };
    }
    case "tokenDelete":
      return only(m, "type", "provider") && isProvider(m.provider)
        ? { type: "tokenDelete", provider: m.provider }
        : null;
    case "poolList":
      return only(m, "type") ? { type: "poolList" } : null;
    case "poolAdd": {
      if (!only(m, "type", "provider", "label", "value") || !isPoolProvider(m.provider))
        return null;
      if (!shortText(m.label, 40)) return null;
      if (
        typeof m.value !== "string" ||
        m.value.length < 1 ||
        m.value.length > MAX_SECRET ||
        /\s/.test(m.value) ||
        hasControl(m.value)
      )
        return null;
      return { type: "poolAdd", provider: m.provider, label: m.label, value: m.value };
    }
    case "poolRemove":
    case "poolActivate":
      return only(m, "type", "provider", "id") && isPoolProvider(m.provider) && isPoolId(m.id)
        ? { type: m.type, provider: m.provider, id: m.id }
        : null;
    case "poolReorder": {
      if (!only(m, "type", "provider", "order") || !isPoolProvider(m.provider)) return null;
      if (!Array.isArray(m.order) || m.order.length > MAX_POOL_KEYS || !m.order.every(isPoolId))
        return null;
      return { type: "poolReorder", provider: m.provider, order: m.order as string[] };
    }
    case "accountAdd": {
      if (!only(m, "type", "programme", "label", "login", "secret")) return null;
      if (
        !shortText(m.programme, 80) ||
        typeof m.label !== "string" ||
        !ACCOUNT_LABEL.test(m.label) ||
        !shortText(m.login, 512) ||
        typeof m.secret !== "string" ||
        m.secret.length < 1 ||
        m.secret.length > MAX_SECRET ||
        m.secret.includes("\0")
      )
        return null;
      return {
        type: "accountAdd",
        programme: m.programme,
        label: m.label,
        login: m.login,
        secret: m.secret,
      };
    }
    case "accountReveal":
    case "accountRemove":
      return only(m, "type", "id") && typeof m.id === "string" && UUID.test(m.id)
        ? { type: m.type, id: m.id }
        : null;
    case "findingsList":
      if (only(m, "type")) return { type: "findingsList", project: null };
      return only(m, "type", "project") && isPoolId(m.project)
        ? { type: "findingsList", project: m.project }
        : null;
    case "findingGet":
      return only(m, "type", "project", "id") && isPoolId(m.project) && shortText(m.id, 200)
        ? { type: "findingGet", project: m.project, id: m.id }
        : null;
    case "findingDelete":
      // `confirmed` doit être un booléen ; le hub refuse tout ce qui n'est pas `true`.
      return only(m, "type", "project", "id", "confirmed") &&
        isPoolId(m.project) &&
        shortText(m.id, 200) &&
        typeof m.confirmed === "boolean"
        ? { type: "findingDelete", project: m.project, id: m.id, confirmed: m.confirmed }
        : null;
    case "layoutSave": {
      if (!only(m, "type", "name", "layout")) return null;
      if (m.name !== null && !isLayoutName(m.name)) return null;
      const layout = validateLayout(m.layout);
      return layout === null ? null : { type: "layoutSave", name: m.name as string | null, layout };
    }
    case "layoutDelete":
      return only(m, "type", "name") && isLayoutName(m.name)
        ? { type: "layoutDelete", name: m.name }
        : null;
    case "dialogResult": {
      if (!only(m, "type", "id", "value") || typeof m.id !== "string" || !DIALOG_ID.test(m.id))
        return null;
      const v = m.value;
      const okShape =
        v === null ||
        typeof v === "boolean" ||
        (typeof v === "string" && v.length <= MAX_DIALOG_TEXT) ||
        (Array.isArray(v) &&
          v.length <= MAX_DIALOG_IDS &&
          v.every((x) => typeof x === "string" && x.length >= 1 && x.length <= 200));
      return okShape
        ? { type: "dialogResult", id: m.id, value: v as string | string[] | boolean | null }
        : null;
    }
    default:
      return null;
  }
}
