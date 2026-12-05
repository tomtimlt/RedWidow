import { t } from "@redwidow/messages";
import type { StudioPage } from "./studio.js";

/**
 * Panneau Mission (refonte ergonomique, lot 10) : un seul onglet d'éditeur dont l'hôte change le
 * contenu. Tout ce que la webview peut demander tient dans cette liste fermée : elle n'envoie qu'un
 * identifiant d'onglet (et de sous-onglet), jamais un chemin, une commande ni du HTML.
 */
export const MISSION_TABS = ["overview", "killchain", "toile", "evidence", "report"] as const;
export type MissionTab = (typeof MISSION_TABS)[number];

/** Sous-onglets de chaque onglet (second niveau de la barre). Vide : pas de second niveau. */
export const MISSION_SUBS = {
  overview: ["project", "program", "engagement", "accounts"],
  killchain: [],
  toile: ["graph", "list"],
  evidence: [],
  report: [],
} as const satisfies Record<MissionTab, readonly string[]>;
export type MissionSub = (typeof MISSION_SUBS)[MissionTab][number];

export interface MissionTarget {
  tab: MissionTab;
  sub?: MissionSub;
}

/** Sous-onglet affiché quand seul l'onglet est demandé. */
const DEFAULT_SUB: Partial<Record<MissionTab, MissionSub>> = {
  overview: "project",
  toile: "graph",
};

const TAB_LABELS: Record<MissionTab, string> = {
  overview: "Vue d'ensemble",
  killchain: "Kill chain",
  toile: "Toile",
  evidence: "Preuves et audit",
  report: "Rapport",
};

const SUB_LABELS: Record<MissionSub, string> = {
  project: "Projet",
  program: "Fiche programme",
  engagement: "Engagement",
  accounts: "Comptes de test",
  graph: "Graphe",
  list: "Liste",
};

/** Clés du catalogue (pas de traduction : le rendu HTML traduit selon la langue demandée). */
export const missionTabKey = (tab: MissionTab): string => TAB_LABELS[tab];
export const missionSubKey = (sub: MissionSub): string => SUB_LABELS[sub];
export const missionTabLabel = (tab: MissionTab): string => t(TAB_LABELS[tab]);
export const missionSubLabel = (sub: MissionSub): string => t(SUB_LABELS[sub]);

export const isMissionTab = (value: unknown): value is MissionTab =>
  typeof value === "string" && (MISSION_TABS as readonly string[]).includes(value);

export const missionSubs = (tab: MissionTab): readonly MissionSub[] => MISSION_SUBS[tab];

/** Cible complète : le sous-onglet par défaut est rempli, la forme est toujours la même. */
export function missionTarget(tab: MissionTab, sub?: MissionSub): MissionTarget {
  const chosen = sub ?? DEFAULT_SUB[tab];
  return chosen === undefined ? { tab } : { tab, sub: chosen };
}

/**
 * Valide un couple (onglet, sous-onglet) reçu ou mémorisé : onglet inconnu, sous-onglet inconnu ou qui
 * n'appartient pas à l'onglet → `null` (ignoré). Sous-onglet absent → valeur par défaut de l'onglet.
 */
export function normalizeMissionTarget(tab: unknown, sub?: unknown): MissionTarget | null {
  if (!isMissionTab(tab)) return null;
  if (sub === undefined) return missionTarget(tab);
  if (typeof sub !== "string" || !(missionSubs(tab) as readonly string[]).includes(sub))
    return null;
  return missionTarget(tab, sub as MissionSub);
}

/** Message `{ type: "missionNav", tab, sub? }` de la barre de navigation : forme exacte, identifiants fermés. */
export function parseMissionNav(raw: unknown): MissionTarget | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (rec.type !== "missionNav") return null;
  for (const key of Object.keys(rec))
    if (key !== "type" && key !== "tab" && key !== "sub") return null;
  return normalizeMissionTarget(rec.tab, rec.sub);
}

/** Même cible ? (onglet et sous-onglet) */
export const sameMissionTarget = (a: MissionTarget, b: MissionTarget): boolean =>
  a.tab === b.tab && a.sub === b.sub;

/**
 * Page Réglages que la Mission monte pour cette cible (Projet, Comptes de test, Preuves et audit),
 * ou `undefined` si la cible est une autre page (fiche programme, Kill chain, Toile, Rapport).
 */
export function studioPageForMissionTarget(target: MissionTarget): StudioPage | undefined {
  if (target.tab === "evidence") return "audit";
  if (target.tab !== "overview") return undefined;
  if (target.sub === "project") return "project";
  if (target.sub === "accounts") return "accounts";
  return undefined;
}

/** Cible de la Mission qui remplace une page Réglages déplacée, ou `undefined` pour une page des Réglages. */
export function missionTargetForStudioPage(page: StudioPage): MissionTarget | undefined {
  if (page === "project") return missionTarget("overview", "project");
  if (page === "accounts") return missionTarget("overview", "accounts");
  if (page === "audit") return missionTarget("evidence");
  return undefined;
}
