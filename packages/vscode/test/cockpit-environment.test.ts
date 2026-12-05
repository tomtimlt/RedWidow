import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { createUiTranslator } from "@redwidow/messages";
import { afterAll, describe, expect, it } from "vitest";
import { loadCockpitView, parseCockpitMessage } from "../src/logic/cockpit.js";
import { findSlash } from "../src/logic/slash.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// Un vrai dossier : la compatibilité (projet dans le partage du conteneur) compare des chemins réels.
const workspace = realpathSync(mkdtempSync(join(tmpdir(), "cockpit-env-")));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

const docker = (n: string) => (n === "docker" ? "/d/docker" : null);
const project = (containers: string[]) => ({
  activeId: "p1",
  projects: [{ id: "p1", name: "a", workspace, containers }],
});
const row = (name: string, state: "running" | "stopped", workspace?: string) => ({
  name,
  state,
  image: "i:1",
  family: "exegol" as const,
  ...(workspace !== undefined && { workspace }),
});

describe("état de l'environnement dans la vue du Cockpit", () => {
  it("sans Docker : projet absent, non lié, ou Docker indisponible", async () => {
    const env = async (file: ReturnType<typeof project> | null) =>
      (await loadCockpitView({ resolveBin: () => null, readProj: async () => file })).environment;
    expect(await env(null)).toBe("unregistered");
    expect(await env(project([]))).toBe("unlinked");
    expect(await env(project(["a"]))).toBe("docker-unavailable");
    // Un fichier de projets illisible ne bloque pas la vue : l'état reste calculable.
    expect(
      (
        await loadCockpitView({
          resolveBin: () => null,
          readProj: async () => {
            throw new Error("illisible");
          },
        })
      ).environment,
    ).toBe("unregistered");
  });

  it("démon injoignable : Docker indisponible", async () => {
    const view = await loadCockpitView({
      resolveBin: docker,
      readProj: async () => project(["a"]),
      createDocker: () => ({
        listLabelPrefix: async () => {
          throw new Error("démon");
        },
      }),
    });
    expect(view.environment).toBe("docker-unavailable");
  });

  it("démon joignable : conteneur introuvable, arrêté ou prêt", async () => {
    const env = async (names: string[], rows: ReturnType<typeof row>[]) =>
      (
        await loadCockpitView({
          resolveBin: docker,
          readProj: async () => project(names),
          createDocker: () => ({ listLabelPrefix: async () => rows }),
        })
      ).environment;
    expect(await env(["a"], [])).toBe("missing");
    expect(await env([], [row("a", "running", workspace)])).toBe("unlinked");
    // Arrêté et ne voyant pas le dossier du projet : incompatible, jamais « prêt ».
    expect(await env(["a"], [row("a", "stopped")])).toBe("incompatible");
    expect(await env(["a"], [row("a", "running", workspace)])).toBe("ready");
  });

  it("projet illisible : état inconnu", async () => {
    const { CodedError } = await import("@redwidow/core");
    const view = await loadCockpitView({
      resolveBin: docker,
      readProj: async () => {
        throw new CodedError("project.invalid", {});
      },
    });
    expect(view.environment).toBe("unknown");
  });
});

/** Nœud minimal : assez de DOM pour exécuter `cockpit.js`. */
class Node {
  children: Node[] = [];
  listeners = new Map<string, () => void>();
  attributes = new Map<string, string>();
  id = "";
  className = "";
  textContent = "";
  title = "";
  tabIndex = 0;
  focused = false;
  scrolled = false;
  constructor(readonly tag: string) {}
  get firstChild() {
    return this.children[0];
  }
  append(...nodes: Node[]) {
    this.children.push(...nodes);
  }
  removeChild(node: Node) {
    this.children = this.children.filter((n) => n !== node);
  }
  setAttribute(key: string, value: string) {
    this.attributes.set(key, value);
  }
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, listener);
  }
  click() {
    this.listeners.get("click")?.();
  }
  focus() {
    this.focused = true;
  }
  scrollIntoView() {
    this.scrolled = true;
  }
  find(predicate: (node: Node) => boolean): Node | undefined {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const found = child.find(predicate);
      if (found) return found;
    }
    return undefined;
  }
  findAll(predicate: (node: Node) => boolean): Node[] {
    return [
      ...(predicate(this) ? [this] : []),
      ...this.children.flatMap((child) => child.findAll(predicate)),
    ];
  }
  text(): string {
    return this.textContent + this.children.map((child) => child.text()).join("");
  }
}

