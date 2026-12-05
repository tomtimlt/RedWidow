import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { attachPage, type PageHost } from "../src/extension/page-host.js";
import { STUDIO_SCOPES } from "../src/logic/studio.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const source = readFileSync(join(here, "..", "src", "extension", "extension.ts"), "utf8");

/** Faux panneau : trace les abonnements et permet de simuler messages et fermeture. */
function fakePanel() {
  const listeners = new Set<(raw: unknown) => unknown>();
  const closers = new Set<() => void>();
  const webview = {
    html: "",
    onDidReceiveMessage: (cb: (raw: unknown) => unknown) => {
      listeners.add(cb);
      return { dispose: () => listeners.delete(cb) };
    },
  };
  const surface = {
    webview,
    onDidDispose: (cb: () => void) => {
      closers.add(cb);
      return { dispose: () => closers.delete(cb) };
    },
  };
  return {
    surface: surface as unknown as Parameters<typeof attachPage>[0],
    webview,
    listeners,
    send: (raw: unknown) => [...listeners].map((cb) => cb(raw)),
    close: () => {
      for (const cb of [...closers]) cb();
    },
  };
}

function fakeHost() {
  const calls: string[] = [];
  const host: PageHost = {
    render: (webview) => {
      calls.push("render");
      (webview as unknown as { html: string }).html = "<p>page</p>";
    },
    onMessage: (raw) => {
      calls.push(`message:${JSON.stringify(raw)}`);
    },
    onReady: () => {
      calls.push("ready");
    },
    dispose: () => {
      calls.push("dispose");
    },
  };
  return { host, calls };
}

describe("attachPage", () => {
  it("rend la page, puis transmet les messages au gestionnaire", () => {
    const panel = fakePanel();
    const { host, calls } = fakeHost();
    attachPage(panel.surface, host);
    expect(panel.webview.html).toBe("<p>page</p>");
    panel.send({ type: "ready" });
    expect(calls).toEqual(["render", 'message:{"type":"ready"}']);
  });

  it("detach : plus de message, dispose une seule fois, idempotent", () => {
    const panel = fakePanel();
    const { host, calls } = fakeHost();
    const mount = attachPage(panel.surface, host);
    mount.detach();
    mount.detach();
    expect(panel.listeners.size).toBe(0);
    panel.send({ type: "refresh" });
    expect(calls).toEqual(["render", "dispose"]);
  });

  it("la fermeture du panneau démonte la page ; un démontage préalable n'est pas rejoué", () => {
    const closed = fakePanel();
    const a = fakeHost();
    attachPage(closed.surface, a.host);
    closed.close();
    expect(a.calls).toEqual(["render", "dispose"]);
    expect(closed.listeners.size).toBe(0);

    const detached = fakePanel();
    const b = fakeHost();
    attachPage(detached.surface, b.host).detach();
    detached.close();
    expect(b.calls).toEqual(["render", "dispose"]);
  });

  it("un panneau peut monter une page puis une autre : l'ancienne n'entend plus rien", () => {
    const panel = fakePanel();
    const first = fakeHost();
    const second = fakeHost();
    attachPage(panel.surface, first.host).detach();
    attachPage(panel.surface, second.host);
    panel.send({ type: "x" });
    expect(first.calls).toEqual(["render", "dispose"]);
    expect(second.calls).toEqual(["render", 'message:{"type":"x"}']);
  });
});

describe("pages montées par l'hôte (lots 8 et 9)", () => {
  const section = (from: string, to: string) => {
    const start = source.indexOf(from);
    expect(start, from).toBeGreaterThan(0);
    return source.slice(start, source.indexOf(to, start));
  };

  it("les pages se montent par attachPage ; les anciens panneaux autonomes ont disparu (lot 14)", () => {
    // Réglages : seul ouvreur autonome qui reste (Réglages), les autres pages vivent dans la Mission.
    const settings = section("const openStudio = ", "const createStudioPage = ");
    expect(settings).toContain("attachPage(panel, createStudioPage(panel");
    expect(settings).not.toContain("onDidReceiveMessage");
    expect(source).toContain("attachPage(panel, withMissionNav(page.host, shown))");
    for (const gone of [
      "openProgramPanel",
      "openEngagementPanel",
      "openKillchainPanel",
      "openToilePanel",
      "openMonitorPanel",
      "openReportPanel",
      "legacyPanels",
    ])
      expect(source, gone).not.toContain(gone);
    // Un seul viewType par espace : plus de panneau Programme, Engagement, Kill chain, Toile, Monitor, Rapport.
    for (const viewType of [
      "redwidow.program",
      "redwidow.engagement",
      "redwidow.killchain",
      "redwidow.toile",
      "redwidow.monitor",
      "redwidow.report",
    ])
      expect(source, viewType).not.toContain(`"${viewType}"`);
  });

  it("les pages implémentent le contrat PageHost", () => {
    for (const factory of [
      "createProgramPage",
      "createEngagementPage",
      "createKillchainPage",
      "createToilePage",
      "createMonitorPage",
      "createStudioPage",
    ])
      expect(source, factory).toMatch(
        new RegExp(`const ${factory} = (?:[^\\n]*PageHost|\\([^)]*\\): PageHost)`),
      );
    expect(source).toContain("const createReportPage = (");
  });

  it("le périmètre du studio ne contient que mission et settings, et les Réglages montent « settings »", () => {
    expect([...STUDIO_SCOPES]).toEqual(["mission", "settings"]);
    expect(source).toContain('createStudioPage(panel, "settings", settingsPage)');
    expect(source).toContain('createStudioPage(panel, "mission", studioPage)');
  });

  it("la disposition de la Toile reste en cache côté hôte quand la page est démontée", () => {
    const toile = section("const createToilePage = ", "let settingsPage");
    // Le démontage remet à zéro l'état d'envoi, jamais le cache des vues (emplacements, rangées).
    expect(toile).toContain("dispose: () => {");
    expect(toile).not.toContain("toileViews.clear");
    expect(toile).not.toContain("toileViews.delete");
    expect(source).toContain(
      "toileView(activities.get(id) ?? emptyActivity(), toileViews.get(id))",
    );
  });
});
