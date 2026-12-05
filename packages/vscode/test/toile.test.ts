import { type ActivityState, applyActivity, type EngineEvent, emptyActivity } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import {
  parseToileMessage,
  TOILE_MAX_AGENTS,
  TOILE_MAX_NODES,
  TOILE_MAX_THREADS,
  TOILE_VALUE_MAX,
  toilePlacement,
  toileView,
  truncateToile,
} from "../src/logic/toile.js";

const P = "linux" as const;
let seq = 0;
function ev(e: Record<string, unknown>): EngineEvent {
  seq += 1;
  return {
    id: `e${seq}`,
    seq,
    ts: "t",
    runId: "r",
    parentId: null,
    ...e,
  } as unknown as EngineEvent;
}
const requested = (id: string, tool: string, input: Record<string, unknown>, extra = {}) =>
  ev({ kind: "tool.requested", toolUseId: id, tool, input, ...extra });
const result = (id: string, isError = false) =>
  ev({ kind: "tool.result", toolUseId: id, isError, output: "", truncated: false, bytes: 0 });
const denied = (id: string) =>
  ev({
    kind: "approval.decided",
    toolUseId: id,
    decision: "deny",
    source: "policy",
    reason: { code: "x", params: {} },
  });
const read = (state: ActivityState, id: string, path: string, done = true): ActivityState => {
  const next = applyActivity(state, requested(id, "Read", { file_path: path }), P);
  return done ? applyActivity(next, result(id), P) : next;
};

describe("toileView : plafonds", () => {
  it("vue vide pour un état vide", () => {
    const view = toileView(emptyActivity());
    expect(view.nodes).toEqual([]);
    expect(view.threads).toEqual([]);
    expect(view.agents).toEqual([]);
    expect(view.counts).toEqual({ total: 0, ok: 0, error: 0, denied: 0, pending: 0 });
    expect(view.slots).toEqual({});
  });

  it("8 nœuds par type, 48 au plus, compteurs exacts et « +N » pour le reste", () => {
    let state = emptyActivity();
    for (let i = 0; i < 100; i++) state = read(state, `f${i}`, `/w/file-${i}.txt`);
    for (let i = 0; i < 20; i++)
      state = applyActivity(state, requested(`c${i}`, "Bash", { command: `echo ${i}` }), P);
    const view = toileView(state);
    expect(view.nodes.filter((n) => n.kind === "file")).toHaveLength(8);
    expect(view.nodes.filter((n) => n.kind === "command")).toHaveLength(8);
    expect(view.nodes.length).toBeLessThanOrEqual(TOILE_MAX_NODES);
    expect(view.more.file).toBe(92);
    expect(view.more.command).toBe(12);
    expect(view.counts.total).toBe(120);
    expect(view.counts.ok).toBe(100);
    expect(view.counts.pending).toBe(20);
  });

  it("64 fils au plus : les dernières actions", () => {
    let state = emptyActivity();
    for (let i = 0; i < 100; i++) state = read(state, `f${i}`, `/w/f${i}`);
    const view = toileView(state);
    expect(view.threads).toHaveLength(TOILE_MAX_THREADS);
    expect(view.threads.at(-1)?.toolUseId).toBe("f99");
    expect(view.threads[0]?.toolUseId).toBe("f36");
  });

  it("4 sous-agents au plus, les plus récents d'abord ; actif tant qu'une action est en cours", () => {
    let state = emptyActivity();
    for (let i = 0; i < 6; i++) {
      const id = `x${i}`;
      state = applyActivity(
        state,
        requested(`s${i}`, "Read", { file_path: `/w/s${i}` }, { agentId: id }),
        P,
      );
      if (i !== 5) state = applyActivity(state, result(`s${i}`), P);
    }
    const view = toileView(state);
    expect(view.agents).toHaveLength(TOILE_MAX_AGENTS);
    expect(view.agents.map((a) => a.id)).toEqual(["x5", "x4", "x3", "x2"]);
    expect(view.agents[0]?.active).toBe(true);
    expect(view.agents[1]?.active).toBe(false);
  });
});

