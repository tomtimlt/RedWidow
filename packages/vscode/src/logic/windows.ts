import { type MissionSub, type MissionTab, normalizeMissionTarget } from "./mission.js";

/**
 * Panneaux de droite mémorisés (`workspaceState`, clé `redwidow.windows`). `killchain` et `toile` ne
 * sont plus écrits : ils restent lus et rouvrent la Mission sur l'onglet correspondant.
 */

export const WINDOW_KINDS = [
  "chat",
  "terminal",
  "monitor",
  "cockpit",
  "settings",
  "killchain",
  "toile",
  "mission",
] as const;
export type WindowKind = (typeof WINDOW_KINDS)[number];

export interface WindowEntry {
  kind: WindowKind;
  chatId?: string;
  container?: string;
  /** Onglet de la Mission (entrée `mission` seulement). */
  tab?: MissionTab;
  /** Sous-onglet de la Mission (entrée `mission`, facultatif : celui par défaut de l'onglet sinon). */
  sub?: MissionSub;
}

const CHAT_ID = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]*$/;
const CONTAINER_NAME_MAX = 256;
/** Plafond de la liste restaurée : au-delà, le reste est ignoré. */
export const WINDOW_CAP = 16;
const SINGLETONS = new Set<WindowKind>(["cockpit", "settings", "mission"]);
/** Anciennes fenêtres autonomes, converties en entrée Mission (un seul panneau Mission). */
const LEGACY_MISSION_TABS: Partial<Record<WindowKind, { tab: MissionTab; sub?: MissionSub }>> = {
  killchain: { tab: "killchain" },
  toile: { tab: "toile" },
  // Le Monitor est devenu la Liste de la Toile (lot 12).
  monitor: { tab: "toile", sub: "list" },
};

/**
 * Liste validée. Entrée inconnue, clé en trop, chatId ou container invalides, singleton doublé : ignorés.
 * `redwidow.layout` n'est pas lu ici.
 */
export function parseWindows(raw: unknown): WindowEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WindowEntry[] = [];
  const seen = new Set<WindowKind>();
  for (const item of raw) {
    if (out.length >= WINDOW_CAP) break;
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const keys = Object.keys(rec);
    if (typeof rec.kind !== "string" || !(WINDOW_KINDS as readonly string[]).includes(rec.kind)) {
      continue;
    }
    const kind = rec.kind as WindowKind;
    if (kind === "chat") {
      if (keys.length !== 2 || !keys.includes("chatId")) continue;
      if (typeof rec.chatId !== "string" || !CHAT_ID.test(rec.chatId) || rec.chatId === "sidebar") {
        continue;
      }
      out.push({ kind, chatId: rec.chatId });
      continue;
    }
    if (kind === "terminal") {
      if (keys.length !== 2 || !keys.includes("container") || keys.includes("chatId")) continue;
      if (
        typeof rec.container !== "string" ||
        rec.container.length < 1 ||
        rec.container.length > CONTAINER_NAME_MAX ||
        !CONTAINER_NAME.test(rec.container)
      ) {
        continue;
      }
      const same = out.filter((e) => e.kind === "terminal" && e.container === rec.container).length;
      if (same >= 4) continue;
      out.push({ kind: "terminal", container: rec.container });
      continue;
    }
    if (kind === "mission") {
      if (!keys.includes("tab") || seen.has("mission")) continue;
      if (keys.some((key) => key !== "kind" && key !== "tab" && key !== "sub")) continue;
      const target = normalizeMissionTarget(rec.tab, rec.sub);
      if (target === null) continue;
      seen.add("mission");
      // Le sous-onglet n'est gardé que s'il a été mémorisé (forme minimale `{ kind, tab }` sinon).
      out.push(
        rec.sub === undefined
          ? { kind, tab: target.tab }
          : { kind, tab: target.tab, ...(target.sub !== undefined && { sub: target.sub }) },
      );
      continue;
    }
    if (keys.length !== 1 || keys.includes("chatId") || keys.includes("container")) continue;
    const legacy = LEGACY_MISSION_TABS[kind];
    if (legacy !== undefined) {
      if (seen.has("mission")) continue;
      seen.add("mission");
      out.push({ kind: "mission", tab: legacy.tab, ...(legacy.sub && { sub: legacy.sub }) });
      continue;
    }
    if (seen.has(kind) || !SINGLETONS.has(kind)) continue;
    seen.add(kind);
    out.push({ kind });
  }
  return out;
}
