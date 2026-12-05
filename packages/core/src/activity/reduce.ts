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

/** Passe une action de `pending` à `to` : copie superficielle, compteurs et nœud cible mis à jour. */
function settle(
  state: ActivityState,
  index: number,
  to: Exclude<ActivityStatus, "pending">,
): ActivityState {
  const current = state.actions[index];
  if (current === undefined || current.status === "denied") return state;
  if (current.status === to) return state;
  const counts = { ...state.counts };
  counts[current.status] -= 1;
  counts[to] += 1;
  const actions = state.actions.slice();
  actions[index] = { ...current, status: to };
  const targets = state.targets.map((t) =>
    t.key === current.targetKey ? { ...t, status: to } : t,
  );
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
      const { verb, target, detail } = classifyTool(event.tool, event.input, platform);
      const key = `${target.kind}:${target.value}`;
      const known = state.targets.find((t) => t.key === key);
      const phase = phaseOf(verb, (known?.writes ?? 0) > 0);
      const action: ActivityAction = {
        toolUseId: event.toolUseId,
        seq: event.seq,
        verb,
        target,
        detail,
        phase,
        status: "pending",
        agentId: event.agentId ?? null,
        targetKey: key,
      };
      const node: ActivityTargetNode = {
        key,
        kind: target.kind,
        value: target.value,
        firstSeq: known?.firstSeq ?? event.seq,
        lastSeq: event.seq,
        reads:
          (known?.reads ?? 0) + (verb === "read" || verb === "search" || verb === "fetch" ? 1 : 0),
        writes: (known?.writes ?? 0) + (verb === "write" ? 1 : 0),
        status: "pending",
      };
      const targets =
        known === undefined
          ? [...state.targets, node]
          : state.targets.map((t) => (t === known ? node : t));
      const all = [...state.actions, action];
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
      const index = state.actions.findIndex((a) => a.toolUseId === event.toolUseId);
      return index < 0 ? state : settle(state, index, "denied");
    }
    case "tool.result": {
      const index = state.actions.findIndex((a) => a.toolUseId === event.toolUseId);
      return index < 0 ? state : settle(state, index, event.isError ? "error" : "ok");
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
