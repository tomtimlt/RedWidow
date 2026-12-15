import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendNode,
  CodedError,
  type ExplorationNodeInput,
  GRAPH_CONTENT_MAX,
  GRAPH_EVIDENCE_MAX,
  GRAPH_FILE,
  GRAPH_FILE_MAX_BYTES,
  GRAPH_NODES_MAX,
  GRAPH_PARENTS_MAX,
  GRAPH_TITLE_MAX,
  isGraphNodeId,
  readGraph,
  updateStatus,
} from "../src/index.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "rw-graph-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const objective = (): ExplorationNodeInput => ({
  type: "objective",
  title: "Objectif",
  content: "Trouver",
  parents: [],
});
const hypothesis = (parents: string[] = ["n1"]): ExplorationNodeInput => ({
  type: "hypothesis",
  title: "H",
  content: "c",
  parents,
});
const codeOf = async (promise: Promise<unknown>): Promise<string | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => (error instanceof CodedError ? error.code : "autre"),
  );

describe("graphe d'exploration : ajout", () => {
  it("attribue id et seq, statuts par défaut, 0o600", async () => {
    const root = await appendNode(dir, objective());
    expect(root).toMatchObject({ id: "n1", seq: 1, type: "objective", parents: [] });
    expect(root.status).toBeUndefined();
    const h = await appendNode(dir, hypothesis());
    expect(h).toMatchObject({ id: "n2", seq: 2, status: "open", evidence: [] });
    const f = await appendNode(dir, { ...hypothesis(["n2", "n2"]), type: "finding" });
    expect(f).toMatchObject({ id: "n3", status: "hypothesis", parents: ["n2"] });
    const fact = await appendNode(dir, {
      ...hypothesis(["n1", "n2"]),
      type: "fact",
      evidence: ["e1"],
    });
    expect(fact.status).toBeUndefined();
    expect(statSync(join(dir, GRAPH_FILE)).mode & 0o777).toBe(0o600);
    const graph = await readGraph(dir);
    expect(graph.truncated).toBe(false);
    expect(graph.nodes.map((n) => n.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });

  it("refuse les bornes dépassées", async () => {
    await appendNode(dir, objective());
    const bad: Partial<ExplorationNodeInput>[] = [
      { title: "x".repeat(GRAPH_TITLE_MAX + 1) },
      { title: "  " },
      { title: "a\nb" },
      { content: "x".repeat(GRAPH_CONTENT_MAX + 1) },
      { content: "a\u0000b" },
      { parents: [] },
      { parents: Array.from({ length: GRAPH_PARENTS_MAX + 1 }, () => "n1") },
      { evidence: Array.from({ length: GRAPH_EVIDENCE_MAX + 1 }, () => "e") },
      { evidence: ["x".repeat(201)] },
      { evidence: [""] },
    ];
    for (const patch of bad)
      expect(await codeOf(appendNode(dir, { ...hypothesis(), ...patch }))).toBe(
        "task.graphInvalid",
      );
    expect((await readGraph(dir)).nodes).toHaveLength(1);
  });

  it("refuse un identifiant de parent mal formé ou inconnu", async () => {
    await appendNode(dir, objective());
    expect(await codeOf(appendNode(dir, hypothesis(["../etc"])))).toBe("task.graphInvalid");
    expect(await codeOf(appendNode(dir, hypothesis(["n9"])))).toBe("task.graphParentUnknown");
    expect(isGraphNodeId("n12")).toBe(true);
    expect(isGraphNodeId("n0")).toBe(false);
    expect(isGraphNodeId("x1")).toBe(false);
  });

  it("refuse un deuxième objectif et un objectif non premier", async () => {
    expect(await codeOf(appendNode(dir, hypothesis()))).toBe("task.graphParentUnknown");
    await appendNode(dir, objective());
    expect(await codeOf(appendNode(dir, objective()))).toBe("task.graphObjective");
    const other = mkdtempSync(join(tmpdir(), "rw-graph-"));
    try {
      expect(await codeOf(appendNode(other, { ...objective(), parents: ["n1"] }))).toBe(
        "task.graphObjective",
      );
      await appendNode(other, objective());
      expect((await readGraph(other)).nodes).toHaveLength(1);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("refuse un statut invalide pour le type", async () => {
    await appendNode(dir, objective());
    expect(await codeOf(appendNode(dir, { ...hypothesis(), status: "failed" }))).toBe(
      "task.graphStatus",
    );
    expect(await codeOf(appendNode(dir, { ...hypothesis(), type: "fact", status: "open" }))).toBe(
      "task.graphStatus",
    );
    expect(
      await codeOf(appendNode(dir, { ...hypothesis(), type: "finding", status: "refuted" })),
    ).toBe("task.graphStatus");
  });

  it("deux ajouts simultanés reçoivent des seq distincts", async () => {
    await appendNode(dir, objective());
    const nodes = await Promise.all(
      Array.from({ length: 20 }, (_, i) => appendNode(dir, { ...hypothesis(), title: `h${i}` })),
    );
    expect(new Set(nodes.map((n) => n.seq)).size).toBe(20);
    const graph = await readGraph(dir);
    expect(graph.nodes).toHaveLength(21);
    expect(graph.nodes.map((n) => n.seq)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
  });

  it("refuse un lien symbolique comme fichier ou comme dossier", async () => {
    const target = join(dir, "cible.txt");
    writeFileSync(target, "x");
    const task = join(dir, "t1");
    mkdirSync(task);
    symlinkSync(target, join(task, GRAPH_FILE));
    expect(await codeOf(appendNode(task, objective()))).toBe("task.graphInvalid");
    expect(readFileSync(target, "utf8")).toBe("x");
    expect((await readGraph(task)).nodes).toEqual([]);
    symlinkSync(dir, join(dir, "lien"));
    expect(await codeOf(appendNode(join(dir, "lien"), objective()))).toBe("task.graphInvalid");
  });
});

describe("graphe d'exploration : statut", () => {
  it("met à jour une hypothèse et un finding, pas un fait ni un objectif", async () => {
    await appendNode(dir, objective());
    await appendNode(dir, hypothesis());
    await appendNode(dir, { ...hypothesis(), type: "fact" });
    await appendNode(dir, { ...hypothesis(), type: "finding" });
    expect((await updateStatus(dir, "n2", "confirmed")).status).toBe("confirmed");
    expect((await updateStatus(dir, "n4", "failed")).status).toBe("failed");
    expect(await codeOf(updateStatus(dir, "n2", "failed"))).toBe("task.graphStatus");
    expect(await codeOf(updateStatus(dir, "n3", "open"))).toBe("task.graphStatus");
    expect(await codeOf(updateStatus(dir, "n1", "open"))).toBe("task.graphStatus");
    expect(await codeOf(updateStatus(dir, "n9", "open"))).toBe("task.graphParentUnknown");
    expect(await codeOf(updateStatus(dir, "../x", "open"))).toBe("task.graphInvalid");
    const graph = await readGraph(dir);
    expect(graph.nodes.find((n) => n.id === "n2")?.status).toBe("confirmed");
    expect(graph.nodes.find((n) => n.id === "n4")?.status).toBe("failed");
  });
});

describe("graphe d'exploration : plafonds et lecture tolérante", () => {
  it("refuse au-delà de 2000 nœuds", async () => {
    const lines: string[] = [];
    const base = { title: "t", content: "c", evidence: [], createdAt: "2026-01-01T00:00:00.000Z" };
    lines.push(JSON.stringify({ ...base, id: "n1", seq: 1, type: "objective", parents: [] }));
    for (let i = 2; i <= GRAPH_NODES_MAX; i++)
      lines.push(JSON.stringify({ ...base, id: `n${i}`, seq: i, type: "fact", parents: ["n1"] }));
    writeFileSync(join(dir, GRAPH_FILE), `${lines.join("\n")}\n`);
    expect((await readGraph(dir)).nodes).toHaveLength(GRAPH_NODES_MAX);
    expect(await codeOf(appendNode(dir, hypothesis()))).toBe("task.graphFull");
  });

  it("refuse quand le fichier est plein (4 Mio)", async () => {
    await appendNode(dir, objective());
    appendFileSync(join(dir, GRAPH_FILE), `${"x".repeat(GRAPH_FILE_MAX_BYTES)}\n`);
    expect(await codeOf(appendNode(dir, hypothesis()))).toBe("task.graphFull");
    expect(await codeOf(updateStatus(dir, "n1", "open"))).toBeDefined();
    const graph = await readGraph(dir);
    expect(graph.truncated).toBe(true);
    expect(graph.nodes.map((n) => n.id)).toEqual(["n1"]);
  });

  it("ignore une ligne corrompue et garde les autres", async () => {
    await appendNode(dir, objective());
    await appendNode(dir, hypothesis());
    appendFileSync(join(dir, GRAPH_FILE), 'pas du json\n{"id":"n3"}\n[]\n');
    appendFileSync(
      join(dir, GRAPH_FILE),
      `${JSON.stringify({ id: "n3", seq: 3, type: "fact", title: "t", content: "c", parents: ["n77"], evidence: [], createdAt: "x" })}\n`,
    );
    const third = await appendNode(dir, { ...hypothesis(), type: "fact" });
    expect(third.id).toBe("n3");
    const graph = await readGraph(dir);
    expect(graph.nodes.map((n) => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(graph.truncated).toBe(false);
  });

  it("graphe absent : vide", async () => {
    expect(await readGraph(join(dir, "inexistant"))).toEqual({ nodes: [], truncated: false });
  });
});
