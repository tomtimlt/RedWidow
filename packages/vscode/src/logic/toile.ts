import type {
  ActivityCounts,
  ActivityState,
  ActivityStatus,
  ActivityTargetKind,
  ActivityVerb,
} from "@redwidow/core";

/**
 * Projection de l'activité du moteur (ADR 0054) en un graphe d'information en colonnes (façon Maltego), borné et stable, pour la page « Toile ».
 * Pure et sans effet : l'hôte calcule, la page affiche. Les valeurs viennent d'événements déjà masqués.
 */

/** Types de cible, dans l'ordre d'affichage (légende, tri). */
export const TOILE_KINDS = [
  "file",
  "command",
  "host",
  "query",
  "tool",
  "agent",
] as const satisfies readonly ActivityTargetKind[];
export type ToileKind = (typeof TOILE_KINDS)[number];

/** Cibles visibles par type : 8. */
export const TOILE_SLOTS_PER_KIND = 8;
/** Cibles au plus : 8 par type. */
export const TOILE_MAX_NODES = TOILE_SLOTS_PER_KIND * TOILE_KINDS.length;
/** Détails distincts affichés par cible ; au-delà, une entité « +N ». */
export const TOILE_DETAILS_PER_TARGET = 6;
/** Sous-agents affichés au plus. */
export const TOILE_MAX_AGENTS = 4;
/** Longueur maximale d'une valeur affichée (caractères). */
export const TOILE_VALUE_MAX = 96;
/** Écart vertical entre deux détails, en lignes. */
export const TOILE_DETAIL_PITCH = 0.9;
/** Rangée → position verticale, du centre vers l'extérieur : 0, +1, −1, +2, −2… */
const offsetOf = (n: number): number => (n === 0 ? 0 : (n % 2 === 1 ? 1 : -1) * Math.ceil(n / 2));
/** Rangées au plus par colonne (garde-fou sur des `rows` reçus). */
const MAX_ROW = 255;

/** Colonne : 0 racine, 1 sous-agents, 2 cibles, 3 détails. */
export type ToileColumn = 0 | 1 | 2 | 3;
export type ToileEntityKind = "root" | "agent" | ToileKind | "detail" | "more";

export interface ToileEntity {
  /** Identifiant stable : `root`, `agent:<id>`, clé de cible, `detail:<cible>|<détail>`, `more:<…>`. */
  id: string;
  col: ToileColumn;
  kind: ToileEntityKind;
  /** Texte affiché (valeur de la cible, détail, identifiant du sous-agent) ; vide pour la racine. */
  value: string;
  /** `null` : pas de statut (racine, sous-agent au repos). */
  status: ActivityStatus | null;
  /** Rangée dans la colonne (colonnes 0 à 2), fixée à l'arrivée : l'entité ne bouge plus. Sans objet pour un détail. */
  row: number;
  /** Position verticale, en lignes (1 = une rangée de cibles) : 0 au centre, rangées du centre vers l'extérieur. */
  y: number;
  /** Détail ou « +N » de détails : la cible dont il dépend ; `null` sinon. */
  parent: string | null;
  /** Entité « +N » : nombre d'éléments masqués ; 0 sinon. */
  count: number;
  /** Entité « +N » : ce qu'elle regroupe (type de cible, ou `detail`) ; `null` sinon. */
  of: ToileKind | "detail" | null;
}

export interface ToileLink {
  /** `de>vers` */
  id: string;
  from: string;
  to: string;
  /** Verbe affiché au milieu du lien (racine ou agent vers cible) ; `null` pour les autres liens. */
  verb: ActivityVerb | null;
  /** Statut de l'action : en cours dès qu'une est en cours, sinon la dernière. `null` : lien de structure. */
  status: ActivityStatus | null;
}

