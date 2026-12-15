import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  agentTaskToolSpecs,
  createProject,
  createRecorder,
  DEFAULT_POLICY,
  type DockerToolContext,
  type EngineEvent,
  evaluatePolicy,
  GRAPH_FILE,
  isAgentTaskId,
  isRememberable,
  listTasks,
  newAgentTaskId,
  parseTaskFile,
  readGraph,
  resolveTaskToolContext,
  TASK_CREATE_TOOL,
  TASK_GRAPH_ADD_TOOL,
  TASK_GRAPH_UPDATE_TOOL,
  type TaskToolContext,
  taskDir,
  writeTaskFile,
} from "../src/index.js";

let root: string;
let dataDir: string;
let configDir: string;
let workspace: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rw-task-tools-"));
  dataDir = join(root, "data");
  configDir = join(root, "config");
  workspace = join(root, "ws");
  for (const dir of [dataDir, configDir, workspace]) mkdirSync(dir, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const ctx: DockerToolContext = { parentId: "p1", correlation: undefined, signal: undefined };
const chatContext = (current: string | null = null): TaskToolContext => ({
  kind: "chat",
  dataDir,
  configDir,
  currentProject: () => current,
});
const run = (context: TaskToolContext, name: string, args: unknown, recorder?: never) => {
  const spec = agentTaskToolSpecs(context, recorder).find((s) => s.name === name);
  if (spec === undefined) throw new Error(`outil absent : ${name}`);
  return spec.run(args, ctx);
};
const base = { title: "Scan", objective: "Cartographier la cible", target: "10.0.0.5" };
const failure = async (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => "ok",
    (error: { code?: string }) => error.code ?? "autre",
  );

describe("outils task : exposition par contexte", () => {
  it("le chat n'a que create, une task n'a que graph_add et graph_update", () => {
    expect(agentTaskToolSpecs(chatContext()).map((s) => s.name)).toEqual(["create"]);
    expect(
      agentTaskToolSpecs({ kind: "task", taskId: "a".repeat(16), taskDir: root }).map(
        (s) => s.name,
      ),
    ).toEqual(["graph_add", "graph_update"]);
  });
});

describe("mcp__task__create", () => {
  it("écrit task.json à l'état created pour un projet existant et renvoie le lien", async () => {
    const project = await createProject(configDir, { name: "P", workspace });
    const out = JSON.parse(
      await run(chatContext(), "create", { ...base, project: { id: project.id } }),
    );
    expect(isAgentTaskId(out.task_id)).toBe(true);
    expect(out).toMatchObject({ title: "Scan", link: `#tasks/${out.task_id}` });
    const task = parseTaskFile(
      readFileSync(join(taskDir(dataDir, out.task_id), "task.json"), "utf8"),
      out.task_id,
    );
    expect(task).toMatchObject({ state: "created", projectId: project.id, target: "10.0.0.5" });
    expect(task.newProject).toBeUndefined();
    expect(await listTasks(dataDir)).toHaveLength(1);
  });

  it("projet omis : le projet courant du moteur ; sans projet : newProject tiré du titre", async () => {
    const project = await createProject(configDir, { name: "P", workspace });
    const a = JSON.parse(await run(chatContext(project.id), "create", { ...base, target: "" }));
    const b = JSON.parse(await run(chatContext(null), "create", base));
    const tasks = await listTasks(dataDir);
    expect(tasks.find((t) => t.id === a.task_id)?.projectId).toBe(project.id);
    const free = tasks.find((t) => t.id === b.task_id);
    expect(free?.newProject).toBe("Scan");
    expect(free?.projectId).toBeUndefined();
  });

  it("{ new } crée un newProject ; un id inconnu ou les deux champs sont refusés", async () => {
    const out = JSON.parse(
      await run(chatContext(), "create", { ...base, project: { new: "Mon projet" } }),
    );
    expect((await listTasks(dataDir)).find((t) => t.id === out.task_id)?.newProject).toBe(
      "Mon projet",
    );
    expect(
      await failure(run(chatContext(), "create", { ...base, project: { id: "inconnu" } })),
    ).toBe("task.projectUnknown");
    // Projet courant disparu du registre : refus, jamais de task orpheline.
    expect(await failure(run(chatContext("fantome"), "create", base))).toBe("task.projectUnknown");
    expect(
      await failure(run(chatContext(), "create", { ...base, project: { id: "a", new: "b" } })),
    ).toBe("task.projectUnknown");
    expect(await listTasks(dataDir)).toHaveLength(1);
  });

  it("refuse les entrées hors bornes sans rien écrire", async () => {
    for (const patch of [
      { title: "" },
      { title: "x".repeat(121) },
      { objective: "x".repeat(8001) },
      { target: "x".repeat(501) },
      { project: { new: "x".repeat(81) } },
      { project: { autre: 1 } },
      { title: "a\nb" },
    ])
      expect(await failure(run(chatContext(), "create", { ...base, ...patch }))).toMatch(
        /finding\.invalidInput|agentTask\.invalid/,
      );
    expect(await listTasks(dataDir)).toEqual([]);
  });
});

describe("graph_add et graph_update", () => {
  const seed = async () => {
    const id = newAgentTaskId();
    const dir = taskDir(dataDir, id);
    const now = new Date().toISOString();
    await writeTaskFile(dataDir, {
      id,
      title: "t",
      objective: "o",
      target: "",
      projectId: "p",
      state: "running",
      createdAt: now,
      updatedAt: now,
    });
    const { appendNode } = await import("../src/index.js");
    await appendNode(dir, { type: "objective", title: "O", content: "o", parents: [] });
    const context: TaskToolContext = { kind: "task", taskId: id, taskDir: dir };
    return { context, dir };
  };

  it("ajoute un nœud, émet exploration.node et renvoie node_id", async () => {
    const { context, dir } = await seed();
    const recorder = createRecorder({ runId: "r" });
    const events: EngineEvent[] = [];
    recorder.subscribe((e) => events.push(e));
    const out = JSON.parse(
      await run(
        context,
        "graph_add",
        { type: "hypothesis", title: "H", content: "c", parents: ["n1"], evidence: ["ev1"] },
        recorder as never,
      ),
    );
    expect(out).toEqual({ node_id: "n2" });
    expect((await readGraph(dir)).nodes[1]).toMatchObject({ id: "n2", status: "open" });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "exploration.node",
      nodeId: "n2",
      nodeType: "hypothesis",
      parentId: "p1",
    });
    await run(context, "graph_update", { node_id: "n2", status: "confirmed" }, recorder as never);
    expect(events[1]).toMatchObject({ kind: "exploration.status", nodeId: "n2" });
    expect((await readGraph(dir)).nodes[1]?.status).toBe("confirmed");
  });

  it("refuse : objectif, parent inconnu, statut invalide, id hors motif", async () => {
    const { context, dir } = await seed();
    expect(
      await failure(
        run(context, "graph_add", { type: "objective", title: "x", content: "c", parents: ["n1"] }),
      ),
    ).toBe("finding.invalidInput");
    expect(
      await failure(
        run(context, "graph_add", { type: "fact", title: "x", content: "c", parents: ["n9"] }),
      ),
    ).toBe("task.graphParentUnknown");
    expect(
      await failure(
        run(context, "graph_add", { type: "fact", title: "x", content: "c", parents: ["../x"] }),
      ),
    ).toBe("task.graphInvalid");
    expect(await failure(run(context, "graph_update", { node_id: "n1", status: "open" }))).toBe(
      "task.graphStatus",
    );
    expect(
      await failure(run(context, "graph_update", { node_id: "../../etc", status: "open" })),
    ).toBe("finding.invalidInput");
    expect((await readGraph(dir)).nodes).toHaveLength(1);
  });

  it("masque les secrets avant le disque", async () => {
    const { context, dir } = await seed();
    await run(context, "graph_add", {
      type: "fact",
      title: "clé",
      content: "jeton sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 trouvé",
      parents: ["n1"],
    });
    const raw = readFileSync(join(dir, GRAPH_FILE), "utf8");
    expect(raw).not.toContain("abcdefghijklmnopqrstuvwxyz0123456789");
  });
});

