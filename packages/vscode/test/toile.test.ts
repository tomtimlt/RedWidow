import { type ActivityState, applyActivity, type EngineEvent, emptyActivity } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import {
  parseToileMessage,
  TOILE_DETAIL_PITCH,
  TOILE_DETAILS_PER_TARGET,
  TOILE_MAX_AGENTS,
  TOILE_MAX_NODES,
  TOILE_VALUE_MAX,
  type ToileView,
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

const put = (state: ActivityState, id: string, n: number, done = true, extra = {}) => {
  const next = applyActivity(
    state,
    requested(id, "Bash", { command: `curl -X PUT https://shop.local/api/products/${n}` }, extra),
    P,
  );
  return done ? applyActivity(next, result(id), P) : next;
};
const ent = (view: ToileView, id: string) => view.entities.find((e) => e.id === id);
const inCol = (view: ToileView, col: number) => view.entities.filter((e) => e.col === col);

describe("toileView : graphe en colonnes", () => {
  it("vue réduite à la racine pour un état vide", () => {
    const view = toileView(emptyActivity());
    expect(view.entities.map((e) => [e.id, e.col, e.kind])).toEqual([["root", 0, "root"]]);
    expect(view.links).toEqual([]);
    expect(view.counts).toEqual({ total: 0, ok: 0, error: 0, denied: 0, pending: 0 });
    expect(view.slots).toEqual({});
  });

  it("racine, cibles et détails dans les bonnes colonnes, liens racine → cible → détail", () => {
    let state = read(emptyActivity(), "a", "/w/a.txt");
    state = put(state, "p1", 1);
    state = put(state, "p2", 2, false);
    const view = toileView(state);
    expect(ent(view, "file:/w/a.txt")?.col).toBe(2);
    expect(ent(view, "host:shop.local")?.col).toBe(2);
    expect(inCol(view, 3).map((e) => e.value)).toEqual([
      "PUT /api/products/1",
      "PUT /api/products/2",
    ]);
    const root = view.links.find((l) => l.id === "root>host:shop.local");
    expect(root).toMatchObject({ verb: "fetch", status: "pending" });
    const detail = view.links.find((l) => l.to.startsWith("detail:"));
    expect(detail?.verb).toBeNull();
    expect(detail?.from).toBe("host:shop.local");
  });

  it("une action de sous-agent part de son entité, celle de l'agent principal de la racine", () => {
    let state = read(emptyActivity(), "m", "/w/main");
    state = applyActivity(
      state,
      requested("s", "Read", { file_path: "/w/sub" }, { agentId: "ag1" }),
      P,
    );
    const view = toileView(state);
    expect(ent(view, "agent:ag1")).toMatchObject({ col: 1, status: "pending" });
    const ids = view.links.map((l) => l.id);
    expect(ids).toContain("root>file:/w/main");
    expect(ids).toContain("agent:ag1>file:/w/sub");
    expect(ids).toContain("root>agent:ag1");
  });

  it("8 cibles par type, 48 au plus, compteurs exacts et entité « +N » pour le reste", () => {
    let state = emptyActivity();
    for (let i = 0; i < 100; i++) state = read(state, `f${i}`, `/w/file-${i}.txt`);
    for (let i = 0; i < 20; i++)
      state = applyActivity(state, requested(`c${i}`, "Bash", { command: `echo ${i}` }), P);
    const view = toileView(state);
    const targets = inCol(view, 2).filter((e) => e.kind !== "more");
    expect(targets.filter((e) => e.kind === "file")).toHaveLength(8);
    expect(targets.filter((e) => e.kind === "command")).toHaveLength(8);
    expect(targets.length).toBeLessThanOrEqual(TOILE_MAX_NODES);
    expect(ent(view, "more:file")?.count).toBe(92);
    expect(ent(view, "more:command")?.count).toBe(12);
    expect(view.counts).toMatchObject({ total: 120, ok: 100, pending: 20 });
  });

  it("6 détails par cible, le reste dans « +N », liens vers les seuls détails affichés", () => {
    let state = emptyActivity();
    for (let i = 0; i < 10; i++) state = put(state, `p${i}`, i);
    const view = toileView(state);
    expect(inCol(view, 3).filter((e) => e.kind === "detail")).toHaveLength(
      TOILE_DETAILS_PER_TARGET,
    );
    expect(ent(view, "more:host:shop.local")).toMatchObject({ col: 3, count: 4, of: "detail" });
    for (const l of view.links) {
      expect(ent(view, l.from)).toBeDefined();
      expect(ent(view, l.to)).toBeDefined();
    }
  });

  it("pas de détail quand il se confond avec la cible", () => {
    const state = read(emptyActivity(), "a", "/w/a");
    expect(inCol(toileView(state), 3)).toEqual([]);
  });

  it("4 sous-agents au plus, actif tant qu'une action est en cours", () => {
    let state = emptyActivity();
    for (let i = 0; i < 6; i++) {
      state = applyActivity(
        state,
        requested(`s${i}`, "Read", { file_path: `/w/s${i}` }, { agentId: `x${i}` }),
        P,
      );
      if (i !== 5) state = applyActivity(state, result(`s${i}`), P);
    }
    const agents = inCol(toileView(state), 1);
    expect(agents).toHaveLength(TOILE_MAX_AGENTS);
    expect(agents.map((a) => a.value).sort()).toEqual(["x2", "x3", "x4", "x5"]);
    expect(agents.find((a) => a.value === "x5")?.status).toBe("pending");
    expect(agents.find((a) => a.value === "x4")?.status).toBeNull();
  });
});

describe("toileView : stabilité", () => {
  it("une entité placée ne change jamais de rangée, un détail ne bouge que vers le bas", () => {
    let state = emptyActivity();
    let view = toileView(state);
    for (let i = 0; i < 60; i++) {
      state = i % 3 === 0 ? put(state, `p${i}`, i) : read(state, `f${i}`, `/w/f${i}`);
      const next = toileView(state, view);
      for (const e of next.entities) {
        const before = view.rows[e.id];
        if (before !== undefined) expect(e.row).toBe(before);
        const y = view.ys[e.id];
        if (y !== undefined) expect(e.y).toBeGreaterThanOrEqual(y);
      }
      for (const col of [0, 1, 2]) {
        const rows = inCol(next, col).map((e) => e.row);
        expect(new Set(rows).size).toBe(rows.length);
      }
      view = next;
    }
  });

  it("les détails sont groupés par cible, dans l'ordre vertical des cibles, sans chevauchement", () => {
    let state = emptyActivity();
    let view = toileView(state);
    const hosts = ["a.local", "b.local", "c.local"];
    for (let i = 0; i < 12; i++) {
      const host = hosts[i % 3];
      state = applyActivity(
        state,
        requested(`h${i}`, "Bash", { command: `curl -X PUT https://${host}/api/x/${i}` }),
        P,
      );
      view = toileView(state, view);
      const details = inCol(view, 3);
      const sorted = [...details].sort((a, b) => a.y - b.y);
      for (let k = 1; k < sorted.length; k++)
        expect((sorted[k]?.y ?? 0) - (sorted[k - 1]?.y ?? 0)).toBeGreaterThanOrEqual(
          TOILE_DETAIL_PITCH - 1e-9,
        );
      // Blocs contigus : l'ordre des parents suit l'ordre vertical des cibles.
      const parents = sorted.map((d) => d.parent);
      const seen: (string | null)[] = [];
      for (const p of parents) if (seen.at(-1) !== p) seen.push(p);
      expect(new Set(seen).size).toBe(seen.length);
      const parentY = seen.map((p) => ent(view, p ?? "")?.y ?? 0);
      expect(parentY).toEqual([...parentY].sort((a, b) => a - b));
    }
  });

  it("un bloc de détails est centré sur sa cible tant que la place est libre", () => {
    const state = put(put(put(emptyActivity(), "p1", 1), "p2", 2), "p3", 3);
    const view = toileView(state);
    const target = ent(view, "host:shop.local");
    const ys = inCol(view, 3).map((d) => d.y);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(target?.y ?? 99);
  });

  it("un nœud déjà placé garde son emplacement après 100 nouvelles cibles", () => {
    let state = read(emptyActivity(), "first", "/w/first");
    let view = toileView(state);
    const slot = view.slots["file:/w/first"];
    expect(slot).toBe(0);
    for (let i = 0; i < 100; i++) {
      state = applyActivity(state, requested(`c${i}`, "Bash", { command: `echo ${i}` }), P);
      state = applyActivity(state, result(`c${i}`), P);
      view = toileView(state, view);
    }
    expect(view.slots["file:/w/first"]).toBe(slot);
    expect(ent(view, "file:/w/first")).toBeDefined();
  });

  it("l'éviction libère la plus ancienne cible non en cours, jamais une cible en cours", () => {
    let state = read(emptyActivity(), "f0", "/w/f0", false);
    let view = toileView(state);
    for (let i = 1; i < 30; i++) {
      state = read(state, `f${i}`, `/w/f${i}`);
      view = toileView(state, view);
      expect(ent(view, "file:/w/f0")?.status).toBe("pending");
    }
    expect(ent(view, "file:/w/f29")).toBeDefined();
    expect(ent(view, "file:/w/f1")).toBeUndefined();
  });

  it("secteur plein de cibles en cours : la nouvelle est comptée dans « +N »", () => {
    let state = emptyActivity();
    for (let i = 0; i < 9; i++) state = read(state, `f${i}`, `/w/f${i}`, false);
    const view = toileView(state);
    expect(inCol(view, 2).filter((e) => e.kind === "file")).toHaveLength(8);
    expect(ent(view, "more:file")?.count).toBe(1);
  });

  it("des rangées reçues invalides sont ignorées", () => {
    const state = read(emptyActivity(), "a", "/w/a");
    const view = toileView(state, { rows: { root: -3, "file:/w/a": 1.5 } });
    expect(ent(view, "root")?.row).toBe(0);
    expect(ent(view, "file:/w/a")?.row).toBe(0);
  });

  it("une réinitialisation (run.started) oublie les emplacements d'avant", () => {
    const state = read(emptyActivity(), "a", "/w/a");
    const view = toileView(state);
    const reset = applyActivity(state, ev({ kind: "run.started", prompt: "p", cwd: "/w" }), P);
    const next = toileView(reset, view);
    expect(next.slots).toEqual({});
    expect(next.entities).toHaveLength(1);
  });
});

describe("toileView : valeurs et statuts", () => {
  it("coupe les valeurs à 96 caractères, sans casser un point de code", () => {
    const long = "é".repeat(200);
    const state = applyActivity(emptyActivity(), requested("a", "Bash", { command: `${long}` }), P);
    const value = inCol(toileView(state), 2)[0]?.value ?? "";
    expect(Array.from(value)).toHaveLength(TOILE_VALUE_MAX);
    expect(value.endsWith("…")).toBe(true);
    const v2 = truncateToile("😀".repeat(110));
    expect(Array.from(v2)).toHaveLength(TOILE_VALUE_MAX);
    expect(v2).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });

  it("le refus est conservé après un tool.result, sur la cible comme sur le lien", () => {
    let state = applyActivity(emptyActivity(), requested("a", "Bash", { command: "rm x" }), P);
    state = applyActivity(state, denied("a"), P);
    state = applyActivity(state, result("a"), P);
    const view = toileView(state);
    expect(inCol(view, 2)[0]?.status).toBe("denied");
    expect(view.links[0]?.status).toBe("denied");
    expect(view.counts).toMatchObject({ denied: 1, ok: 0 });
  });

  it("statuts ok, error et pending portés par les cibles", () => {
    let state = read(emptyActivity(), "a", "/w/a");
    state = applyActivity(state, requested("b", "Read", { file_path: "/w/b" }), P);
    state = applyActivity(state, result("b", true), P);
    state = read(state, "c", "/w/c", false);
    const status = Object.fromEntries(inCol(toileView(state), 2).map((n) => [n.value, n.status]));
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
