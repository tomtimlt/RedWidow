import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LAUNCHER_GROUPS } from "../src/logic/launcher.js";
import { MISSION_SUBS, MISSION_TABS, missionTarget } from "../src/logic/mission.js";
import { SHORTCUTS } from "../src/logic/shortcuts.js";
import { SLASH_COMMANDS } from "../src/logic/slash.js";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const manifest = JSON.parse(read("../extension.manifest.json")) as {
  contributes: {
    commands: { command: string }[];
    keybindings: { command: string }[];
    menus: Record<string, { command: string; when: string }[]>;
  };
};
const declared = manifest.contributes.commands.map((c) => c.command);
const extension = read("../src/extension/extension.ts");

const palette = manifest.contributes.menus.commandPalette ?? [];
const hiddenInPalette = new Set(palette.filter((p) => p.when !== "false").map((p) => p.command));
const inPalette = (command: string) =>
  !palette.some((p) => p.command === command && p.when === "false") &&
  !hiddenInPalette.has(command);
const doors = new Set(
  ["view/title", "editor/title"].flatMap((menu) =>
    (manifest.contributes.menus[menu] ?? []).map((e) => e.command),
  ),
);
const keybound = new Set(manifest.contributes.keybindings.map((k) => k.command));
const inLauncher = new Set<string>(LAUNCHER_GROUPS.flatMap((g) => g.entries.map((e) => e.command)));
const inSlash = new Set<string>(
  SLASH_COMMANDS.flatMap((s) => (s.command === null ? [] : [s.command])),
);

/**
 * Accès autres qu'une entrée de menu, de lanceur, de « / » ou un raccourci : une commande ne passe ici
 * que si son geste existe ailleurs, et le test vérifie la trace de ce geste dans le code.
 */
const OTHER: Record<string, { proof: () => boolean; where: string }> = {
  "redwidow.disableBypass": {
    where: "pastille MODE (Arrêter le Bypass), barre d'état, palette pendant un Bypass actif",
    proof: () =>
      read("../src/logic/html.ts").includes('id="mode-stop"') &&
      extension.includes('barBypass.command = "redwidow.disableBypass"'),
  },
  "redwidow.revealPendingApproval": {
    where: "barre d'état et notification d'approbation en attente",
    proof: () => extension.includes('barApprovals.command = "redwidow.revealPendingApproval"'),
  },
  "redwidow.configureBurp": {
    where: "Réglages › Intégrations (bouton Configurer Burp)",
    proof: () => read("../media/studio.js").includes('type: "configureBurp"'),
  },
  "redwidow.testBurp": {
    where: "Réglages › Intégrations (bouton Tester Burp)",
    proof: () => read("../media/studio.js").includes('type: "testBurp"'),
  },
};