describe("résolution du contexte par le journalDir", () => {
  const options = () => ({ configDir, currentProject: () => null });

  it("moteur de task : <task>/runs avec task.json valide", async () => {
    const id = newAgentTaskId();
    const now = new Date().toISOString();
    await writeTaskFile(dataDir, {
      id,
      title: "t",
      objective: "o",
      target: "",
      projectId: "p",
      state: "running",
      createdAt: now,
      updatedAt: now,
    });
    const context = await resolveTaskToolContext(join(taskDir(dataDir, id), "runs"), options());
    expect(context).toMatchObject({ kind: "task", taskId: id, taskDir: taskDir(dataDir, id) });
  });

  it("task sans task.json, ou identifiant faux : aucun outil", async () => {
    const id = newAgentTaskId();
    mkdirSync(join(taskDir(dataDir, id), "runs"), { recursive: true });
    expect(await resolveTaskToolContext(join(taskDir(dataDir, id), "runs"), options())).toBeNull();
    const fake = join(dataDir, "tasks", "pas-un-id", "runs");
    mkdirSync(fake, { recursive: true });
    expect(await resolveTaskToolContext(fake, options())).toBeNull();
  });

  it("chat web : <données>/runs avec <données>/tasks ; sinon (VS Code, CLI) rien", async () => {
    mkdirSync(join(dataDir, "runs"), { recursive: true });
    expect(await resolveTaskToolContext(join(dataDir, "runs"), options())).toBeNull();
    mkdirSync(join(dataDir, "tasks"), { recursive: true });
    expect(await resolveTaskToolContext(join(dataDir, "runs"), options())).toMatchObject({
      kind: "chat",
      dataDir,
    });
    expect(await resolveTaskToolContext(join(dataDir, "autre"), options())).toBeNull();
    expect(await resolveTaskToolContext(undefined, options())).toBeNull();
    writeFileSync(join(root, "x"), "");
  });
});

