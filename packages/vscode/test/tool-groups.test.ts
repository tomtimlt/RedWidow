import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { ACTIVITY_VALUE_MAX } from "@redwidow/core";
import { createUiTranslator, type Locale } from "@redwidow/messages";
import { describe, expect, it } from "vitest";
import { createChatState, toolActionView } from "../src/logic/chat.js";

const uiSource = readFileSync(new URL("../media/ui.js", import.meta.url), "utf8");

const loadUi = (locale: () => Locale) =>
  runInNewContext(`${uiSource}\nRedWidowUI`, {
    RedWidowI18n: { t: createUiTranslator(locale), getLocale: locale },
  }) as { toolGroupSummary(items: unknown[]): string };

const call = (verb: string, kind: string, value: string) => ({
  kind: "tool",
  action: { verb, target: { kind, value }, detail: null },
});

describe("résumé des groupes d'outils", () => {
  const ui = loadUi(() => "fr");

  it("lecture seule : « Lit 2 fichiers »", () => {
    expect(
      ui.toolGroupSummary([call("read", "file", "/a.ts"), call("read", "file", "/b.ts")]),
    ).toBe("Lit 2 fichiers");
    expect(ui.toolGroupSummary([call("read", "file", "/a.ts")])).toBe("Lit 1 fichier");
  });

  it("deux lectures du même fichier ne comptent que pour un fichier", () => {
    expect(
      ui.toolGroupSummary([call("read", "file", "/a.ts"), call("read", "file", "/a.ts")]),
    ).toBe("Lit 1 fichier");
  });

  it("mélange avec cible hôte : « Lit 2 fichiers · appelle shop.local »", () => {
    expect(
      ui.toolGroupSummary([
        call("read", "file", "/a.ts"),
        call("read", "file", "/b.ts"),
        call("fetch", "host", "shop.local"),
        call("fetch", "host", "shop.local"),
      ]),
    ).toBe("Lit 2 fichiers · appelle shop.local");
  });

  it("plusieurs hôtes, commandes et recherches sont comptés", () => {
    expect(
      ui.toolGroupSummary([
        call("fetch", "host", "a.local"),
        call("fetch", "host", "b.local"),
        call("execute", "command", "ls"),
        call("execute", "command", "pwd"),
        call("search", "query", "price"),
      ]),
    ).toBe("Appelle 2 hôtes · lance 2 commandes · fait 1 recherche");
  });

  it("au-delà de 3 segments : « +N »", () => {
    expect(
      ui.toolGroupSummary([
        call("read", "file", "/a"),
        call("write", "file", "/b"),
        call("execute", "command", "ls"),
        call("fetch", "host", "shop.local"),
        call("delegate", "agent", "recon"),
      ]),
    ).toBe("Lit 1 fichier · modifie 1 fichier · lance 1 commande · +2");
  });

  it("un élément sans action valide compte comme « autre » ; un verbe inconnu est ramené à « autre »", () => {
    expect(ui.toolGroupSummary([{ kind: "tool" }])).toBe("Utilise 1 outil");
    expect(ui.toolGroupSummary([call("rm-rf", "file", "/x"), { kind: "tool", action: 3 }])).toBe(
      "Utilise 2 outils",
    );
    expect(ui.toolGroupSummary([call("other", "tool", "exegol")])).toBe("Utilise exegol");
  });

  it("plafonne une valeur trop longue reçue de l'hôte", () => {
    const long = "h".repeat(500);
    const text = ui.toolGroupSummary([call("fetch", "host", long)]);
    expect(text).toBe(`Appelle ${"h".repeat(ACTIVITY_VALUE_MAX)}`);
  });

  it("existe aussi en anglais", () => {
    let locale: Locale = "en";
    const en = loadUi(() => locale);
    expect(
      en.toolGroupSummary([
        call("read", "file", "/a"),
        call("read", "file", "/b"),
        call("fetch", "host", "shop.local"),
      ]),
    ).toBe("Reads 2 files · calls shop.local");
    locale = "fr";
  });
});

describe("action jointe aux éléments d'outil par l'hôte", () => {
  const request = (tool: string, input: Record<string, unknown>) => {
    const state = createChatState();
    state.event({
      kind: "tool.requested",
      toolUseId: "t1",
      tool,
      input,
      id: "e1",
      runId: "r",
    } as never);
    const item = state.view().items[0];
    if (item?.kind !== "tool") throw new Error("élément d'outil attendu");
    return item;
  };

  it("classe via classifyTool : verbe, cible et détail", () => {
    expect(request("Read", { file_path: "/srv/shop/a.json" }).action).toEqual({
      verb: "read",
      target: { kind: "file", value: "/srv/shop/a.json" },
      detail: null,
    });
    expect(
      request("Bash", { command: "curl -X PUT https://shop.local/api/products/1" }).action,
    ).toEqual({
      verb: "fetch",
      target: { kind: "host", value: "shop.local" },
      detail: "PUT /api/products/1",
    });
  });

  it("n'ajoute que verbe, cible et détail : ni l'entrée brute ni un secret de la commande", () => {
    const secret = "tok_super_secret_123";
    const item = request("Bash", {
      command: `curl -H "Authorization: Bearer ${secret}" https://shop.local/api`,
    });
    expect(Object.keys(item.action).sort()).toEqual(["detail", "target", "verb"]);
    expect(Object.keys(item.action.target).sort()).toEqual(["kind", "value"]);
    expect(JSON.stringify(item.action)).not.toContain(secret);
  });

  it("plafonne la valeur (ACTIVITY_VALUE_MAX) et retire les contrôles", () => {
    const item = request("Read", {
      file_path: `/src${String.fromCharCode(0x202e)}/fichier${String.fromCharCode(7)}${"d/".repeat(200)}`,
    });
    expect(item.action.target.value.length).toBeLessThanOrEqual(ACTIVITY_VALUE_MAX);
    expect(item.action.target.value).not.toContain(String.fromCharCode(0x202e));
    expect(item.action.target.value).not.toContain(String.fromCharCode(7));
    expect(toolActionView("Read", { file_path: "x".repeat(1000) }).target.value).toHaveLength(
      ACTIVITY_VALUE_MAX,
    );
  });
});
