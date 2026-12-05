import { describe, expect, it } from "vitest";
import { parseWindows, WINDOW_CAP } from "../src/logic/windows.js";

describe("parseWindows", () => {
  it("garde une liste valide et ignore redwidow.layout", () => {
    expect(
      parseWindows([
        { kind: "chat", chatId: "c2" },
        { kind: "terminal", container: "exegol-htb1" },
        { kind: "cockpit" },
        { kind: "settings" },
        { kind: "mission", tab: "toile" },
      ]),
    ).toEqual([
      { kind: "chat", chatId: "c2" },
      { kind: "terminal", container: "exegol-htb1" },
      { kind: "cockpit" },
      { kind: "settings" },
      { kind: "mission", tab: "toile" },
    ]);
    expect(parseWindows({ kind: "editor" })).toEqual([]);
  });

  it("refuse les formes invalides, le chat latéral, terminal chatId et les singletons doublés", () => {
    expect(
      parseWindows([
        null,
        { kind: "layout" },
        { kind: "chat" },
        { kind: "chat", chatId: "sidebar" },
        { kind: "chat", chatId: "../x" },
        { kind: "chat", chatId: "c2", extra: 1 },
        { kind: "cockpit", chatId: "c2" },
        { kind: "cockpit" },
        { kind: "cockpit" },
        { kind: "terminal", chatId: "c3" },
        { kind: "terminal", container: "" },
        { kind: "terminal", container: "bad name" },
        "chat",
      ]),
    ).toEqual([{ kind: "cockpit" }]);
  });

  it("mission : onglet de la liste fermée seulement, forme exacte, singleton", () => {
    for (const tab of ["overview", "killchain", "toile", "evidence", "report"])
      expect(parseWindows([{ kind: "mission", tab }])).toEqual([{ kind: "mission", tab }]);
    expect(
      parseWindows([
        { kind: "mission" },
        { kind: "mission", tab: "inconnu" },
        { kind: "mission", tab: 3 },
        { kind: "mission", tab: "report", extra: 1 },
        { kind: "mission", tab: "report", chatId: "c2" },
        { kind: "mission", tab: "report" },
        { kind: "mission", tab: "toile" },
      ]),
    ).toEqual([{ kind: "mission", tab: "report" }]);
  });

  it("les anciennes entrées killchain et toile rouvrent la Mission sur l'onglet correspondant", () => {
    expect(parseWindows([{ kind: "killchain" }])).toEqual([{ kind: "mission", tab: "killchain" }]);
    expect(parseWindows([{ kind: "toile" }])).toEqual([{ kind: "mission", tab: "toile" }]);
    // Un seul panneau Mission : la première entrée (ancienne ou nouvelle) l'emporte.
    expect(
      parseWindows([{ kind: "killchain" }, { kind: "toile" }, { kind: "mission", tab: "report" }]),
    ).toEqual([{ kind: "mission", tab: "killchain" }]);
    expect(parseWindows([{ kind: "killchain", chatId: "c2" }])).toEqual([]);
    expect(parseWindows([{ kind: "toile", tab: "toile" }])).toEqual([]);
  });

  it("mission : sous-onglet mémorisé, validé contre l'onglet", () => {
    expect(parseWindows([{ kind: "mission", tab: "toile", sub: "list" }])).toEqual([
      { kind: "mission", tab: "toile", sub: "list" },
    ]);
    expect(parseWindows([{ kind: "mission", tab: "toile", sub: "graph" }])).toEqual([
      { kind: "mission", tab: "toile", sub: "graph" },
    ]);
    // Sous-onglet inconnu ou d'un autre onglet : entrée ignorée.
    expect(parseWindows([{ kind: "mission", tab: "toile", sub: "project" }])).toEqual([]);
    expect(parseWindows([{ kind: "mission", tab: "report", sub: "list" }])).toEqual([]);
    expect(parseWindows([{ kind: "mission", tab: "toile", sub: 3 }])).toEqual([]);
  });

  it("l'ancienne entrée monitor rouvre la Mission › Toile en mode Liste", () => {
    expect(parseWindows([{ kind: "monitor" }])).toEqual([
      { kind: "mission", tab: "toile", sub: "list" },
    ]);
    // Un seul panneau Mission : la première entrée l'emporte, qu'elle soit ancienne ou nouvelle.
    expect(parseWindows([{ kind: "monitor" }, { kind: "killchain" }])).toEqual([
      { kind: "mission", tab: "toile", sub: "list" },
    ]);
    expect(parseWindows([{ kind: "mission", tab: "report" }, { kind: "monitor" }])).toEqual([
      { kind: "mission", tab: "report" },
    ]);
    expect(parseWindows([{ kind: "monitor", chatId: "c2" }])).toEqual([]);
  });

  it("accepte le nom réel du conteneur et refuse un cinquième doublon", () => {
    const four = Array.from({ length: 4 }, () => ({
      kind: "terminal" as const,
      container: "my.box:tag/v1",
    }));
    expect(parseWindows(four)).toHaveLength(4);
    expect(parseWindows([...four, { kind: "terminal", container: "my.box:tag/v1" }])).toHaveLength(
      4,
    );
  });

  it("plafonne la liste", () => {
    const raw = Array.from({ length: WINDOW_CAP + 5 }, (_, i) => ({
      kind: "terminal",
      container: `c${i}`,
    }));
    expect(parseWindows(raw)).toHaveLength(WINDOW_CAP);
  });
});
