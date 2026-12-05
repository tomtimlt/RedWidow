import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseWebviewMessage } from "../src/logic/approval.js";
import {
  parseWelcomeAction,
  WELCOME_ACTIONS,
  WELCOME_MAX,
  type WelcomeState,
  welcomeSuggestions,
} from "../src/logic/welcome.js";

const READY: WelcomeState = {
  hasProvider: true,
  hasProject: true,
  programEmpty: false,
  runningContainers: [],
  hasLastSession: false,
};
const state = (patch: Partial<WelcomeState>): WelcomeState => ({ ...READY, ...patch });

describe("suggestions d'accueil", () => {
  it("sans fournisseur : configurer en premier", () => {
    expect(welcomeSuggestions(state({ hasProvider: false }))[0]).toEqual({
      kind: "action",
      action: "configure-provider",
    });
  });

  it("sans projet : créer un projet, pas de fiche ni de Kill chain", () => {
    const list = welcomeSuggestions(state({ hasProject: false, programEmpty: true }));
    expect(list).toEqual([{ kind: "action", action: "create-project" }]);
  });

  it("fiche programme vide : la remplir", () => {
    expect(welcomeSuggestions(state({ programEmpty: true }))[0]).toEqual({
      kind: "action",
      action: "fill-program",
    });
  });

  it("conteneur en marche : l'explorer, avec son nom", () => {
    expect(welcomeSuggestions(state({ runningContainers: ["htb1", "lab"] }))[0]).toEqual({
      kind: "prompt",
      code: "explore-container",
      name: "htb1",
    });
  });

  it("un nom de conteneur invalide n'est jamais proposé", () => {
    const list = welcomeSuggestions(state({ runningContainers: ["a b; rm -rf /", "../x"] }));
    expect(list.some((s) => s.kind === "prompt" && s.code === "explore-container")).toBe(false);
  });

  it("sinon : reprendre la dernière session, puis les prochaines étapes de la Kill chain", () => {
    expect(welcomeSuggestions(state({ hasLastSession: true }))).toEqual([
      { kind: "action", action: "resume-session" },
      { kind: "prompt", code: "killchain-next" },
    ]);
    expect(welcomeSuggestions(READY)).toEqual([{ kind: "prompt", code: "killchain-next" }]);
  });

  it("respecte la priorité et plafonne à 4", () => {
    const all = welcomeSuggestions({
      hasProvider: false,
      hasProject: true,
      programEmpty: true,
      runningContainers: ["htb1"],
      hasLastSession: true,
    });
    expect(all).toHaveLength(WELCOME_MAX);
    expect(all).toEqual([
      { kind: "action", action: "configure-provider" },
      { kind: "action", action: "fill-program" },
      { kind: "prompt", code: "explore-container", name: "htb1" },
      { kind: "action", action: "resume-session" },
    ]);
  });

  it("n'inclut aucun texte d'affichage : seulement des codes", () => {
    const list = welcomeSuggestions({ ...READY, hasProvider: false, runningContainers: ["htb1"] });
    for (const item of list) {
      const codes = [item.kind, item.kind === "action" ? item.action : item.code];
      for (const code of codes) expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });
});

describe("actions d'accueil : validation par l'hôte", () => {
  it("accepte chaque identifiant connu et ignore le reste", () => {
    for (const action of WELCOME_ACTIONS) {
      expect(parseWelcomeAction(action)).toBe(action);
      expect(parseWebviewMessage({ type: "welcomeAction", action })).toEqual({
        type: "welcomeAction",
        action,
      });
    }
    for (const bad of ["", "open-everything", "../x", 3, null, undefined, {}, ["create-project"]]) {
      expect(parseWelcomeAction(bad)).toBeNull();
      expect(parseWebviewMessage({ type: "welcomeAction", action: bad })).toBeNull();
    }
  });

  it("refuse un champ supplémentaire (aucun argument transmis)", () => {
    expect(
      parseWebviewMessage({ type: "welcomeAction", action: "create-project", path: "/etc" }),
    ).toBeNull();
    expect(parseWebviewMessage({ type: "welcomeAction" })).toBeNull();
  });
});

describe("accueil de la webview", () => {
  const js = readFileSync(new URL("../media/chat.js", import.meta.url), "utf8");

  it("n'a plus d'exemples génériques et ne code que des suggestions de l'hôte", () => {
    expect(js).not.toContain("exampleKeys");
    expect(js).toContain("safeWelcome(message.suggestions)");
  });

  it("un prompt remplit la saisie sans jamais envoyer", () => {
    const start = js.indexOf("b.dataset.suggestion");
    const click = js.slice(start, js.indexOf("list.append(b)", start));
    expect(click).toContain("input.value = text");
    expect(click).not.toContain('type: "send"');
    expect(click).toContain('type: "welcomeAction"');
  });
});
