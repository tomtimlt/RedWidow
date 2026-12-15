import { parseWebviewMessage } from "@redwidow/vscode/logic/approval";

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
export const AVAILABLE_VIEWS: readonly ViewName[] = ["chat"];

/** Vue ouverte par défaut, et repli d'un fragment inconnu ou « bientôt ». */
export const DEFAULT_VIEW: ViewName = "chat";

export const isAvailableView = (value: unknown): value is ViewName =>
  isView(value) && AVAILABLE_VIEWS.includes(value);

/** Validateurs de messages entrants (non fiables) : forme exacte, sinon `null`. Une vue sans validateur n'accepte rien. */
export const DEFAULT_PARSERS: Partial<Record<ViewName, (raw: unknown) => unknown>> = {
  chat: parseWebviewMessage,
};
