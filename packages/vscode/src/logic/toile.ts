import type {
  ActivityCounts,
  ActivityPhase,
  ActivityState,
  ActivityStatus,
  ActivityTargetKind,
  ActivityVerb,
} from "@redwidow/core";

/**
 * Projection de l'activité du moteur (ADR 0054) en une vue d'affichage bornée pour la page « Toile ».
 * Pure et sans effet : l'hôte calcule, la page affiche. Les valeurs viennent d'événements déjà masqués.
 */

/** Secteurs fixes de 60°, dans l'ordre horaire à partir du haut. */
export const TOILE_KINDS = [
  "file",
  "command",
  "host",
  "query",
  "tool",
  "agent",
] as const satisfies readonly ActivityTargetKind[];
export type ToileKind = (typeof TOILE_KINDS)[number];

/** Emplacements par secteur : 3 sur l'anneau 1, 5 sur l'anneau 2. */
export const TOILE_SLOTS_PER_KIND = 8;
export const TOILE_RING_SIZES = [3, 5] as const;
/** Nœuds au plus : 8 par type de cible. */
export const TOILE_MAX_NODES = TOILE_SLOTS_PER_KIND * TOILE_KINDS.length;
/** Fils (dernières actions) conservés. */
export const TOILE_MAX_THREADS = 64;
/** Sous-agents affichés au plus. */
export const TOILE_MAX_AGENTS = 4;
/** Longueur maximale d'une valeur affichée (caractères). */
export const TOILE_VALUE_MAX = 96;
/** Angle d'un secteur (degrés). */
export const TOILE_SECTOR_DEG = 60;

export interface ToileNode {
  key: string;
  kind: ToileKind;
  value: string;
  status: ActivityStatus;
  /** Emplacement dans le secteur (0 à 7), fixé à l'arrivée de la cible. */
  slot: number;
  /** Anneau : 1 (slots 0-2) ou 2 (slots 3-7). */
  ring: 1 | 2;
  /** Angle en degrés, de 0 à 360, mesuré depuis le haut dans le sens horaire. */
  angle: number;
  reads: number;
  writes: number;
}

export interface ToileThread {
  toolUseId: string;
  seq: number;
  verb: ActivityVerb;
  phase: ActivityPhase;
  status: ActivityStatus;
  targetKey: string;
  agentId: string | null;
}

export interface ToileAgent {
  id: string;
  /** Au moins une action en cours. */
  active: boolean;
  actions: number;
}

export interface ToileView {
  nodes: ToileNode[];
  threads: ToileThread[];
  agents: ToileAgent[];
  /** Cibles sans emplacement, par secteur : badge « +N ». */
  more: Record<ToileKind, number>;
  /** Exacts au-delà des plafonds. */
  counts: ActivityCounts;
  /** Clé de cible → emplacement, repassée en `previous` à l'appel suivant. */
  slots: Record<string, number>;
}

/** Valeur coupée à `TOILE_VALUE_MAX` caractères (points de code), « … » comprise. */
export function truncateToile(value: string): string {
  const chars = Array.from(value);
  return chars.length <= TOILE_VALUE_MAX
    ? value
    : `${chars.slice(0, TOILE_VALUE_MAX - 1).join("")}…`;
}

const isToileKind = (kind: ActivityTargetKind): kind is ToileKind =>
  (TOILE_KINDS as readonly string[]).includes(kind);

/** Anneau et angle d'un emplacement : `début + (rang + 0,5) × 60° / taille de l'anneau`. */
export function toilePlacement(kind: ToileKind, slot: number): { ring: 1 | 2; angle: number } {
  const first = TOILE_RING_SIZES[0];
  const ring = slot < first ? 1 : 2;
  const size = TOILE_RING_SIZES[ring - 1] ?? first;
  const rank = ring === 1 ? slot : slot - first;
  const start = TOILE_KINDS.indexOf(kind) * TOILE_SECTOR_DEG;
  return { ring, angle: start + ((rank + 0.5) * TOILE_SECTOR_DEG) / size };
}

const emptyMore = (): Record<ToileKind, number> => ({
  file: 0,
  command: 0,
  host: 0,
  query: 0,
  tool: 0,
  agent: 0,
});