export interface ToileView {
  entities: ToileEntity[];
  links: ToileLink[];
  /** Exacts au-delà des plafonds. */
  counts: ActivityCounts;
  /** Clé de cible → emplacement (0 à 7) dans son type, repassée en `previous` à l'appel suivant. */
  slots: Record<string, number>;
  /** Identifiant d'entité → rangée, repassée en `previous` : une entité placée ne bouge plus. */
  rows: Record<string, number>;
  /** Détail → position verticale, repassée en `previous` : un détail placé ne bouge que si son bloc doit descendre. */
  ys: Record<string, number>;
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

/**
 * Rangées d'une colonne : celles de `previous` sont conservées (une entité placée ne bouge plus), les nouvelles
 * prennent la plus petite rangée libre, dans l'ordre d'arrivée.
 */
function assignRows(
  ids: readonly string[],
  previous: Readonly<Record<string, number>> | undefined,
  rows: Map<string, number>,
): void {
  const used = new Set<number>();
  const waiting: string[] = [];
  for (const id of ids) {
    const row = previous?.[id];
    if (
      row !== undefined &&
      Number.isInteger(row) &&
      row >= 0 &&
      row <= MAX_ROW &&
      !used.has(row)
    ) {
      used.add(row);
      rows.set(id, row);
    } else waiting.push(id);
  }
  for (const id of waiting) {
    let free = 0;
    while (used.has(free)) free += 1;
    used.add(free);
    rows.set(id, free);
  }
}

/** Vue bornée de l'activité. `previous` conserve emplacements et rangées déjà attribués. */
export function toileView(
  state: ActivityState,
  previous?: Partial<Pick<ToileView, "slots" | "rows" | "ys">>,
): ToileView {
  const slots = assignSlots(state, previous?.slots);
  type Draft = Omit<ToileEntity, "row" | "y" | "parent"> & { parent?: string };
  const drafts: Draft[] = [
    { id: "root", col: 0, kind: "root", value: "", status: null, count: 0, of: null },
  ];
  // Sous-agents : les plus récemment actifs d'abord pour le plafond, puis ordre d'arrivée pour les rangées.
  const byAgent = new Map<string, { first: number; last: number; pending: number }>();
  for (const a of state.actions) {
    if (a.agentId === null) continue;
    const entry = byAgent.get(a.agentId) ?? { first: a.seq, last: 0, pending: 0 };
    entry.last = Math.max(entry.last, a.seq);
    if (a.status === "pending") entry.pending += 1;
    byAgent.set(a.agentId, entry);
  }
  const agentIds = new Map<string, string>();
  const agents = [...byAgent.entries()]
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, TOILE_MAX_AGENTS)
    .sort((a, b) => a[1].first - b[1].first);
  for (const [raw, e] of agents) {
    const id = `agent:${truncateToile(raw)}`;
    agentIds.set(raw, id);
    drafts.push({
      id,
      col: 1,
      kind: "agent",
      value: truncateToile(raw),
      status: e.pending > 0 ? "pending" : null,
      count: 0,
      of: null,
    });
  }
  // Cibles : par ordre d'arrivée.
  const visible = new Map<string, ToileKind>();
  const hidden = new Map<ToileKind, number>();
  const targets = [...state.targets].sort((a, b) => a.firstSeq - b.firstSeq);
  for (const t of targets) {
    if (!isToileKind(t.kind)) continue;
    if (!slots.has(t.key)) {
      hidden.set(t.kind, (hidden.get(t.kind) ?? 0) + 1);
      continue;
    }
    visible.set(t.key, t.kind);
    drafts.push({
      id: t.key,
      col: 2,
      kind: t.kind,
      value: truncateToile(t.value),
      status: t.status,
      count: 0,
      of: null,
    });
  }
  for (const kind of TOILE_KINDS) {
    const count = hidden.get(kind) ?? 0;
    if (count > 0)
      drafts.push({
        id: `more:${kind}`,
        col: 2,
        kind: "more",
        value: "",
        status: null,
        count,
        of: kind,
      });
  }
  // Détails distincts de la cible, par cible : les déjà placés d'abord, puis l'ordre d'arrivée, six au plus.
  const details = new Map<string, Map<string, { value: string; status: ActivityStatus }>>();
  for (const a of state.actions) {
    if (a.detail === null || !visible.has(a.targetKey)) continue;
    const value = truncateToile(a.detail);
    if (value === truncateToile(a.target.value)) continue;
    const ofTarget = details.get(a.targetKey) ?? new Map();
    ofTarget.set(`detail:${a.targetKey}|${value}`, { value, status: a.status });
    details.set(a.targetKey, ofTarget);
  }
  const shownDetail = new Set<string>();
  for (const [key, ofTarget] of details) {
    const ids = [...ofTarget.keys()];
    const kept = [
      ...ids.filter((id) => previous?.rows?.[id] !== undefined),
      ...ids.filter((id) => previous?.rows?.[id] === undefined),
    ].slice(0, TOILE_DETAILS_PER_TARGET);
    const keptSet = new Set(kept);
    for (const id of ids) {
      if (!keptSet.has(id)) continue;
      const d = ofTarget.get(id);
      if (d === undefined) continue;
      shownDetail.add(id);
      drafts.push({
        id,
        col: 3,
        kind: "detail",
        value: d.value,
        status: d.status,
        count: 0,
        of: null,
        parent: key,
      });
    }
    const extra = ids.length - kept.length;
    if (extra > 0)
      drafts.push({
        id: `more:${key}`,
        col: 3,
        kind: "more",
        value: "",
        status: null,
        count: extra,
        of: "detail",
        parent: key,
      });
  }
  const rows = new Map<string, number>();
  for (const col of [0, 1, 2] as const)
    assignRows(
      drafts.filter((d) => d.col === col).map((d) => d.id),
      previous?.rows,
      rows,
    );
  const yOf = new Map<string, number>();
  for (const d of drafts) {
    if (d.col === 3) continue;
    // Les sous-agents laissent la rangée centrale libre : les liens racine → cible la traversent sans toucher une tuile.
    yOf.set(d.id, offsetOf((rows.get(d.id) ?? 0) + (d.col === 1 ? 1 : 0)));
  }
  // Détails : un bloc par cible, dans l'ordre vertical des cibles, centré sur elle autant que possible.
  const blocks = new Map<string, Draft[]>();
  for (const d of drafts) {
    if (d.col !== 3 || d.parent === undefined) continue;
    blocks.set(d.parent, [...(blocks.get(d.parent) ?? []), d]);
  }
  const validY = (v: number | undefined): v is number =>
    v !== undefined && Number.isFinite(v) && Math.abs(v) <= 400;
  const ys = new Map<string, number>();
  let floor = Number.NEGATIVE_INFINITY;
  const parents = [...blocks.keys()].sort((a, b) => (yOf.get(a) ?? 0) - (yOf.get(b) ?? 0));
  for (const parent of parents) {
    const members = blocks.get(parent) ?? [];
    const old = members.filter((m) => validY(previous?.ys?.[m.id]));
    const fresh = members.filter((m) => !validY(previous?.ys?.[m.id]));
    // Un bloc déjà placé ne bouge que si le bloc au-dessus le force à descendre.
    const oldYs = old.map((m) => previous?.ys?.[m.id] ?? 0);
    const shift = old.length > 0 ? Math.max(0, floor - Math.min(...oldYs)) : 0;
    for (const [i, m] of old.entries()) ys.set(m.id, (oldYs[i] ?? 0) + shift);
    const last = old.length > 0 ? Math.max(...oldYs) + shift : null;
    const start =
      last !== null
        ? last + TOILE_DETAIL_PITCH
        : Math.max(floor, (yOf.get(parent) ?? 0) - ((fresh.length - 1) * TOILE_DETAIL_PITCH) / 2);
    for (const [i, m] of fresh.entries()) ys.set(m.id, start + i * TOILE_DETAIL_PITCH);
    for (const m of members) floor = Math.max(floor, (ys.get(m.id) ?? 0) + TOILE_DETAIL_PITCH);
  }
  const entities = drafts
    .map((d) => ({
      ...d,
      row: rows.get(d.id) ?? 0,
      y: d.col === 3 ? (ys.get(d.id) ?? 0) : (yOf.get(d.id) ?? 0),
      parent: d.parent ?? null,
    }))
    .sort((a, b) => a.col - b.col || a.y - b.y);
  // Liens : un par couple (origine, cible) ; l'action la plus récente donne le verbe, une action en cours l'emporte.
  const links = new Map<string, ToileLink>();
  const bump = (
    id: string,
    from: string,
    to: string,
    verb: ActivityVerb | null,
    status: ActivityStatus | null,
  ) => {
    const old = links.get(id);
    links.set(id, {
      id,
      from,
      to,
      verb,
      status: old?.status === "pending" && status !== "pending" ? "pending" : status,
    });
  };
  for (const [, id] of agentIds) bump(`root>${id}`, "root", id, null, null);
  const pendingNow = new Map<string, number>();
  for (const a of state.actions) {
    if (!visible.has(a.targetKey)) continue;
    const from = (a.agentId !== null && agentIds.get(a.agentId)) || "root";
    const id = `${from}>${a.targetKey}`;
    const count = (pendingNow.get(id) ?? 0) + (a.status === "pending" ? 1 : 0);
    pendingNow.set(id, count);
    links.set(id, {
      id,
      from,
      to: a.targetKey,
      verb: a.verb,
      status: count > 0 ? "pending" : a.status,
    });
  }
  for (const [key, ofTarget] of details) {
    for (const [id, d] of ofTarget) {
      if (shownDetail.has(id)) bump(`${key}>${id}`, key, id, null, d.status);
    }
    if (entities.some((e) => e.id === `more:${key}`))
      bump(`${key}>more:${key}`, key, `more:${key}`, null, null);
  }
  return {
    entities,
    links: [...links.values()],
    counts: { ...state.counts },
    slots: Object.fromEntries(slots),
    rows: Object.fromEntries(rows),
    ys: Object.fromEntries(ys),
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
