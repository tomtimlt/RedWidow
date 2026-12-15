import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_TASK_OBJECTIVE_MAX,
  AGENT_TASK_TARGET_MAX,
  AGENT_TASK_TITLE_MAX,
  type AgentTask,
  CodedError,
  ensureTaskRunsDir,
  isAgentTaskId,
  listTasks,
  newAgentTaskId,
  parseTaskFile,
  readTask,
  setTaskProject,
  taskDir,
  taskFilePath,
  taskRunsDir,
  tasksRoot,
  updateTaskState,
  writeTaskFile,
} from "../src/index.js";

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "rw-agent-tasks-"));
});
afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

const task = (over: Partial<AgentTask> = {}): AgentTask => ({
  id: newAgentTaskId(),
  title: "Reconnaissance",
  objective: "Cartographier la cible.\nSans rien exploiter.",
  target: "10.0.0.5",
  projectId: "0b5f6c1e-1f7a-4a52-9a35-3a8f0c3d7a11",
  state: "created",
  createdAt: "2026-12-15T10:00:00.000Z",
  updatedAt: "2026-12-15T10:00:00.000Z",
  ...over,
});
const raw = (t: unknown) => JSON.stringify(t);
const invalidField = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(CodedError);
    expect((error as CodedError).code).toBe("agentTask.invalid");
    return String((error as CodedError).params?.field);
  }
  throw new Error("aucune erreur");
};

describe("chemins", () => {
  it("un identifiant fait 16 hexadécimaux et les chemins sont sous <données>/tasks", () => {
    const id = newAgentTaskId();
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    expect(newAgentTaskId()).not.toBe(id);
    expect(tasksRoot(dataDir)).toBe(join(dataDir, "tasks"));
    expect(taskDir(dataDir, id)).toBe(join(dataDir, "tasks", id));
    expect(taskFilePath(dataDir, id)).toBe(join(dataDir, "tasks", id, "task.json"));
    expect(taskRunsDir(dataDir, id)).toBe(join(dataDir, "tasks", id, "runs"));
    expect(isAgentTaskId("../etc/passwd")).toBe(false);
  });

  it("un identifiant mal formé est refusé avant toute composition de chemin", () => {
    for (const bad of ["..", "../x", "ABCDEF0123456789", "abc", "0123456789abcdef0"])
      expect(invalidField(() => taskDir(dataDir, bad))).toBe("id");
  });
});

