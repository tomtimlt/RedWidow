import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCockpitMessage } from "../src/logic/cockpit.js";
import { parseStudioMessage } from "../src/logic/studio.js";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

describe("commandes du manifeste", () => {
  const manifest = JSON.parse(read("../extension.manifest.json"));
  const extension = read("../src/extension/extension.ts");
  const declared: string[] = manifest.contributes.commands.map(
    (c: { command: string }) => c.command,
  );
  const registered = [
    ...extension.matchAll(/registerCommand\(\s*"(redwidow\.[A-Za-z.]+)"/g),
  ].flatMap((m) => (m[1] ? [m[1]] : []));

  it("les commandes déclarées sont exactement les commandes enregistrées", () => {
    expect([...declared].sort()).toEqual([...new Set(registered)].sort());
    expect(new Set(declared).size).toBe(declared.length);
  });

  it("les commandes internes sont hors palette, et le Bypass n'y figure que s'il est actif", () => {
    const palette: { command: string; when: string }[] = manifest.contributes.menus.commandPalette;
    const when = (command: string) => palette.find((p) => p.command === command)?.when;
    expect(when("redwidow.openAudit")).toBe("false");
    expect(when("redwidow.previewReport")).toBe("false");
    expect(when("redwidow.configureProvider")).toBe("false");
    expect(when("redwidow.revealPendingApproval")).toBe("false");
    expect(when("redwidow.disableBypass")).toBe("redwidow.bypassActive");
    expect(extension).toContain('"setContext", "redwidow.bypassActive"');
  });

  it("la palette expose exactement les quinze commandes utiles ; le reste devient alias masqué", () => {
    const palette: { command: string; when: string }[] = manifest.contributes.menus.commandPalette;
    const hidden = new Set(palette.filter((p) => p.when === "false").map((p) => p.command));
    const visible = declared.filter((c) => !hidden.has(c) && c !== "redwidow.disableBypass").sort();
    // Liste exacte (lot 14) : tout ajout ou retrait de la palette doit être décidé ici.
    expect(visible).toEqual(
      [
        "redwidow.launcher",
        "redwidow.openChat",
        "redwidow.openMission",
        "redwidow.openCockpit",
        "redwidow.openStudio",
        "redwidow.captureEditorEvidence",
        "redwidow.captureTerminalEvidence",
        "redwidow.missionContext",
        "redwidow.exportAudit",
        "redwidow.exportReport",
        "redwidow.exportChat",
        "redwidow.trustRepoPolicy",
        "redwidow.setToken",
        "redwidow.clearToken",
        "redwidow.diagnostic",
      ].sort(),
    );
    expect(visible).toHaveLength(15);
    // Alias masqués : enregistrés et fonctionnels, ouverts depuis la Mission, le lanceur, « / » ou un raccourci.
    expect([...hidden].sort()).toEqual(
      [
        "redwidow.chooseProfile",
        "redwidow.choosePalette",
        "redwidow.configureBurp",
        "redwidow.configureIntegrations",
        "redwidow.configureProvider",
        "redwidow.exportAttackFlow",
        "redwidow.exportKillchain",
        "redwidow.focusChat",
        "redwidow.listProjectEvidence",
        "redwidow.openAudit",
        "redwidow.openEngagement",
        "redwidow.openKillchain",
        "redwidow.openMonitor",
        "redwidow.openProgram",
        "redwidow.openSessions",
        "redwidow.openTerminal",
        "redwidow.openToile",
        "redwidow.openWorkspace",
        "redwidow.prepareMission",
        "redwidow.previewReport",
        "redwidow.revealPendingApproval",
        "redwidow.testBurp",
      ].sort(),
    );
    expect(palette.find((p) => p.command === "redwidow.disableBypass")?.when).toBe(
      "redwidow.bypassActive",
    );
    expect(palette.length).toBe(declared.length - visible.length);
  });

  it("les 37 commandes d'origine sont toujours déclarées et enregistrées (aucune n'est retirée)", () => {
    const original = [
      "redwidow.openAudit",
      "redwidow.exportAudit",
      "redwidow.listProjectEvidence",
      "redwidow.captureEditorEvidence",
      "redwidow.captureTerminalEvidence",
      "redwidow.missionContext",
      "redwidow.exportKillchain",
      "redwidow.exportReport",
      "redwidow.trustRepoPolicy",
      "redwidow.openWorkspace",
      "redwidow.prepareMission",
      "redwidow.chooseProfile",
      "redwidow.configureIntegrations",
      "redwidow.launcher",
      "redwidow.openChat",
      "redwidow.openCockpit",
      "redwidow.openProgram",
      "redwidow.openEngagement",
      "redwidow.openSessions",
      "redwidow.openStudio",
      "redwidow.openTerminal",
      "redwidow.openMonitor",
      "redwidow.openKillchain",
      "redwidow.openToile",
      "redwidow.focusChat",
      "redwidow.setToken",
      "redwidow.clearToken",
      "redwidow.diagnostic",
      "redwidow.configureBurp",
      "redwidow.testBurp",
      "redwidow.choosePalette",
      "redwidow.previewReport",
      "redwidow.exportAttackFlow",
      "redwidow.configureProvider",
      "redwidow.disableBypass",
      "redwidow.revealPendingApproval",
      "redwidow.exportChat",
    ];
    expect(original).toHaveLength(37);
    for (const command of original) {
      expect(declared, command).toContain(command);
      expect(registered, command).toContain(command);
    }
    // Seule openMission s'y ajoute (lot 10).
    expect(declared.filter((c) => !original.includes(c))).toEqual(["redwidow.openMission"]);
  });

  it("trois portes dans view/title et dans editor/title : Mission, Cockpit, Réglages, dans cet ordre", () => {
    for (const menu of ["view/title", "editor/title"]) {
      const entries: { command: string; group: string }[] = manifest.contributes.menus[menu];
      expect(entries.map((e) => [e.command, e.group])).toEqual([
        ["redwidow.openMission", "navigation@1"],
        ["redwidow.openCockpit", "navigation@2"],
        ["redwidow.openStudio", "navigation@3"],
      ]);
    }
  });

  it("palette de commandes : la porte Mission est une commande déclarée avec titre traduit", () => {
    for (const nls of ["package.nls.json", "package.nls.en.json", "package.nls.fr.json"])
      expect(JSON.parse(read(`../${nls}`))["command.openMission"], nls).toBeTruthy();
  });

  it("palette, intégrations et Burp ouvrent les réglages, sans sélecteur propre", () => {
    expect(extension).toMatch(/"redwidow\.choosePalette", \(\) => openStudio\("appearance"\)/);
    expect(extension).toMatch(
      /"redwidow\.configureIntegrations", \(\) =>\s*openStudio\("integrations"\)/,
    );
    expect(extension).toMatch(/"redwidow\.configureBurp", \(\) => openStudio\("integrations"\)/);
  });

  it("cockpit et réglages ouvrent la fiche programme par le même message", () => {
    expect(read("../media/cockpit.js")).toContain('vscode.postMessage({ type: "openProgram" })');
    const studioJs = read("../media/studio.js");
    expect(studioJs).toContain("{ type: item.action }");
    expect(studioJs).toContain('vscode.postMessage({ type: "openProgram" })');
    expect(parseStudioMessage({ type: "openProgram" })).toEqual({ type: "openProgram" });
    expect(parseCockpitMessage({ type: "openProgram" })).toEqual({ type: "openProgram" });
    expect(
      extension.match(/message\.type === "openProgram"[\s\S]{0,40}openProgram\(\)/g),
    ).toHaveLength(1);
    expect(extension).toMatch(/case "openProgram":\s*openProgram\(\)/);
  });

  it("aucune route morte openCatalog / chooseProfile côté webview", () => {
    expect(parseStudioMessage({ type: "openCatalog" })).toBeNull();
    expect(parseStudioMessage({ type: "chooseProfile" })).toBeNull();
    expect(extension).not.toMatch(/message\.type === "(openCatalog|chooseProfile)"/);
    for (const file of ["studio.js", "chat.js", "cockpit.js", "program.js"]) {
      expect(read(`../media/${file}`)).not.toMatch(/"(openCatalog|chooseProfile)"/);
    }
  });

  it("la Kill chain s'ouvre dans la colonne RedWidow, comme les autres panneaux", () => {
    expect(extension).not.toContain("ViewColumn.One");
  });
});
