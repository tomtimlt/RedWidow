import { createExegolTargets, createRecorder } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { boxToolset } from "../src/index.js";

const context = {
  recorder: createRecorder({ runId: "test" }),
  resolveParent: () => null,
  resolveCall: () => ({ parentId: null, correlation: "none" as const }),
};

describe("toolset box (SDK)", () => {
  it("expose send_file avec un dossier de projet", () => {
    const targets = createExegolTargets({ outputRoot: () => "/projet/outputs" });
    expect(
      boxToolset({ targets })
        .create(context)
        .map((tool) => tool.name),
    ).toEqual(["send_file"]);
  });

  it("n'expose rien sans dossier de projet", () => {
    expect(boxToolset({ targets: createExegolTargets() }).create(context)).toEqual([]);
  });
});