describe("parseTaskFile", () => {
  it("accepte une task valide, avec ou sans erreur", () => {
    const t = task();
    expect(parseTaskFile(raw(t), t.id)).toEqual(t);
    const failed = task({
      state: "failed",
      error: { code: "agentTask.engineFailed", params: { code: "ipc.engineExited", n: 2 } },
    });
    expect(parseTaskFile(raw(failed), failed.id)).toEqual(failed);
    const empty = task({ target: "" });
    expect(parseTaskFile(raw(empty), empty.id).target).toBe("");
  });

  it("refuse un identifiant différent du nom du dossier", () => {
    const t = task();
    expect(invalidField(() => parseTaskFile(raw(t), newAgentTaskId()))).toBe("id");
    expect(invalidField(() => parseTaskFile(raw({ ...t, id: "../../etc" }), "../../etc"))).toBe(
      "id",
    );
  });

  it("refuse un champ en trop (dont __proto__) et un champ manquant", () => {
    const t = task();
    expect(invalidField(() => parseTaskFile(raw({ ...t, extra: 1 }), t.id))).toBe("extra");
    expect(
      invalidField(() => parseTaskFile(`${raw(t).slice(0, -1)},"__proto__":{"x":1}}`, t.id)),
    ).toBe("__proto__");
    const { title: _title, ...sansTitre } = t;
    expect(invalidField(() => parseTaskFile(raw(sansTitre), t.id))).toBe("title");
  });

  it("applique les bornes de longueur", () => {
    const at = (over: Partial<AgentTask>) => {
      const t = task(over);
      return () => parseTaskFile(raw(t), t.id);
    };
    expect(at({ title: "x".repeat(AGENT_TASK_TITLE_MAX) })()).toBeDefined();
    expect(invalidField(at({ title: "x".repeat(AGENT_TASK_TITLE_MAX + 1) }))).toBe("title");
    expect(invalidField(at({ title: "  " }))).toBe("title");
    expect(at({ objective: "x".repeat(AGENT_TASK_OBJECTIVE_MAX) })()).toBeDefined();
    expect(invalidField(at({ objective: "x".repeat(AGENT_TASK_OBJECTIVE_MAX + 1) }))).toBe(
      "objective",
    );
    expect(at({ target: "x".repeat(AGENT_TASK_TARGET_MAX) })()).toBeDefined();
    expect(invalidField(at({ target: "x".repeat(AGENT_TASK_TARGET_MAX + 1) }))).toBe("target");
    expect(invalidField(at({ title: "a\nb" }))).toBe("title");
    expect(invalidField(at({ objective: "a\u0000b" }))).toBe("objective");
  });

  it("refuse un état inconnu, un projet mal formé et des dates non ISO", () => {
    const check = (over: Record<string, unknown>) => {
      const t = { ...task(), ...over };
      return invalidField(() => parseTaskFile(raw(t), t.id as string));
    };
    expect(check({ state: "paused" })).toBe("state");
    expect(check({ projectId: "../projet" })).toBe("projectId");
    expect(check({ projectId: "" })).toBe("projectId");
    expect(check({ createdAt: "hier" })).toBe("createdAt");
    expect(check({ updatedAt: "2026-12-15" })).toBe("updatedAt");
    expect(check({ createdAt: "2026-02-31T00:00:00.000Z" })).toBe("createdAt");
  });

  it("projet : projectId OU newProject (seulement à l'état created), jamais les deux ni aucun", () => {
    const { projectId: _id, ...sansProjet } = task();
    const parse = (t: Record<string, unknown>) => () => parseTaskFile(raw(t), t.id as string);
    const withNew = { ...sansProjet, newProject: "Nouveau projet" };
    expect(parse(withNew)()).toMatchObject({ newProject: "Nouveau projet" });
    expect(parse(withNew)().projectId).toBeUndefined();
    expect(invalidField(parse({ ...task(), newProject: "x" }))).toBe("newProject");
    expect(invalidField(parse(sansProjet))).toBe("projectId");
    expect(invalidField(parse({ ...withNew, state: "running" }))).toBe("newProject");
    expect(invalidField(parse({ ...withNew, newProject: "" }))).toBe("newProject");
    expect(invalidField(parse({ ...withNew, newProject: "x".repeat(81) }))).toBe("newProject");
    expect(invalidField(parse({ ...withNew, newProject: "a\nb" }))).toBe("newProject");
    expect(invalidField(parse({ ...withNew, newProject: 3 }))).toBe("newProject");
  });

  it("refuse une erreur mal formée ou au code inconnu", () => {
    const check = (error: unknown) => {
      const t = { ...task(), error };
      return invalidField(() => parseTaskFile(raw(t), t.id));
    };
    expect(check("boom")).toBe("error");
    expect(check({ code: "inconnu.code" })).toBe("error.code");
    expect(check({ code: "agentTask.engineFailed", extra: 1 })).toBe("error");
    expect(check({ code: "agentTask.engineFailed", params: { a: { b: 1 } } })).toBe("error.params");
    expect(check({ code: "agentTask.engineFailed", params: { a: "x".repeat(201) } })).toBe(
      "error.params",
    );
  });

  it("refuse un JSON invalide et un fichier trop gros", () => {
    const id = newAgentTaskId();
    expect(invalidField(() => parseTaskFile("{pas du json", id))).toBe("json");
    expect(invalidField(() => parseTaskFile("[]", id))).toBe("object");
    expect(invalidField(() => parseTaskFile("x".repeat(200 * 1024), id))).toBe("file");
  });
});