describe("politique des outils task", () => {
  const input = { ...base };
  it("create : toujours ask, deny respecté, jamais mémorisable", () => {
    expect(TASK_CREATE_TOOL).toBe("mcp__task__create");
    for (const policy of [
      DEFAULT_POLICY,
      { default: "allow" as const, rules: [{ tool: "*", decision: "allow" as const }] },
    ]) {
      const verdict = evaluatePolicy(policy, TASK_CREATE_TOOL, input);
      expect(verdict.decision).toBe("ask");
      expect(isRememberable({ toolUseId: "t", tool: TASK_CREATE_TOOL, input }, verdict)).toBe(
        false,
      );
    }
    const denied = evaluatePolicy(
      { default: "ask", rules: [{ tool: TASK_CREATE_TOOL, decision: "deny" }] },
      TASK_CREATE_TOOL,
      input,
    );
    expect(denied.decision).toBe("deny");
  });

  it("graph_add et graph_update : allow par défaut, un deny garde la priorité", () => {
    for (const tool of [TASK_GRAPH_ADD_TOOL, TASK_GRAPH_UPDATE_TOOL]) {
      expect(evaluatePolicy(DEFAULT_POLICY, tool, {}).decision).toBe("allow");
      const denied = evaluatePolicy(
        { default: "ask", rules: [...DEFAULT_POLICY.rules, { tool, decision: "deny" }] },
        tool,
        {},
      );
      expect(denied.decision).toBe("deny");
    }
    // Sans règle explicite, la politique par défaut du fichier s'applique (ici ask).
    expect(evaluatePolicy({ default: "ask", rules: [] }, TASK_GRAPH_ADD_TOOL, {}).decision).toBe(
      "ask",
    );
  });
});
