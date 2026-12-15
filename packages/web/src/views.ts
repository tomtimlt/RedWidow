import { parseWebviewMessage } from "@redwidow/vscode/logic/approval";
import { parseCockpitMessage } from "@redwidow/vscode/logic/cockpit";

/** Liste fermée des vues du menu (ADR 0054, décision 4). Seul le chat est branché dans ce lot. */
export const VIEWS = [
  "chat",
  "cockpit",
  "sessions",
  "studio",
  "program",
  "engagement",
  "viewer",
  "settings",
] as const;
export type ViewName = (typeof VIEWS)[number];

export const isView = (value: unknown): value is ViewName =>
  typeof value === "string" && (VIEWS as readonly string[]).includes(value);

/** Libellés du menu. */
export const VIEW_LABELS: Record<ViewName, string> = {
  chat: "Chat",
  cockpit: "Cockpit",
  sessions: "Sessions",
  studio: "Studio",
  program: "Programme",
  engagement: "Engagement",
  viewer: "Visionneuse",
  settings: "Réglages",
};

/** Groupes du menu latéral, dans l'ordre d'affichage (ADR 0056, décision 1.3). Les réglages sont en pied. */
export const MENU_GROUPS: readonly { label: string; views: readonly ViewName[] }[] = [
  { label: "Travail", views: ["chat", "cockpit", "sessions"] },
  { label: "Mission", views: ["program", "engagement", "studio", "viewer"] },
  { label: "Application", views: ["settings"] },
];

/** Vues réellement servies dans la coquille. Les autres s'affichent « bientôt » : ni lien, ni chargement. */
export const AVAILABLE_VIEWS: readonly ViewName[] = ["chat", "cockpit"];

/** Vue ouverte par défaut, et repli d'un fragment inconnu ou « bientôt ». */
export const DEFAULT_VIEW: ViewName = "chat";

export const isAvailableView = (value: unknown): value is ViewName =>
  isView(value) && AVAILABLE_VIEWS.includes(value);

/** Message du cockpit web accepté (ADR 0056, lot 3) : jamais de chemin, seulement des noms listés. */
export type CockpitWebMessage =
  | { type: "ready" }
  | { type: "refresh" }
  | { type: "start" | "stop" | "remove" | "copyExec"; name: string }
  /** Type connu du cockpit mais réservé à un lot suivant : ignoré par le gestionnaire, sans contenu. */
  | { type: "unsupported" };

const WEB_COCKPIT_TYPES = new Set(["ready", "refresh", "start", "stop", "remove"]);
/** Nom de conteneur Docker (même motif que la suppression listée), borné à 256 caractères. */
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,255}$/;

/**
 * Validateur de la vue `cockpit` : `ready`, `refresh`, `start`, `stop`, `remove` et `copyExec`
 * seulement. Un autre type du parseur partagé (création, projets, terminal…) devient `unsupported` ;
 * le reste est refusé (`null`). Un nom qui ne ressemble pas à un nom de conteneur est refusé.
 */
export function parseCockpitWebMessage(raw: unknown): CockpitWebMessage | null {
  if (typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "copyExec") {
    const m = raw as Record<string, unknown>;
    return Object.keys(m).length === 2 && typeof m.name === "string" && CONTAINER_NAME.test(m.name)
      ? { type: "copyExec", name: m.name }
      : null;
  }
  const parsed = parseCockpitMessage(raw);
  if (parsed === null || parsed.type === "rendered") return null;
  if (!WEB_COCKPIT_TYPES.has(parsed.type)) return { type: "unsupported" };
  if (parsed.type === "start" || parsed.type === "stop" || parsed.type === "remove")
    return CONTAINER_NAME.test(parsed.name) ? parsed : null;
  return parsed as CockpitWebMessage;
}

/** Validateurs de messages entrants (non fiables) : forme exacte, sinon `null`. Une vue sans validateur n'accepte rien. */
export const DEFAULT_PARSERS: Partial<Record<ViewName, (raw: unknown) => unknown>> = {
  chat: parseWebviewMessage,
  cockpit: parseCockpitWebMessage,
};
