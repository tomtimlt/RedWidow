import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createUiTranslator, type Locale, UI_EN } from "@redwidow/messages";
import { describe, expect, it } from "vitest";
import { parseWebviewMessage } from "../src/logic/approval.js";
import { findSlash, isSlashId, SLASH_COMMANDS, slashRegistry } from "../src/logic/slash.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const manifest = JSON.parse(read("../extension.manifest.json")) as {
  contributes: { commands: { command: string }[] };
};
const declared = new Set(manifest.contributes.commands.map((c) => c.command));

describe("registre des commandes « / »", () => {
  it("contient les 21 commandes prévues", () => {
    expect(SLASH_COMMANDS.map((c) => c.id)).toEqual([
      "clear",
      "nouveau",
      "sessions",
      "mission",
      "programme",
      "engagement",
      "killchain",
      "toile",
      "monitor",
      "rapport",
      "audit",
      "preuves",
      "preuve",
      "contexte",
      "cockpit",
      "terminal",
      "environnement",
      "reglages",
      "exporter",
      "outils",
      "aide",
    ]);
  });

  it("/mission ouvre le panneau Mission, /programme la fiche programme", () => {
    expect(findSlash("mission")?.command).toBe("redwidow.openMission");
    expect(findSlash("programme")?.command).toBe("redwidow.openProgram");
  });

  it("a des identifiants uniques, en minuscules sans accent", () => {
    const ids = SLASH_COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+$/);
  });

  it("chaque cible est une commande du manifeste (ou une action interne de l'hôte)", () => {
    for (const entry of SLASH_COMMANDS) {
      if (entry.command === null) expect(entry.id).toBe("clear");
      else expect(declared.has(entry.command), `${entry.id} → ${entry.command}`).toBe(true);
    }
  });

  it("n'envoie à la webview que des libellés : jamais la commande cible", () => {
    const registry = slashRegistry();
    expect(registry).toHaveLength(SLASH_COMMANDS.length);
    for (const entry of registry) {
      expect(Object.keys(entry).sort()).toEqual(["description", "id", "label"]);
      expect(entry.label).toBe(`/${entry.id}`);
    }
    expect(JSON.stringify(registry)).not.toContain("redwidow.");
  });

  it("chaque description a sa traduction anglaise", () => {
    for (const entry of SLASH_COMMANDS)
      expect(UI_EN[entry.description], entry.description).toBeTruthy();
  });
});

describe("refus d'un identifiant inconnu", () => {
  it("findSlash et isSlashId ne connaissent que le registre", () => {
    expect(findSlash("clear")).toMatchObject({ id: "clear", command: null });
    for (const bad of [
      "",
      "rm",
      "/clear",
      "CLEAR",
      "redwidow.openCockpit",
      3,
      null,
      {},
      ["aide"],
    ]) {
      expect(isSlashId(bad)).toBe(false);
      expect(findSlash(bad)).toBeNull();
    }
  });

  it("le protocole rejette un id inconnu, un champ en plus ou un texte libre", () => {
    expect(parseWebviewMessage({ type: "slash", id: "aide" })).toEqual({
      type: "slash",
      id: "aide",
    });
    expect(parseWebviewMessage({ type: "slash", id: "inconnu" })).toBeNull();
    expect(parseWebviewMessage({ type: "slash", id: "aide", args: ["--x"] })).toBeNull();
    expect(parseWebviewMessage({ type: "slash", command: "redwidow.openCockpit" })).toBeNull();
    expect(parseWebviewMessage({ type: "slash", text: "/aide" })).toBeNull();
  });
});