const page = () => {
  const main = new Node("main");
  const sent: unknown[] = [];
  let receive: (event: { data: unknown }) => void = () => {};
  runInNewContext(read("../media/cockpit.js"), {
    RedWidowI18n: {
      t: createUiTranslator(() => "fr"),
      getLocale: () => "fr",
      setLocale() {},
      applyStatic() {},
    },
    acquireVsCodeApi: () => ({ postMessage: (message: unknown) => sent.push(message) }),
    document: {
      getElementById: (id: string) => (id === "main" ? main : main.find((n) => n.id === id)),
      querySelectorAll: () => [],
      createElement: (tag: string) => new Node(tag),
    },
    window: {
      RedWidowIcons: { create: () => new Node("svg") },
      addEventListener: (_type: string, listener: typeof receive) => {
        receive = listener;
      },
    },
  });
  const view = (environment?: unknown, extra: object = {}) => ({
    type: "view",
    docker: "present",
    exegol: "present",
    daemon: "reachable",
    linked: "none",
    containers: [],
    ...(environment !== undefined && { environment }),
    ...extra,
  });
  const send = (data: unknown) => receive({ data });
  const find = (id: string) => main.find((n) => n.id === id);
  const observed = () =>
    (find("cockpit-environment-nodes")?.children ?? []).map((n) => n.children[0]?.textContent);
  return { main, sent, send, view, find, observed };
};

describe("section Environnement du Cockpit", () => {
  it("affiche l'état, sous le bandeau système, avec le graphe des observations", () => {
    const p = page();
    p.send(p.view("unlinked"));
    const section = p.find("cockpit-environment");
    expect(section?.tag).toBe("section");
    expect(section?.attributes.get("aria-labelledby")).toBe("cockpit-environment-title");
    expect(p.find("cockpit-environment-text")?.textContent).toBe(
      "Projet ouvert · aucun conteneur associé",
    );
    expect(p.find("cockpit-environment-text")?.attributes.get("role")).toBe("status");
    expect(p.find("cockpit-environment-graph")).toBeDefined();
    expect(p.observed()).toEqual(["Projet ouvert · aucun conteneur associé"]);
    const order = p.main.children.map((n) => n.className);
    expect(order.findIndex((c) => c.includes("cockpit-status"))).toBeLessThan(
      order.findIndex((c) => c.includes("cockpit-environment")),
    );
  });

  it("n'ajoute une observation qu'au changement d'état, et enregistre chaque vérification", () => {
    const p = page();
    p.send(p.view("unlinked"));
    p.send(p.view("unlinked"));
    expect(p.observed()).toHaveLength(1);
    // Actualisation : une observation « vérification » qui se termine à la vue suivante.
    p.send({ type: "view", loading: true });
    p.send(p.view("ready"));
    expect(p.observed()).toEqual([
      "Projet ouvert · aucun conteneur associé",
      "Vérification de l’environnement…",
      "Environnement prêt",
    ]);
    const check = p.find("cockpit-environment-nodes")?.children[1];
    expect(check?.className).toContain("finished");
    expect(check?.text()).toContain("Vérification terminée");
  });

  it("borne le journal à 30 observations", () => {
    const p = page();
    for (let i = 0; i < 40; i++) {
      p.send(p.view(i % 2 === 0 ? "ready" : "stopped"));
    }
    expect(p.observed()).toHaveLength(30);
  });

  it("ne rend ni état ni observation pour un code inconnu ou « checking » envoyé tel quel", () => {
    const p = page();
    p.send(p.view("<img src=x>"));
    p.send(p.view("checking"));
    p.send(p.view(42));
    expect(p.find("cockpit-environment-text")).toBeUndefined();
    expect(p.observed()).toEqual([]);
    expect(p.find("cockpit-environment")).toBeDefined();
  });

  it("Réessayer (Docker indisponible ou état inconnu) relance la vérification par `refresh`", () => {
    for (const status of ["docker-unavailable", "unknown"]) {
      const p = page();
      p.send(p.view(status));
      p.find("cockpit-environment-retry")?.click();
      expect(p.sent).toContainEqual({ type: "refresh" });
    }
    const ready = page();
    ready.send(ready.view("ready"));
    expect(ready.find("cockpit-environment-retry")).toBeUndefined();
  });

  it("amène la section à l'écran sur demande de l'hôte, avant ou après la première vue", () => {
    const early = page();
    early.send({ type: "focusSection", section: "environment" });
    early.send(early.view("ready"));
    const title = early.find("cockpit-environment-title");
    expect(title?.focused).toBe(true);
    expect(title?.scrolled).toBe(true);
    const late = page();
    late.send(late.view("ready"));
    late.send({ type: "focusSection", section: "environment" });
    expect(late.find("cockpit-environment-title")?.focused).toBe(true);
    // Section inconnue : ignorée.
    const other = page();
    other.send(other.view("ready"));
    other.send({ type: "focusSection", section: "../../etc" });
    expect(other.find("cockpit-environment-title")?.focused).toBe(false);
  });
});

