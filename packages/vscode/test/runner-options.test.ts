import { createExegolTargets, createRecorder } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { runnerOptions } from "../src/engine/runner-options.js";

describe("options du runner selon le mode (ADR 0010)", () => {
  const targets = createExegolTargets();

  it("apprentissage : un seul toolset cours, aucun outil natif, pas de bash", () => {
    const o = runnerOptions("learning", "/bin/claude", targets);
    expect(o.toolsets?.map((t) => t.name)).toEqual(["cours"]);
    expect(o.builtinTools).toEqual([]);
    expect(o).not.toHaveProperty("bash");
    expect(o.executable).toBe("/bin/claude");
  });

  it("sans recherche choisie : aucun outil web n’est exposé", () => {
    expect(
      runnerOptions(undefined, "/bin/claude", targets, false).toolsets?.map((t) => t.name),
    ).toEqual(["exegol", "kali", "box"]);
    expect(
      runnerOptions("learning", "/bin/claude", targets, true).toolsets?.map((t) => t.name),
    ).toEqual(["cours"]);
  });
  it("sans mode : Exegol et Kali, options par défaut pour le reste", () => {
    const o = runnerOptions(undefined, "/bin/claude", targets);
    expect(o.toolsets?.map((t) => t.name)).toEqual(["exegol", "kali", "box", "web"]);
    const context = {
      recorder: createRecorder({ runId: "test" }),
      resolveParent: () => null,
      resolveCall: () => ({ parentId: null, correlation: "none" as const }),
    };
    for (const toolset of o.toolsets ?? []) {
      const names = toolset.create(context).map((tool) => tool.name);
      // `box` n'expose `send_file` qu'avec un dossier de projet (ici absent des cibles).
      if (toolset.name === "box") {
        expect(names).toEqual([]);
        continue;
      }
      expect(names).toContain(
        toolset.name === "exegol" ? "exec" : toolset.name === "web" ? "search_web" : "nmap_scan",
      );
      expect(names).not.toContain("remember");
    }
    expect(o).not.toHaveProperty("builtinTools");
    expect(o).not.toHaveProperty("bash");
  });
});
