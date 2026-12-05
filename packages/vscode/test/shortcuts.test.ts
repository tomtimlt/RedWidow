import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SHORTCUTS, type ShortcutId, shortcutLabel } from "../src/logic/shortcuts.js";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

describe("raccourcis du lanceur", () => {
  it("Alt+J hors macOS, Ctrl+J sous macOS", () => {
    expect(shortcutLabel("focusChat", "linux")).toBe("Alt+J C");
    expect(shortcutLabel("focusChat", "win32")).toBe("Alt+J C");
    expect(shortcutLabel("focusChat", "darwin")).toBe("Ctrl+J C");
    expect(shortcutLabel("launcher", "linux")).toBe("Alt+J Alt+J");
    expect(shortcutLabel("launcher", "darwin")).toBe("Ctrl+J Ctrl+J");
  });

  it("la table est alignée sur les raccourcis du manifeste, plate-forme par plate-forme", () => {
    const manifest = JSON.parse(read("../extension.manifest.json"));
    const bindings: { command: string; key: string; mac: string }[] =
      manifest.contributes.keybindings;
    for (const id of Object.keys(SHORTCUTS) as ShortcutId[]) {
      const entry = SHORTCUTS[id];
      const binding = bindings.find((b) => b.command === entry.command);
      expect(binding, id).toBeDefined();
      const norm = (label: string) => label.toLowerCase();
      expect(norm(shortcutLabel(id, "linux"))).toBe(binding?.key);
      expect(norm(shortcutLabel(id, "darwin"))).toBe(binding?.mac);
    }
    expect(bindings.length).toBe(Object.keys(SHORTCUTS).length);
  });

  it("raccourcis du lot 14 : J, C, N, M (Mission), K, S, T ; G et E sont retirés", () => {
    const manifest = JSON.parse(read("../extension.manifest.json"));
    const bindings: { command: string; key: string; mac: string }[] =
      manifest.contributes.keybindings;
    expect(bindings.map((b) => [b.command, b.key])).toEqual([
      ["redwidow.launcher", "alt+j alt+j"],
      ["redwidow.focusChat", "alt+j c"],
      ["redwidow.openChat", "alt+j n"],
      ["redwidow.openMission", "alt+j m"],
      ["redwidow.openCockpit", "alt+j k"],
      ["redwidow.openStudio", "alt+j s"],
      ["redwidow.openTerminal", "alt+j t"],
    ]);
    // Même égalité des deux côtés : la table et le manifeste portent exactement les mêmes commandes et touches.
    expect(Object.values(SHORTCUTS).map((s) => s.command)).toEqual(bindings.map((b) => b.command));
    const keys = Object.values(SHORTCUTS).map((s) => s.key);
    expect(keys).toEqual([null, "c", "n", "m", "k", "s", "t"]);
    expect(keys).not.toContain("g");
    expect(keys).not.toContain("e");
    expect(shortcutLabel("openMission", "linux")).toBe("Alt+J M");
    expect(shortcutLabel("openMission", "darwin")).toBe("Ctrl+J M");
    // Le Monitor n'a plus de raccourci : Alt+J M ouvre la Mission.
    expect("openMonitor" in SHORTCUTS).toBe(false);
  });
});
