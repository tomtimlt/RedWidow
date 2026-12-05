import type { EngineEvent } from "../events.js";
import {
  type ActivityTarget,
  type ActivityTargetKind,
  type ActivityVerb,
  classifyTool,
} from "./classify.js";

export type ActivityStatus = "pending" | "ok" | "error" | "denied";
export type ActivityPhase = "recon" | "action" | "verify" | "other";

export interface ActivityAction {
  toolUseId: string;
  seq: number;
  verb: ActivityVerb;
  target: ActivityTarget;
  /** Précision de l'action (ex. `PUT /api/x`), `null` si absente. */
  detail: string | null;
  phase: ActivityPhase;
  status: ActivityStatus;
  agentId: string | null;
  /** `kind:value` de la cible, clé de `ActivityTargetNode`. */
  targetKey: string;
  /** Action supplémentaire d'un appel multi-hôtes (ADR 0055) : exclue des compteurs. */
  secondary?: boolean;
}

export interface ActivityTargetNode {
  key: string;
  kind: ActivityTargetKind;
  value: string;
  firstSeq: number;
  lastSeq: number;
  reads: number;
  writes: number;
  /** Statut de la dernière action sur cette cible. */
  status: ActivityStatus;
}

export interface ActivityCounts {
  total: number;
  ok: number;
  error: number;
  denied: number;
  pending: number;
}

export interface ActivityState {
  actions: ActivityAction[];
  targets: ActivityTargetNode[];
  counts: ActivityCounts;
}

/** Nombre maximal d'actions conservées (les plus anciennes sont abandonnées, compteurs inchangés). */
export const ACTIVITY_MAX_ACTIONS = 2000;

export function emptyActivity(): ActivityState {
  return { actions: [], targets: [], counts: { total: 0, ok: 0, error: 0, denied: 0, pending: 0 } };
}

function phaseOf(verb: ActivityVerb, targetWritten: boolean): ActivityPhase {
  if (verb === "write" || verb === "execute" || verb === "delegate") return "action";
  if (verb === "other") return "other";
  return targetWritten ? "verify" : "recon";
}

/**
 * Passe un appel d'outil de `pending` à `to` : toutes ses actions (principale et secondaires) et
 * leurs nœuds cibles suivent ; les compteurs ne bougent qu'une fois, d'après l'action principale.
 */
function settle(
  state: ActivityState,
  toolUseId: string,
  to: Exclude<ActivityStatus, "pending">,
): ActivityState {
  const primary = state.actions.find((a) => a.toolUseId === toolUseId && a.secondary !== true);
  const any = primary ?? state.actions.find((a) => a.toolUseId === toolUseId);
  if (any === undefined || any.status === "denied" || any.status === to) return state;
  const counts = { ...state.counts };
  if (primary !== undefined) {
    counts[primary.status] -= 1;
    counts[to] += 1;
  }
  const keys = new Set<string>();
  const actions = state.actions.map((a) => {
    if (a.toolUseId !== toolUseId) return a;
    keys.add(a.targetKey);
    return { ...a, status: to };
  });
  const targets = state.targets.map((t) => (keys.has(t.key) ? { ...t, status: to } : t));
  return { actions, targets, counts };
}

/** Intègre un événement. Déterministe ; renvoie la même référence si rien ne change. */
export function applyActivity(
  state: ActivityState,
  event: EngineEvent,
  platform: NodeJS.Platform,
): ActivityState {
  switch (event.kind) {
    case "run.started":
      return emptyActivity();
    case "tool.requested": {
      if (state.actions.some((a) => a.toolUseId === event.toolUseId)) return state;
      const { verb, target, detail, more } = classifyTool(event.tool, event.input, platform);
      let targets = state.targets;
      const added: ActivityAction[] = [];
      [target, ...(more ?? [])].forEach((t, i) => {
        const key = `${t.kind}:${t.value}`;
        const known = targets.find((n) => n.key === key);
        const action: ActivityAction = {
          toolUseId: event.toolUseId,
          seq: event.seq,
          verb,
          target: t,
          detail,
          phase: phaseOf(verb, (known?.writes ?? 0) > 0),
          status: "pending",
          agentId: event.agentId ?? null,
          targetKey: key,
          ...(i > 0 ? { secondary: true } : {}),
        };
        const node: ActivityTargetNode = {
          key,
          kind: t.kind,
          value: t.value,
          firstSeq: known?.firstSeq ?? event.seq,
          lastSeq: event.seq,
          reads:
            (known?.reads ?? 0) +
            (verb === "read" || verb === "search" || verb === "fetch" ? 1 : 0),
          writes: (known?.writes ?? 0) + (verb === "write" ? 1 : 0),
          status: "pending",
        };
        targets =
          known === undefined ? [...targets, node] : targets.map((n) => (n === known ? node : n));
        added.push(action);
      });
      const all = [...state.actions, ...added];
      return {
        actions:
          all.length > ACTIVITY_MAX_ACTIONS ? all.slice(all.length - ACTIVITY_MAX_ACTIONS) : all,
        targets,
        counts: {
          ...state.counts,
          total: state.counts.total + 1,
          pending: state.counts.pending + 1,
        },
      };
    }
    case "approval.decided": {
      if (event.decision !== "deny") return state;
      return settle(state, event.toolUseId, "denied");
    }
    case "tool.result": {
      return settle(state, event.toolUseId, event.isError ? "error" : "ok");
    }
    default:
      return state;
  }
}

/** Rejoue une suite d'événements (dans l'ordre fourni) depuis l'état vide. */
export function foldActivity(
  events: Iterable<EngineEvent>,
  platform: NodeJS.Platform,
): ActivityState {
  let state = emptyActivity();
  for (const event of events) state = applyActivity(state, event, platform);
  return state;
}