/** Attribue les emplacements : ceux de `previous` sont conservés, les nouvelles cibles prennent un libre ou évincent. */
function assignSlots(
  state: ActivityState,
  previous: Readonly<Record<string, number>> | undefined,
): Map<string, number> {
  const known = new Map(state.targets.map((t) => [t.key, t]));
  const slots = new Map<string, number>();
  for (const [key, slot] of Object.entries(previous ?? {})) {
    const target = known.get(key);
    if (target === undefined || !isToileKind(target.kind)) continue;
    if (!Number.isInteger(slot) || slot < 0 || slot >= TOILE_SLOTS_PER_KIND) continue;
    slots.set(key, slot);
  }
  for (const kind of TOILE_KINDS) {
    const ofKind = state.targets.filter((t) => t.kind === kind);
    const used = new Set<number>();
    for (const t of ofKind) {
      const slot = slots.get(t.key);
      if (slot === undefined) continue;
      // Deux cibles ne partagent jamais un emplacement (entrée corrompue : la seconde est replacée).
      if (used.has(slot)) slots.delete(t.key);
      else used.add(slot);
    }
    // Les plus anciennes d'abord : à égalité de secteur plein, les plus récentes l'emportent.
    const waiting = ofKind
      .filter((t) => !slots.has(t.key))
      .sort((a, b) => a.lastSeq - b.lastSeq || a.firstSeq - b.firstSeq);
    for (const target of waiting) {
      let free = 0;
      while (free < TOILE_SLOTS_PER_KIND && used.has(free)) free += 1;
      if (free < TOILE_SLOTS_PER_KIND) {
        used.add(free);
        slots.set(target.key, free);
        continue;
      }
      // Secteur plein : la plus ancienne cible non `pending` cède son emplacement, jamais une cible en cours.
      let victim: (typeof ofKind)[number] | undefined;
      for (const t of ofKind) {
        if (!slots.has(t.key) || t.status === "pending") continue;
        if (victim === undefined || t.lastSeq < victim.lastSeq) victim = t;
      }
      // Une cible plus ancienne que la victime ne la déloge pas : pas de va-et-vient d'un appel à l'autre.
      if (victim === undefined || victim.lastSeq >= target.lastSeq) continue;
      const slot = slots.get(victim.key);
      if (slot === undefined) continue;
      slots.delete(victim.key);
      slots.set(target.key, slot);
    }
  }
  return slots;
}

/** Vue bornée de l'activité. `previous` conserve les emplacements déjà attribués. */
export function toileView(state: ActivityState, previous?: Pick<ToileView, "slots">): ToileView {
  const slots = assignSlots(state, previous?.slots);
  const nodes: ToileNode[] = [];
  const more = emptyMore();
  for (const t of state.targets) {
    if (!isToileKind(t.kind)) continue;
    const slot = slots.get(t.key);
    if (slot === undefined) {
      more[t.kind] += 1;
      continue;
    }
    nodes.push({
      key: t.key,
      kind: t.kind,
      value: truncateToile(t.value),
      status: t.status,
      slot,
      ...toilePlacement(t.kind, slot),
      reads: t.reads,
      writes: t.writes,
    });
  }
  nodes.sort(
    (a, b) => TOILE_KINDS.indexOf(a.kind) - TOILE_KINDS.indexOf(b.kind) || a.slot - b.slot,
  );
  const threads = state.actions.slice(-TOILE_MAX_THREADS).map((a) => ({
    toolUseId: a.toolUseId,
    seq: a.seq,
    verb: a.verb,
    phase: a.phase,
    status: a.status,
    targetKey: a.targetKey,
    agentId: a.agentId === null ? null : truncateToile(a.agentId),
  }));
  // Sous-agents : les plus récemment actifs d'abord, plafonnés.
  const byAgent = new Map<string, { last: number; actions: number; pending: number }>();
  for (const a of state.actions) {
    if (a.agentId === null) continue;
    const entry = byAgent.get(a.agentId) ?? { last: 0, actions: 0, pending: 0 };
    entry.last = Math.max(entry.last, a.seq);
    entry.actions += 1;
    if (a.status === "pending") entry.pending += 1;
    byAgent.set(a.agentId, entry);
  }
  const agents = [...byAgent.entries()]
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, TOILE_MAX_AGENTS)
    .map(([id, e]) => ({ id: truncateToile(id), active: e.pending > 0, actions: e.actions }));
  return {
    nodes,
    threads,
    agents,
    more,
    counts: { ...state.counts },
    slots: Object.fromEntries(slots),
  };
}

/** Messages acceptés de la page Toile : liste fermée, aucun champ, aucun ne décide quoi que ce soit. */
export type ToileMessage = { type: "ready" } | { type: "rendered" } | { type: "refresh" };

export function parseToileMessage(raw: unknown): ToileMessage | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (Object.keys(m).length !== 1) return null;
  return m.type === "ready" || m.type === "rendered" || m.type === "refresh"
    ? { type: m.type }
    : null;
}