describe("parité : chaque action de l'ancienne page Environnement existe dans le Cockpit", () => {
  // Ancienne page du chat : « Retour au chat », « Réessayer », « Voir dans le Cockpit », graphe.
  it("Réessayer → message `refresh` du Cockpit ; Voir dans le Cockpit → la section elle-même", () => {
    expect(parseCockpitMessage({ type: "refresh" })).toEqual({ type: "refresh" });
    const js = read("../media/cockpit.js");
    expect(js).toContain('vscode.postMessage({ type: "refresh" })');
    expect(js).toContain("buildEnvironment(view)");
    expect(js).toContain("Graphe de l’environnement");
    // Les actions qui menaient au Cockpit (lier, démarrer, créer) y sont déjà : cartes et création.
    for (const type of ["link", "start", "stop"]) {
      expect(parseCockpitMessage({ type, name: "c" }), type).toEqual({ type, name: "c" });
    }
    expect(js).toContain("cockpit-create-toggle");
  });

  it("le chat n'a plus de page : /environnement ouvre le Cockpit sur la section", () => {
    const entry = findSlash("environnement");
    expect(entry?.command).toBe("redwidow.openCockpit");
    expect(entry?.cockpitSection).toBe("environment");
    const source = read("../src/extension/extension.ts");
    expect(source).toContain("openCockpit(false, entry.cockpitSection)");
    expect(source).toContain(
      'postCockpit({ type: "focusSection", section: cockpitSectionPending })',
    );
  });

  it("la suggestion d'accueil « pas de fournisseur » ouvre les Réglages (Fournisseurs)", () => {
    const source = read("../src/extension/extension.ts");
    const start = source.indexOf('case "configure-provider":');
    expect(source.slice(start, start + 120)).toContain('openStudio("providers")');
  });

  it("aucune lecture de l'environnement du poste : la section ne dépend que de la vue Docker et du projet", () => {
    const js = read("../media/cockpit.js");
    expect(js).not.toMatch(/process\.env|env\b.*\bread/);
    const ts = read("../src/logic/project-environment.ts");
    expect(ts).not.toContain("process.env");
  });
});
