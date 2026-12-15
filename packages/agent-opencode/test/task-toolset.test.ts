import { createRecorder, type TaskToolContext } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { taskToolset } from "../src/index.js";

const context = { recorder: createRecorder({ runId: "test" }) };
const chat: TaskToolContext = {
  kind: "chat",
  dataDir: "/d",
  configDir: "/c",
  currentProject: () => null,
};
const task: TaskToolContext = { kind: "task", taskId: "a".repeat(16), taskDir: "/d/tasks/x" };

describe("toolset task (OpenCode)", () => {
  it("create pour le chat, graphe pour une task, jamais les deux", () => {
    expect(
      taskToolset(chat)
        .create(context)
        .map((spec) => spec.name),
    ).toEqual(["create"]);
    expect(
      taskToolset(task)
        .create(context)
        .map((spec) => spec.name),
    ).toEqual(["graph_add", "graph_update"]);
  });
});
