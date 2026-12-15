import { createRecorder, type TaskToolContext } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { taskToolset } from "../src/index.js";

const context = {
  recorder: createRecorder({ runId: "test" }),
  resolveParent: () => null,
  resolveCall: () => ({ parentId: null, correlation: "none" as const }),
};
const chat: TaskToolContext = {
  kind: "chat",
  dataDir: "/d",
  configDir: "/c",
  currentProject: () => null,
};
const task: TaskToolContext = { kind: "task", taskId: "a".repeat(16), taskDir: "/d/tasks/x" };

describe("toolset task (SDK)", () => {
  it("le chat reçoit create, jamais le graphe", () => {
    const set = taskToolset(chat);
    expect(set.name).toBe("task");
    expect(set.create(context).map((tool) => tool.name)).toEqual(["create"]);
  });

  it("une task reçoit le graphe, jamais create (pas de cascade)", () => {
    expect(
      taskToolset(task)
        .create(context)
        .map((tool) => tool.name),
    ).toEqual(["graph_add", "graph_update"]);
  });
});