describe("toileView : placement", () => {
  it("six secteurs de 60°, slots 0-2 sur l'anneau 1 et 3-7 sur l'anneau 2", () => {
    expect(toilePlacement("file", 0)).toEqual({ ring: 1, angle: 10 });
    expect(toilePlacement("file", 2)).toEqual({ ring: 1, angle: 50 });
    expect(toilePlacement("file", 3)).toEqual({ ring: 2, angle: 6 });
    expect(toilePlacement("file", 7)).toEqual({ ring: 2, angle: 54 });
    expect(toilePlacement("command", 0).angle).toBe(70);
    expect(toilePlacement("agent", 7).angle).toBe(300 + 54);
  });

  it("un nœud déjà placé garde son slot après 100 nouvelles cibles", () => {
    let state = read(emptyActivity(), "first", "/w/first");
    let view = toileView(state);
    const slot = view.slots["file:/w/first"];
    expect(slot).toBe(0);
    for (let i = 0; i < 100; i++) {
      state = applyActivity(state, requested(`c${i}`, "Bash", { command: `echo ${i}` }), P);
      state = applyActivity(state, result(`c${i}`), P);
      const next = toileView(state, view);
      for (const node of next.nodes) {
        const before = view.slots[node.key];
        if (before !== undefined) expect(node.slot).toBe(before);
      }
      view = next;
    }
    expect(view.slots["file:/w/first"]).toBe(slot);
    expect(view.nodes.find((n) => n.key === "file:/w/first")?.slot).toBe(slot);
  });

  it("dans un même secteur, les nœuds conservés gardent leur slot d'un appel à l'autre", () => {
    let state = emptyActivity();
    let view = toileView(state);
    for (let i = 0; i < 100; i++) {
      state = read(state, `f${i}`, `/w/f${i}`);
      const next = toileView(state, view);
      for (const node of next.nodes) {
        const before = view.slots[node.key];
        if (before !== undefined) expect(node.slot).toBe(before);
      }
      const slots = next.nodes.map((n) => n.slot);
      expect(new Set(slots).size).toBe(slots.length);
      view = next;
    }
    // La plus récente est visible, la plus ancienne a cédé sa place.
    expect(view.slots["file:/w/f99"]).toBeDefined();
    expect(view.slots["file:/w/f0"]).toBeUndefined();
  });

  it("l'éviction libère la plus ancienne cible non pending, jamais une cible pending", () => {
    let state = emptyActivity();
    let view = toileView(state);
    // f0 reste en cours ; f1 à f7 sont réglées.
    state = read(state, "f0", "/w/f0", false);
    for (let i = 1; i < 8; i++) state = read(state, `f${i}`, `/w/f${i}`);
    view = toileView(state, view);
    const pendingSlot = view.slots["file:/w/f0"];
    expect(Object.keys(view.slots)).toHaveLength(8);
    for (let i = 8; i < 30; i++) {
      state = read(state, `f${i}`, `/w/f${i}`);
      view = toileView(state, view);
      expect(view.slots["file:/w/f0"]).toBe(pendingSlot);
    }
    expect(view.nodes.find((n) => n.key === "file:/w/f0")?.status).toBe("pending");
  });

  it("secteur plein de cibles pending : la nouvelle est comptée dans « +N », rien n'est délogé", () => {
    let state = emptyActivity();
    for (let i = 0; i < 9; i++) state = read(state, `f${i}`, `/w/f${i}`, false);
    const view = toileView(state);
    expect(view.nodes.filter((n) => n.kind === "file")).toHaveLength(8);
    expect(view.more.file).toBe(1);
    expect(view.slots["file:/w/f8"]).toBeUndefined();
  });

  it("une réinitialisation (run.started) oublie les slots d'avant", () => {
    const state = read(emptyActivity(), "a", "/w/a");
    const view = toileView(state);
    const reset = applyActivity(state, ev({ kind: "run.started", prompt: "p", cwd: "/w" }), P);
    expect(toileView(reset, view).slots).toEqual({});
  });
});

describe("toileView : valeurs et statuts", () => {
  it("coupe les valeurs à 96 caractères, sans casser un point de code", () => {
    const long = "é".repeat(200);
    const state = applyActivity(emptyActivity(), requested("a", "Bash", { command: `${long}` }), P);
    const view = toileView(state);
    const value = view.nodes[0]?.value ?? "";
    expect(Array.from(value)).toHaveLength(TOILE_VALUE_MAX);
    expect(value.endsWith("…")).toBe(true);
    const v2 = truncateToile("😀".repeat(110));
    expect(Array.from(v2)).toHaveLength(TOILE_VALUE_MAX);
    expect(v2).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
    expect(toileView(read(emptyActivity(), "c", "/w/court")).nodes[0]?.value).toBe("/w/court");
  });

  it("denied reste denied après un tool.result", () => {
    let state = applyActivity(emptyActivity(), requested("a", "Bash", { command: "rm x" }), P);
    state = applyActivity(state, denied("a"), P);
    state = applyActivity(state, result("a"), P);
    const view = toileView(state);
    expect(view.nodes[0]?.status).toBe("denied");
    expect(view.threads[0]?.status).toBe("denied");
    expect(view.counts.denied).toBe(1);
    expect(view.counts.ok).toBe(0);
  });

  it("statuts ok, error et pending portés par les nœuds", () => {
    let state = read(emptyActivity(), "a", "/w/a");
    state = applyActivity(state, requested("b", "Read", { file_path: "/w/b" }), P);
    state = applyActivity(state, result("b", true), P);
    state = read(state, "c", "/w/c", false);
    const status = Object.fromEntries(toileView(state).nodes.map((n) => [n.value, n.status]));
    expect(status).toEqual({ "/w/a": "ok", "/w/b": "error", "/w/c": "pending" });
  });
});

describe("parseToileMessage", () => {
  it("n'accepte que ready, rendered et refresh, sans champ en plus", () => {
    for (const type of ["ready", "rendered", "refresh"])
      expect(parseToileMessage({ type })).toEqual({ type });
    expect(parseToileMessage({ type: "ready", extra: 1 })).toBeNull();
    expect(parseToileMessage({ type: "openEvidence" })).toBeNull();
    expect(parseToileMessage({ type: "approve", toolUseId: "x", choice: "allow" })).toBeNull();
    expect(parseToileMessage(null)).toBeNull();
    expect(parseToileMessage([])).toBeNull();
    expect(parseToileMessage("ready")).toBeNull();
  });
});
