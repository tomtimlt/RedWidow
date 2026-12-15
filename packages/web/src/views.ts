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

/** Libellés du menu provisoire. */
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

/** Validateurs de messages entrants (non fiables) : forme exacte, sinon `null`. Une vue sans validateur n'accepte rien. */
export const DEFAULT_PARSERS: Partial<Record<ViewName, (raw: unknown) => unknown>> = {
  chat: parseWebviewMessage,
};