describe("magasin", () => {
  it("setTaskProject pose projectId et retire newProject", async () => {
    const { projectId: _id, ...sans } = task();
    const t: AgentTask = { ...sans, newProject: "À créer" };
    await writeTaskFile(dataDir, t);
    const next = await setTaskProject(dataDir, t.id, "proj-1");
    expect(next.newProject).toBeUndefined();
    expect(await readTask(dataDir, t.id)).toMatchObject({ projectId: "proj-1", state: "created" });
    expect(await readTask(dataDir, t.id)).not.toHaveProperty("newProject");
  });

  it("écrit puis relit une task, en 0o600 dans un dossier 0o700, sans temporaire résiduel", async () => {
    const t = task();
    await writeTaskFile(dataDir, t);
    expect(await readTask(dataDir, t.id)).toEqual(t);
    if (process.platform !== "win32") {
      expect(statSync(taskFilePath(dataDir, t.id)).mode & 0o777).toBe(0o600);
      expect(statSync(taskDir(dataDir, t.id)).mode & 0o777).toBe(0o700);
      expect(statSync(tasksRoot(dataDir)).mode & 0o777).toBe(0o700);
    }
    expect(readdirSync(taskDir(dataDir, t.id))).toEqual(["task.json"]);
  });

  it("l'écriture est atomique : une écriture invalide ne touche pas le fichier existant", async () => {
    const t = task();
    await writeTaskFile(dataDir, t);
    const before = await readTask(dataDir, t.id);
    await expect(writeTaskFile(dataDir, { ...t, title: "" })).rejects.toBeInstanceOf(CodedError);
    expect(await readTask(dataDir, t.id)).toEqual(before);
    expect(readdirSync(taskDir(dataDir, t.id))).toEqual(["task.json"]);
    // Réécriture valide : remplacée d'un bloc, aucun temporaire laissé.
    await writeTaskFile(dataDir, { ...t, state: "running" });
    expect((await readTask(dataDir, t.id)).state).toBe("running");
    expect(readdirSync(taskDir(dataDir, t.id))).toEqual(["task.json"]);
  });

  it("readTask : absent, invalide, lien symbolique", async () => {
    const id = newAgentTaskId();
    await expect(readTask(dataDir, id)).rejects.toMatchObject({ code: "agentTask.notFound" });
    mkdirSync(taskDir(dataDir, id), { recursive: true });
    await expect(readTask(dataDir, id)).rejects.toMatchObject({ code: "agentTask.notFound" });
    writeFileSync(taskFilePath(dataDir, id), "{}");
    await expect(readTask(dataDir, id)).rejects.toMatchObject({ code: "agentTask.invalid" });
    // `task.json` lien vers un fichier valide hors du dossier : refusé.
    const outside = join(dataDir, "dehors.json");
    const other = task({ id });
    writeFileSync(outside, JSON.stringify(other));
    rmSync(taskFilePath(dataDir, id));
    symlinkSync(outside, taskFilePath(dataDir, id));
    await expect(readTask(dataDir, id)).rejects.toMatchObject({ code: "agentTask.invalid" });
  });

  it("listTasks : ignore les entrées invalides sans planter, trie par date", async () => {
    const old = task({
      createdAt: "2026-12-14T10:00:00.000Z",
      updatedAt: "2026-12-14T10:00:00.000Z",
    });
    const recent = task();
    await writeTaskFile(dataDir, recent);
    await writeTaskFile(dataDir, old);
    // id différent du dossier, champ en trop, JSON cassé, nom de dossier invalide, fichier isolé.
    const mismatch = newAgentTaskId();
    mkdirSync(taskDir(dataDir, mismatch));
    writeFileSync(taskFilePath(dataDir, mismatch), raw(task()));
    const extra = task();
    mkdirSync(taskDir(dataDir, extra.id));
    writeFileSync(taskFilePath(dataDir, extra.id), raw({ ...extra, surprise: true }));
    const broken = newAgentTaskId();
    mkdirSync(taskDir(dataDir, broken));
    writeFileSync(taskFilePath(dataDir, broken), "{");
    mkdirSync(join(tasksRoot(dataDir), "pas-un-id"));
    writeFileSync(join(tasksRoot(dataDir), "fichier.txt"), "x");
    expect((await listTasks(dataDir)).map((t) => t.id)).toEqual([old.id, recent.id]);
  });

  it("listTasks : un lien symbolique dans tasks/ n'est pas suivi", async () => {
    const real = task();
    const hidden = join(dataDir, "ailleurs");
    mkdirSync(join(hidden, real.id), { recursive: true });
    writeFileSync(join(hidden, real.id, "task.json"), raw(real));
    mkdirSync(tasksRoot(dataDir), { recursive: true });
    symlinkSync(join(hidden, real.id), join(tasksRoot(dataDir), real.id));
    expect(await listTasks(dataDir)).toEqual([]);
    await expect(readTask(dataDir, real.id)).rejects.toMatchObject({ code: "agentTask.notFound" });
    // Écrire par-dessus un lien est aussi refusé.
    await expect(writeTaskFile(dataDir, real)).rejects.toBeInstanceOf(CodedError);
    expect(existsSync(join(hidden, real.id, "task.json"))).toBe(true);
  });

  it("listTasks : `tasks` lui-même lien symbolique, ou absent, donne une liste vide", async () => {
    expect(await listTasks(dataDir)).toEqual([]);
    const real = task();
    const hidden = join(dataDir, "ailleurs");
    mkdirSync(join(hidden, real.id), { recursive: true });
    writeFileSync(join(hidden, real.id, "task.json"), raw(real));
    symlinkSync(hidden, tasksRoot(dataDir));
    expect(await listTasks(dataDir)).toEqual([]);
    await expect(writeTaskFile(dataDir, task())).rejects.toBeInstanceOf(CodedError);
  });

  it("updateTaskState : change l'état, la date, pose puis efface l'erreur", async () => {
    const t = task();
    await writeTaskFile(dataDir, t);
    const failed = await updateTaskState(
      dataDir,
      t.id,
      "failed",
      { code: "agentTask.engineFailed" },
      new Date("2026-12-15T11:00:00.000Z"),
    );
    expect(failed).toMatchObject({
      state: "failed",
      updatedAt: "2026-12-15T11:00:00.000Z",
      error: { code: "agentTask.engineFailed" },
    });
    const retried = await updateTaskState(dataDir, t.id, "created");
    expect(retried.error).toBeUndefined();
    expect((await readTask(dataDir, t.id)).state).toBe("created");
    await expect(updateTaskState(dataDir, newAgentTaskId(), "done")).rejects.toMatchObject({
      code: "agentTask.notFound",
    });
  });

  it("ensureTaskRunsDir crée runs/ en 0o700", async () => {
    const id = newAgentTaskId();
    const runs = await ensureTaskRunsDir(dataDir, id);
    expect(runs).toBe(taskRunsDir(dataDir, id));
    if (process.platform !== "win32") expect(statSync(runs).mode & 0o777).toBe(0o700);
  });
});