describe("autocomplétion de la webview", () => {
  const uiSource = read("../media/ui.js");
  const js = read("../media/chat.js");
  const ui = runInNewContext(`${uiSource}\nRedWidowUI`, {
    RedWidowI18n: { t: createUiTranslator(() => "fr" as Locale), getLocale: () => "fr" },
  }) as {
    slashQuery(text: string): string | null;
    safeSlashRegistry(items: unknown): { id: string }[];
    filterSlash(
      entries: { id: string; description: string }[],
      query: string,
      describe?: (text: string) => string,
    ): { id: string }[];
  };
  const entries = slashRegistry();

  it("s'ouvre sur « / » en début de saisie seulement", () => {
    expect(ui.slashQuery("/")).toBe("");
    expect(ui.slashQuery("/Kill")).toBe("kill");
    for (const text of ["", "a/", " /x", "/kill chain", "/x\n", "@/", "/é"])
      expect(ui.slashQuery(text), text).toBeNull();
  });

  it("filtre à la frappe : préfixes d'abord, puis sous-chaînes et descriptions", () => {
    expect(ui.filterSlash(entries, "").map((e) => e.id)).toHaveLength(21);
    const pre = ui.filterSlash(entries, "pre").map((e) => e.id);
    expect(pre.slice(0, 2)).toEqual(["preuves", "preuve"]);
    // « audit » arrive après : sa description (« Preuves et audit ») contient la requête.
    expect(pre).toContain("audit");
    expect(
      ui
        .filterSlash(entries, "t")
        .map((e) => e.id)
        .slice(0, 2),
    ).toEqual(["toile", "terminal"]);
    expect(ui.filterSlash(entries, "zzzz")).toEqual([]);
    // La description compte aussi (« sessions » : « Grille des sessions »).
    expect(ui.filterSlash(entries, "grille").map((e) => e.id)).toEqual(["sessions"]);
  });

  it("ignore un registre mal formé reçu de l'hôte", () => {
    expect(ui.safeSlashRegistry(null)).toEqual([]);
    const good = { id: "aide", label: "/aide", description: "Lanceur" };
    expect(
      ui.safeSlashRegistry([
        good,
        { id: "Bad", label: "/Bad", description: "x" },
        { id: "aide", label: "aide", description: "x" },
        { id: "x", label: "/x", description: 3 },
        null,
      ]),
    ).toEqual([good]);
  });

  it("accessibilité : listbox, options, aria-activedescendant ; ↑ ↓ Entrée Tab Échap", () => {
    const html = read("../src/logic/html.ts");
    expect(html).toContain('id="slash-list" role="listbox"');
    expect(js).toContain('btn.setAttribute("role", "option")');
    expect(js).toContain('input.setAttribute("aria-activedescendant", btn.id)');
    expect(js).toContain('input.removeAttribute("aria-activedescendant")');
    const start = js.indexOf("if (slashOpen()) {\n      if (e.key");
    const keys = js.slice(start, js.indexOf("if (mentionOpen()) {", start));
    for (const key of ['"Escape"', '"ArrowUp"', '"ArrowDown"', '"Tab"', '"Enter"'])
      expect(keys, key).toContain(key);
  });

  it("n'exécute jamais le texte saisi : seul l'identifiant du registre part", () => {
    const start = js.indexOf("function runSlash(id)");
    const body = js.slice(start, js.indexOf("\n  }\n", start));
    expect(body).toContain('type: "slash", id');
    expect(body).toContain("slashEntries.some");
    expect(body).not.toContain("input.value }");
    expect(js).not.toContain('id="cmd-clear"');
  });

  it("« Commandes » n'est plus dans le menu « + »", () => {
    const html = read("../src/logic/html.ts");
    expect(html).not.toContain('id="slash-btn"');
    expect(js).not.toContain("slash-btn");
  });
});

describe("/nouveau : libellé explicite", () => {
  it("annonce une conversation libre sans outils, id et commande inchangés", () => {
    const entry = SLASH_COMMANDS.find((c) => c.id === "nouveau");
    expect(entry?.description).toBe("Conversation libre dans un onglet (sans outils)");
    expect(entry?.command).toBe("redwidow.openChat");
  });
});