describe("inventaire avant → après : aucune fonction n'est devenue injoignable", () => {
  it("chaque commande déclarée a au moins un accès : palette, porte, lanceur, « / », raccourci ou geste dédié", () => {
    const unreachable: string[] = [];
    for (const command of declared) {
      const reachable =
        inPalette(command) ||
        doors.has(command) ||
        inLauncher.has(command) ||
        inSlash.has(command) ||
        keybound.has(command) ||
        (OTHER[command]?.proof() ?? false);
      if (!reachable) unreachable.push(command);
    }
    expect(unreachable).toEqual([]);
  });

  it("les alias masqués de la palette restent enregistrés et ouvrables ailleurs (lanceur ou « / »)", () => {
    const hidden = palette.filter((p) => p.when === "false").map((p) => p.command);
    expect(hidden.length).toBeGreaterThan(0);
    for (const command of hidden) {
      const elsewhere =
        inLauncher.has(command) ||
        inSlash.has(command) ||
        keybound.has(command) ||
        command in OTHER;
      expect(elsewhere, command).toBe(true);
      expect(extension, command).toContain(`"${command}"`);
    }
  });

  it("chaque commande du lanceur est une commande déclarée, et le lanceur est groupé par espace", () => {
    for (const group of LAUNCHER_GROUPS) {
      expect(group.entries.length, group.space).toBeGreaterThan(0);
      for (const entry of group.entries) {
        expect(declared, entry.label).toContain(entry.command);
        if (entry.shortcut !== undefined)
          expect(SHORTCUTS[entry.shortcut].command, entry.label).toBe(entry.command);
      }
    }
    expect(LAUNCHER_GROUPS.map((g) => g.space)).toEqual(["Chat", "Mission", "Cockpit", "Réglages"]);
    const labels = LAUNCHER_GROUPS.flatMap((g) => g.entries.map((e) => e.label));
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("les actions de mission du cadrage sont au lanceur", () => {
    for (const command of [
      "redwidow.prepareMission",
      "redwidow.openWorkspace",
      "redwidow.chooseProfile",
      "redwidow.missionContext",
      "redwidow.listProjectEvidence",
      "redwidow.captureEditorEvidence",
      "redwidow.captureTerminalEvidence",
      "redwidow.exportAudit",
      "redwidow.exportReport",
      "redwidow.exportKillchain",
      "redwidow.exportAttackFlow",
    ])
      expect(inLauncher.has(command), command).toBe(true);
  });

  it("les anciennes pages sont des onglets de la Mission, du Cockpit ou des Réglages", () => {
    // Panneaux de l'inventaire : Programme, Engagement, Kill chain, Toile, Monitor, Rapport → Mission.
    const aliases: Record<string, string> = {
      "redwidow.openProgram": 'missionTarget("overview", "program")',
      "redwidow.openEngagement": 'missionTarget("overview", "engagement")',
      "redwidow.openKillchain": 'missionTarget("killchain")',
      "redwidow.openToile": 'missionTarget("toile", "graph")',
      "redwidow.openMonitor": 'missionTarget("toile", "list")',
    };
    for (const [command, target] of Object.entries(aliases)) {
      expect(declared, command).toContain(command);
      expect(extension, command).toContain(`openMission(${target})`);
    }
    expect(extension).toContain('openMission(missionTarget("report"), expectedProjectId)');
    expect(extension).toContain('registerCommand("redwidow.openAudit", () => openStudio("audit"))');
    // Chaque onglet et sous-onglet de la Mission est joignable par la barre (liste fermée).
    for (const tab of MISSION_TABS) {
      expect(missionTarget(tab).tab).toBe(tab);
      for (const sub of MISSION_SUBS[tab]) expect(missionTarget(tab, sub).sub).toBe(sub);
    }
  });

  it("les entrées retirées des raccourcis (G, E) et du menu Outils restent atteignables par « / » et la Mission", () => {
    const byId = (id: string) => SLASH_COMMANDS.find((s) => s.id === id)?.command;
    expect(byId("killchain")).toBe("redwidow.openKillchain"); // ex Alt+J G
    expect(byId("sessions")).toBe("redwidow.openSessions"); // ex Alt+J E
    expect(byId("monitor")).toBe("redwidow.openMonitor"); // ex Alt+J M
    expect(byId("environnement")).toBe("redwidow.openCockpit"); // ex Outils › Environnement
    expect(byId("rapport")).toBe("redwidow.previewReport");
    expect(byId("toile")).toBe("redwidow.openToile");
    expect(byId("programme")).toBe("redwidow.openProgram");
    expect(byId("engagement")).toBe("redwidow.openEngagement");
    expect(byId("audit")).toBe("redwidow.openAudit");
    expect(byId("preuves")).toBe("redwidow.listProjectEvidence");
    expect(byId("preuve")).toBe("redwidow.captureEditorEvidence");
    expect(byId("exporter")).toBe("redwidow.exportChat");
    // Les Sessions s'ouvrent aussi depuis le menu « … » de l'en-tête du chat (Historique).
    expect(read("../src/logic/html.ts")).toContain('id="sessions-btn"');
    expect(read("../media/chat.js")).toContain('{ type: "openSessions" }');
  });

  it("les exports de la Kill chain, du rapport et de l'audit restent des boutons de la Mission", () => {
    const studio = read("../media/studio.js");
    for (const type of ["exportReport", "exportKillchain", "exportAttackFlow", "exportAudit"])
      expect(studio, type).toContain(`type: "${type}"`);
    expect(read("../media/viewer.js")).toContain('type: "exportReport"');
    for (const control of ["captureEditor", "captureTerminal"])
      expect(studio, control).toContain(`"${control}"`);
  });

  it("le terminal reste une action du Cockpit, de la barre d'état, du raccourci T et du lanceur", () => {
    expect(inLauncher.has("redwidow.openTerminal")).toBe(true);
    expect(SHORTCUTS.openTerminal.command).toBe("redwidow.openTerminal");
    expect(read("../media/chat.js")).toContain('{ type: "openTerminal" }');
    expect(extension).toContain('barContainer.command = "redwidow.openTerminal"');
  });

  it("les alias de fenêtres mémorisées d'avant la refonte sont toujours lus", async () => {
    const { parseWindows } = await import("../src/logic/windows.js");
    expect(parseWindows([{ kind: "monitor" }])).toEqual([
      { kind: "mission", tab: "toile", sub: "list" },
    ]);
    expect(parseWindows([{ kind: "killchain" }])).toEqual([{ kind: "mission", tab: "killchain" }]);
    expect(parseWindows([{ kind: "toile" }])).toEqual([{ kind: "mission", tab: "toile" }]);
  });
});
