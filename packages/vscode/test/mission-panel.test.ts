import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  engagementHtml,
  injectMissionNav,
  killchainHtml,
  missionNavHtml,
  programHtml,
  studioHtml,
  toileHtml,
  viewerHtml,
} from "../src/logic/html.js";
import { MISSION_TABS, missionTarget } from "../src/logic/mission.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (p: string) => readFileSync(join(here, "..", p), "utf8");
const source = read("src/extension/extension.ts");

const opts = {
  nonce: "abc123",
  cspSource: "https://x.vscode-cdn.net",
  scriptUri: "https://x.vscode-cdn.net/media/page.js",
  styleUri: "https://x.vscode-cdn.net/media/css/page.css",
  uiUri: "https://x.vscode-cdn.net/media/ui.js",
};
const NAV_URI = "https://x.vscode-cdn.net/media/mission-nav.js";
const PAGES: Record<string, string> = {
  program: programHtml(opts),
  engagement: engagementHtml(opts),
  killchain: killchainHtml(opts),
  toile: toileHtml(opts),
  report: viewerHtml({ ...opts, kind: "report" }),
  studio: studioHtml(opts),
};

describe("missionNavHtml", () => {
  it("liste les cinq onglets, marque l'onglet courant et rien d'inline", () => {
    const html = missionNavHtml(missionTarget("killchain"));
    for (const tab of MISSION_TABS) expect(html).toContain(`data-mission-tab="${tab}"`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/data-mission-tab="killchain" aria-current="page"/);
    // Un onglet sans sous-onglets n'a pas de second niveau.
    expect(html).not.toContain("mission-subs");
    expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
  });

  it("Vue d'ensemble : second niveau Projet, Fiche programme, Engagement, Comptes de test", () => {
    const html = missionNavHtml(missionTarget("overview", "engagement"));
    for (const sub of ["project", "program", "engagement", "accounts"])
      expect(html).toContain(`data-mission-sub="${sub}"`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(2);
    expect(html).toMatch(/data-mission-sub="engagement" aria-current="page"/);
  });

  it("traduit selon la langue et échappe les libellés", () => {
    const en = missionNavHtml(missionTarget("overview", "program"), "en");
    expect(en).toContain(">Overview<");
    expect(en).toContain('aria-label="Mission navigation"');
    expect(missionNavHtml(missionTarget("toile"))).toContain(
      'data-i18n="Vue d&#39;ensemble">Vue d\'ensemble<',
    );
  });
});

describe("injectMissionNav", () => {
  it("pose la barre en tête du corps et le script juste avant celui de la page, sous le même nonce", () => {
    for (const [name, html] of Object.entries(PAGES)) {
      const out = injectMissionNav(html, { target: missionTarget("toile"), navScriptUri: NAV_URI });
      expect(out, name).toMatch(/<body[^>]* data-mission-tab="toile">\n<nav id="mission-nav"/);
      const scripts = [...out.matchAll(/<script nonce="abc123" src="([^"]+)"><\/script>/g)].map(
        (m) => m[1],
      );
      // Le script de la barre précède le dernier script (celui de la page).
      expect(scripts.at(-2), name).toBe(NAV_URI);
      expect(scripts.at(-1), name).toBe(opts.scriptUri);
      expect(
        scripts.filter((u) => u === NAV_URI),
        name,
      ).toHaveLength(1);
      // CSP inchangée, aucun style ni gestionnaire inline ajoutés.
      const csp = (h: string) => /Content-Security-Policy" content="([^"]+)"/.exec(h)?.[1];
      expect(csp(out), name).toBe(csp(html));
      expect(out, name).not.toMatch(/\sstyle=|\son[a-z]+=/);
    }
  });

  it("refuse une page sans nonce, sans corps ou sans script, et une URI de script douteuse", () => {
    const base = PAGES.killchain ?? "";
    const target = missionTarget("report");
    expect(() => injectMissionNav("<body></body>", { target, navScriptUri: NAV_URI })).toThrow();
    expect(() =>
      injectMissionNav(base.replace(/script-src 'nonce-[^']+'/, "script-src 'none'"), {
        target,
        navScriptUri: NAV_URI,
      }),
    ).toThrow();
    expect(() => injectMissionNav(base, { target, navScriptUri: 'x" onload="evil' })).toThrow();
  });
});

describe("mission-nav.js", () => {
  const js = read("media/mission-nav.js");

  /** Exécute le script avec un faux document : un seul bouton cliquable. */
  const run = (attrs: Record<string, string>) => {
    const posted: unknown[] = [];
    let click: ((event: unknown) => void) | undefined;
    class FakeElement {
      closest() {
        return button;
      }
    }
    const button = Object.assign(new FakeElement(), {
      getAttribute: (name: string) => attrs[name] ?? null,
    });
    const nav = {
      addEventListener: (_: string, cb: (event: unknown) => void) => {
        click = cb;
      },
      contains: () => true,
    };
    const scope: Record<string, unknown> = {};
    new Function("document", "globalThis", "acquireVsCodeApi", "Element", js)(
      { getElementById: () => nav },
      scope,
      () => ({ postMessage: (m: unknown) => posted.push(m) }),
      FakeElement,
    );
    click?.({ target: button });
    return { posted, scope };
  };

  it("n'envoie que { type, tab, sub } et partage l'instance de l'API avec la page", () => {
    const { posted, scope } = run({
      "data-mission-tab": "overview",
      "data-mission-sub": "engagement",
    });
    expect(posted).toEqual([{ type: "missionNav", tab: "overview", sub: "engagement" }]);
    expect(scope.RedWidowMissionApi).toBeDefined();
    expect(run({ "data-mission-tab": "report" }).posted).toEqual([
      { type: "missionNav", tab: "report" },
    ]);
  });

  it("ne renvoie rien pour l'onglet déjà affiché", () => {
    expect(run({ "data-mission-tab": "report", "aria-current": "page" }).posted).toEqual([]);
  });

  it("aucun gestionnaire inline, aucun style, pas de second appel direct à l'API dans les pages", () => {
    expect(js).not.toMatch(/\.on[a-z]+\s*=|setAttribute\(\s*["']on|\.style\b|innerHTML/);
    for (const page of ["toile", "viewer", "program", "engagement", "studio"])
      expect(read(`media/${page}.js`)).toContain(
        "globalThis.RedWidowMissionApi ?? acquireVsCodeApi()",
      );
  });
});

describe("panneau Mission (câblage de l'hôte)", () => {
  const section = (from: string, to: string) => {
    const start = source.indexOf(from);
    expect(start, from).toBeGreaterThan(0);
    return source.slice(start, source.indexOf(to, start));
  };

  it("un seul panneau Mission, un seul viewType, ouvert par la commande openMission", () => {
    expect(source.match(/"redwidow\.mission"/g)).toHaveLength(1);
    expect(source).toContain('registerCommand("redwidow.openMission", () => openMission())');
    const open = section("const openMission = ", "const openProgram = ");
    expect(open).toContain("if (missionPanel) {");
    expect(open).toContain("missionPanel.reveal()");
  });

  it("les anciennes commandes ouvrent la Mission sur le bon onglet", () => {
    for (const [fn, target] of [
      ["openProgram", 'missionTarget("overview", "program")'],
      ["openEngagement", 'missionTarget("overview", "engagement")'],
      ["openKillchain", 'missionTarget("killchain")'],
      ["openToile", 'missionTarget("toile", "graph")'],
    ])
      expect(source).toContain(`const ${fn} = () => openMission(${target});`);
    expect(source).toContain('openMission(missionTarget("report"), expectedProjectId)');
    // Monitor : sa Liste est un sous-onglet de la Toile (lot 12) ; l'ancien panneau n'est plus ouvert.
    expect(source).toContain(
      'const openMonitor = () => openMission(missionTarget("toile", "list"));',
    );
    expect(source).not.toContain("openMonitorPanel");
  });

  it("missionNav est validé par la liste fermée avant d'être transmis à la page", () => {
    const nav = section("const withMissionNav = ", "const showMissionTarget = ");
    expect(nav).toContain("parseMissionNav(raw)");
    expect(nav.indexOf("parseMissionNav(raw)")).toBeLessThan(nav.indexOf("host.onMessage(raw)"));
  });

  it("la navigation démonte la page courante avant de monter la suivante, et rend les singletons", () => {
    const show = section("const showMissionTarget = ", "const openMission = ");
    expect(show.indexOf("releaseMission()")).toBeLessThan(show.indexOf("make()"));
    expect(show).toContain("attachPage(panel, withMissionNav(page.host, shown))");
    const release = section("const releaseMission = ", "const prepareMissionPage = ");
    expect(release.indexOf("mount.detach()")).toBeLessThan(release.indexOf("release()"));
  });

  it("la disposition de la Toile (cache toileViews) survit à un changement d'onglet", () => {
    const prepare = section("const prepareMissionPage = ", "const withMissionNav = ");
    expect(prepare).not.toContain("toileViews");
    expect(prepare).toContain("if (toilePanel === panel) toilePanel = undefined;");
  });

  it("la restauration rouvre la Mission sur l'onglet mémorisé ; les anciennes entrées sont converties par parseWindows", () => {
    expect(source).toContain('else if (entry.kind === "mission" && entry.tab)');
    expect(source).toContain("openMission(missionTarget(entry.tab, entry.sub));");
    expect(source).toContain(
      'entries.push({ kind: "mission", tab, ...(sub !== undefined && { sub }) })',
    );
    expect(source).not.toContain('entries.push({ kind: "killchain" })');
    expect(source).not.toContain('entries.push({ kind: "toile" })');
  });

  it("un changement de projet ne ferme pas la Mission : seule la page Rapport est démontée", () => {
    const cancel = section("const cancelFindingDeletions = ", "let findingsTimer");
    expect(cancel).toContain("reportPanel === missionPanel");
    expect(cancel).toContain('showMissionTarget(missionTarget("overview"))');
    // Le panneau n'est fermé que s'il s'agit d'un panneau Rapport autonome.
    expect(cancel).toMatch(/else reportPanel\?\.dispose\(\)/);
    expect(cancel).not.toMatch(/^\s*reportPanel\?\.dispose/m);
  });

  it("Toile › Liste monte la vue Monitor du chat actif (mêmes événements) dans le panneau Mission", () => {
    const prepare = section("const prepareMissionPage = ", "const withMissionNav = ");
    const list = prepare.slice(prepare.indexOf('target.sub === "list"'));
    expect(list).toContain("monitorPanel = panel;");
    expect(list).toContain("createMonitorPage(panel)");
    expect(list).toContain("if (monitorPanel === panel) monitorPanel = undefined;");
    // Même page, même source : la vue envoyée est celle du chat actif, filtrée par monitorChatView.
    const push = section("const pushMonitor = ", "const setActive = ");
    expect(push).toContain("monitorChatView(shown)");
    expect(push).toContain("slots.get(activeId)?.session?.view()");
    // Le titre de l'onglet d'éditeur reste celui de la Mission, et la fenêtre n'est mémorisée qu'une fois.
    expect(push).toContain("if (panel !== missionPanel) panel.title");
    expect(source).toContain("if (monitorPanel && monitorPanel !== missionPanel)");
  });

  it("la Toile propose Graphe | Liste comme sous-onglets de la barre de la Mission", () => {
    const html = missionNavHtml(missionTarget("toile", "list"));
    expect(html).toContain('data-mission-sub="graph"');
    expect(html).toMatch(/data-mission-sub="list" aria-current="page"/);
    // Le Monitor monté en Liste reçoit la barre comme les autres pages.
    const page = viewerHtml({ ...opts, kind: "monitor" });
    const out = injectMissionNav(page, {
      target: missionTarget("toile", "list"),
      navScriptUri: NAV_URI,
    });
    expect(out).toMatch(/<body[^>]* data-mission-tab="toile">\n<nav id="mission-nav"/);
    expect(out).toContain('id="viewer-family"');
  });

  it("Projet, Comptes de test et Preuves et audit montent les Réglages en périmètre Mission", () => {
    const prepare = section("const prepareMissionPage = ", "const withMissionNav = ");
    expect(prepare).toContain("studioPageForMissionTarget(target)");
    expect(prepare).toContain('createStudioPage(panel, "mission", studioPage)');
    // Plus de repli vers les Réglages : openStudio redirige ces pages vers la Mission.
    expect(source).not.toContain("missionSettingsPage");
    const open = section("const openStudio = ", "const createStudioPage = ");
    expect(open.indexOf("missionTargetForStudioPage(page)")).toBeLessThan(
      open.indexOf("createWebviewPanel"),
    );
    expect(open).toContain("openMission(mission)");
  });
});
