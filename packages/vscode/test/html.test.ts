import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { parseWebviewMessage } from "../src/logic/approval.js";
import {
  chatHtml,
  cockpitHtml,
  killchainHtml,
  makeNonce,
  studioHtml,
  toileHtml,
} from "../src/logic/html.js";
import { shortcutLabel } from "../src/logic/shortcuts.js";
import { findSlash } from "../src/logic/slash.js";
import { readCss } from "./css.js";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const opts = {
  nonce: "abc123_-XYZ",
  cspSource: "https://x.vscode-cdn.net",
  scriptUri: "https://x.vscode-cdn.net/media/chat.js",
  iconsUri: "https://x.vscode-cdn.net/media/icons.js",
  uiUri: "https://x.vscode-cdn.net/media/ui.js",
  styleUri: "https://x.vscode-cdn.net/media/chat.css",
};

describe("HTML du chat : raccourci de terminal selon la plate-forme", () => {
  it("Alt+J T par défaut hors macOS, Ctrl+J T transmis sous macOS, valeur refusée si suspecte", () => {
    expect(
      chatHtml({ ...opts, terminalShortcut: shortcutLabel("openTerminal", "linux") }),
    ).toContain('data-terminal-shortcut="Alt+J T"');
    expect(
      chatHtml({ ...opts, terminalShortcut: shortcutLabel("openTerminal", "darwin") }),
    ).toContain('data-terminal-shortcut="Ctrl+J T"');
    expect(() => chatHtml({ ...opts, terminalShortcut: '"><script>' })).toThrow();
  });
});

describe("HTML du chat : CSP stricte", () => {
  const html = chatHtml(opts);
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";

  it("politique exacte, sans unsafe-* ni source distante", () => {
    expect(csp).toBe(
      "default-src 'none'; script-src 'nonce-abc123_-XYZ'; style-src https://x.vscode-cdn.net; img-src https://x.vscode-cdn.net data:; font-src https://x.vscode-cdn.net",
    );
    expect(csp).not.toMatch(/unsafe|\*|http:/);
  });
  it("cinq scripts locaux (traductions, icônes, araignée, UI, chat), chacun avec nonce et source de l'extension ; aucun script ou style inline, aucun handler", () => {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(5);
    expect(scripts.map((m) => /src="([^"]+)"/.exec(m[1] ?? "")?.[1])).toEqual([
      "https://x.vscode-cdn.net/media/i18n.js",
      opts.iconsUri,
      "https://x.vscode-cdn.net/media/spider.js",
      opts.uiUri,
      opts.scriptUri,
    ]);
    for (const m of scripts) {
      expect(m[1]).toContain('nonce="abc123_-XYZ"');
      expect(m[2]).toBe("");
    }
    expect(html).not.toMatch(/<style\b|\sstyle=|\son[a-z]+=|javascript:/i);
    // Toutes les ressources viennent de l'origine webview.
    for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      expect(m[1]?.startsWith("https://x.vscode-cdn.net/")).toBe(true);
    }
  });
  it("refuse une valeur capable de sortir d'un attribut", () => {
    expect(() => chatHtml({ ...opts, nonce: 'a"onload="x' })).toThrow();
    expect(() => chatHtml({ ...opts, scriptUri: 'x" onerror="y' })).toThrow();
    expect(() => chatHtml({ ...opts, iconsUri: 'x" onerror="y' })).toThrow();
    expect(() => chatHtml({ ...opts, i18nUri: 'x" onerror="y' })).toThrow();
    expect(() => chatHtml({ ...opts, spiderUri: 'x" onerror="y' })).toThrow();
    expect(() => chatHtml({ ...opts, uiUri: 'x" onerror="y' })).toThrow();
    expect(() => chatHtml({ ...opts, cspSource: 'a"><script>' })).toThrow();
  });
  it("nonce aléatoire à chaque rendu", () => {
    const a = makeNonce();
    expect(a).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(makeNonce()).not.toBe(a);
  });
});

describe("araignée dans les réglages et la Kill chain", () => {
  it.each([studioHtml, killchainHtml])(
    "charge l’icône locale sous nonce avant le script de la vue",
    (render) => {
      const html = render({ ...opts, scriptUri: "https://x.vscode-cdn.net/media/studio.js" });
      const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
      expect(scripts).toHaveLength(4);
      expect(scripts.map((match) => /src="([^"]+)"/.exec(match[1] ?? "")?.[1])).toEqual([
        "https://x.vscode-cdn.net/media/i18n.js",
        opts.iconsUri,
        "https://x.vscode-cdn.net/media/spider.js",
        "https://x.vscode-cdn.net/media/studio.js",
      ]);
      for (const match of scripts) {
        expect(match[1]).toContain(`nonce="${opts.nonce}"`);
        expect(match[2]).toBe("");
      }
      expect(() => render({ ...opts, spiderUri: 'x" onerror="y' })).toThrow();
    },
  );
});

describe("page Toile", () => {
  const html = toileHtml({ ...opts, scriptUri: "https://x.vscode-cdn.net/media/toile.js" });
  it("CSP stricte : aucun unsafe-inline, aucun script ni style inline, scripts sous nonce", () => {
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain(`script-src 'nonce-${opts.nonce}'`);
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(html).not.toMatch(/\sstyle=/);
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.map((m) => /src="([^"]+)"/.exec(m[1] ?? "")?.[1])).toEqual([
      "https://x.vscode-cdn.net/media/i18n.js",
      opts.iconsUri,
      "https://x.vscode-cdn.net/media/spider.js",
      "https://x.vscode-cdn.net/media/toile.js",
    ]);
    for (const m of scripts) {
      expect(m[1]).toContain(`nonce="${opts.nonce}"`);
      expect(m[2]).toBe("");
    }
  });
  it("refuse une valeur dangereuse et se traduit", () => {
    const base = { ...opts, scriptUri: "https://x.vscode-cdn.net/media/toile.js" };
    expect(() => toileHtml({ ...base, nonce: 'x" onload="y' })).toThrow();
    expect(() => toileHtml({ ...base, spiderUri: "x y" })).toThrow();
    expect(toileHtml({ ...base, locale: "en" })).toContain('<title data-i18n="Live">Live</title>');
  });
  it("la page ne porte aucun style inline ni innerHTML, et n'émet que ready, rendered, refresh", () => {
    const js = read("../media/toile.js");
    expect(js).not.toMatch(/innerHTML|insertAdjacentHTML|setAttribute\(\s*["']style["']|\.style\./);
    const posted = [...js.matchAll(/postMessage\(\{ type: "([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(posted)).toEqual(new Set(["ready", "rendered"]));
  });
  it("l'extension déclare la commande ; la Toile s'ouvre depuis la Mission et « /toile », plus depuis Outils", () => {
    const ext = read("../src/extension/extension.ts");
    expect(ext).toContain('"redwidow.openToile"');
    expect(ext).toMatch(/case "openToile":\s*openToile\(\);/);
    expect(ext).toContain("enableCommandUris: false");
    expect(read("../media/chat.js")).not.toContain('vscode.postMessage({ type: "openToile" })');
    expect(chatHtml({ ...opts })).not.toContain('id="toile-btn"');
    expect(findSlash("toile")?.command).toBe("redwidow.openToile");
  });
});

describe("scripts de la webview", () => {
  const js = read("../media/chat.js");
  const ui = read("../media/ui.js");
  it("aucun HTML dynamique, style injecté ou évaluation de code", () => {
    for (const src of [js, ui]) {
      for (const bad of [
        'setAttribute("style"',
        "setAttribute('style'",
        "innerHTML",
        "outerHTML",
        "insertAdjacentHTML",
        "document.write",
        "eval(",
        "new Function",
      ]) {
        expect(src, bad).not.toContain(bad);
      }
    }
  });
  it("le chat écoute les touches du fil pour naviguer entre les échanges", () => {
    expect(js).toMatch(/log\.addEventListener\(\s*["']keydown/);
    expect(ui).not.toMatch(/addEventListener\(\s*["']scroll/);
    expect(read("../media/viewer.js")).toMatch(/addEventListener\(\s*["']scroll/);
  });
  it("seules écritures de style : propriétés --jn-* et hauteur du champ", () => {
    for (const m of js.matchAll(/\.style\.(\w+)/g))
      expect(["setProperty", "removeProperty", "height"]).toContain(m[1]);
    for (const m of js.matchAll(/style\.(?:setProperty|removeProperty)\(\s*("[^"]*")/g)) {
      expect(m[1]).toMatch(/^("--jn-[a-z]+"|"flex-grow")$/);
    }
  });
  it("n'insère jamais de HTML ni ne lance de code dynamique", () => {
    for (const bad of [
      "innerHTML",
      "outerHTML",
      "insertAdjacentHTML",
      "document.write",
      "eval(",
      "new Function",
      "fetch(",
      "XMLHttpRequest",
    ]) {
      expect(js, bad).not.toContain(bad);
    }
    expect(js).toContain("textContent");
  });
  it("ne propose que les trois choix de la gate (pas de « tout autoriser »)", () => {
    const choices = [...js.matchAll(/button\(l\("[^"]+"\), "(\w+)"/g)].map((m) => m[1]);
    expect(choices.sort()).toEqual(["always", "deny", "once"]);
  });
});

describe("manifeste de l'extension", () => {
  const m = JSON.parse(read("../extension.manifest.json"));
  it("inerte en espace non approuvé", () => {
    expect(m.capabilities.untrustedWorkspaces.supported).toBe(false);
    expect(m.capabilities.virtualWorkspaces).toBe(false);
  });
  it("le lanceur retrouve le chat principal et la commande Nouveau chat ouvre un onglet distinct", () => {
    const launcher = m.contributes.views.redwidow.find(
      (view: { id: string }) => view.id === "redwidow.chat",
    );
    expect(launcher).toBeDefined();
    expect(launcher.type).toBeUndefined();
    const host = read("../src/extension/extension.ts");
    expect(host).toMatch(
      /onDidChangeVisibility\(\(\{ visible \}\) => \{\s*if \(visible\) openEditorChat\(SIDEBAR_CHAT\)/,
    );
    expect(host).toContain(
      'registerCommand("redwidow.focusChat", () => openEditorChat(SIDEBAR_CHAT))',
    );
    expect(host).toContain('registerCommand("redwidow.openChat", () => openEditorChat())');
    expect(host).toMatch(/if \(current\?\.panel\) \{\s*current\.panel\.reveal\(\);/);
  });
  it("les réglages gardent leur scope prévu", () => {
    const props = Object.entries(m.contributes.configuration.properties) as [
      string,
      { scope: string },
    ][];
    expect(props.length).toBeGreaterThan(0);
    for (const [key, p] of props)
      expect(p.scope, key).toBe(
        key === "redwidow.palette"
          ? "window"
          : key === "redwidow.language"
            ? "application"
            : "machine",
      );
  });
  it("aucun réglage ne désactive ou ne contourne la gate", () => {
    const keys = Object.keys(m.contributes.configuration.properties).join(" ");
    expect(keys).not.toMatch(/bash|allow|auto|yolo|permission|binary|path/i);
  });
});

describe("composer et Configurer (lot P1)", () => {
  const html = chatHtml(opts);
  const css = readCss();
  const js = read("../media/chat.js");
  const tag = (id: string) => new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(html)?.[0] ?? "";
  const section = (from: string, to: string) =>
    html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));

  it("le compositeur ne présente pas de fonction future", () => {
    expect(tag("attach")).toBe("");
    expect(html).not.toContain("bientôt");
  });
  it("le menu « / » est une liste d'autocomplétion remplie par le registre de l'hôte", () => {
    const menu = section('id="slash-pop"', 'id="mode-pop"');
    const studio = read("../media/studio.js");
    expect(menu).toContain('id="slash-list" role="listbox"');
    expect(menu).not.toContain("cmd-opt");
    expect(menu).not.toContain("/start");
    expect(js).not.toContain("/start");
    expect(studio).not.toContain("/start");
    expect(js).toContain(
      "Aucun terminal RedWidow ouvert. ${document.body.dataset.terminalShortcut",
    );
    expect(js).not.toContain("Alt+J T pour en ouvrir un");
    expect(studio).toContain("Aucun conteneur affiché. Gérez les associations dans le cockpit.");
    expect(html).not.toMatch(/\bmcp\b|jauge|compact|pièce jointe active/i);
  });
  it("le compositeur rassemble les outils, les réglages, l’historique et le terminal", () => {
    const header = section('id="bar"', 'id="container-warning"');
    const toolbar = section('id="toolbar"', "</form>");
    for (const id of ["terminal-btn", "history-btn", "cfg-btn"]) {
      expect(toolbar).toContain(`id="${id}"`);
      expect(header).not.toContain(`id="${id}"`);
    }
    // Plus de menu Outils (lot 14) : les portes Mission et Cockpit et les commandes « / » le remplacent.
    expect(toolbar).not.toContain('id="tools-btn"');
    expect(html).not.toContain('id="tools-pop"');
    expect(toolbar).toContain('id="send"');
    // Le modèle courant se choisit près d'Envoyer (lot 6) ; la jauge de contexte reste dans Réglages du chat.
    expect(toolbar).toContain('id="model-chip"');
    expect(toolbar.indexOf('id="model-chip"')).toBeLessThan(toolbar.indexOf('id="send"'));
    expect(toolbar).not.toContain("context-gauge");
    const settings = section('id="cfg-pop"', "</body>");
    expect(settings).not.toContain('id="model-chip"');
    expect(settings).toContain('id="provider"');
    expect(js).not.toContain('vscode.postMessage({ type: "openMonitor" })');
    const ext = read("../src/extension/extension.ts");
    expect(ext).toMatch(/case "openMonitor":\s*openMonitor\(\);/);
  });
  it("annonce les touches du fil et garde le bouton plus dans le compositeur", () => {
    expect(tag("log")).toContain('aria-keyshortcuts="ArrowUp ArrowDown End"');
    expect(html).not.toMatch(/id="timeline-(?:older|newer|latest)"/);
    expect(section('id="toolbar"', "</form>")).toContain('id="composer-menu-btn"');
    expect(tag("composer-menu-btn")).toContain('popovertarget="composer-menu"');
  });
  it("la page Environnement n'est plus dans le chat : elle est la section Environnement du Cockpit (lot 13)", () => {
    for (const id of [
      "environment-page",
      "environment-graph",
      "environment-back",
      "environment-btn",
      "environment-summary",
      "environment-action",
    ])
      expect(html, id).not.toContain(`id="${id}"`);
    expect(section('id="tools-pop"', 'id="composer-menu"')).not.toContain("environment");
    expect(js).not.toMatch(/environment-(?:page|graph|btn|back)|showEnvironment|paintEnvironment/);
    expect(readCss()).not.toMatch(/#environment-|environment-view/);
    expect(html).not.toContain('id="mission"');
  });
  it("les boutons @ et # existent ; « / » s'ouvre à la frappe, sans bouton", () => {
    expect(tag("mention-btn")).toContain('aria-controls="mention-pop"');
    expect(tag("hash-btn")).toContain('aria-controls="mention-pop"');
    expect(html.indexOf('id="hash-btn"')).toBeGreaterThan(html.indexOf('id="mention-btn"'));
    expect(tag("slash-btn")).toBe("");
    expect(html).toContain('id="mention-pop"');
    expect(html).toContain('id="mention-list"');
  });
  it("Configurer regroupe les fonctions disponibles en une section (le mode vit dans la pastille MODE)", () => {
    const cfg = section('id="cfg-pop"', "<script nonce");
    expect(cfg).toContain('class="cfg-col cfg-model"');
    expect(cfg).not.toContain("cfg-execution");
    expect(cfg).toContain("Effort et encadrement");
    expect(cfg).toContain('<select id="provider"');
    expect(cfg).toContain('value="claude">Claude');
    expect(cfg).toContain('value="openai">OpenAI (ChatGPT / API)');
    expect(cfg).toContain('value="opencode">OpenCode');
    expect(cfg).toContain("Configurer la connexion");
    expect(cfg).toContain("Réglages → Fournisseurs");
    expect(js).toContain('type: "selectProvider", id: event.target.value');
    expect(js).toContain('$("provider").disabled = c.locked');
    expect(js).toContain('$("provider-connect").addEventListener');
    expect(js).toContain("ctlGroup.hidden = !view.controls || noProvider");
    expect(cfg).not.toMatch(/cfg-off|cfg-later|Bientôt|Persona|Answer, Plan/);
  });
  it("Configurer n'a plus de sélecteur de disposition", () => {
    const cfg = section('id="cfg-pop"', "<script nonce");
    expect(cfg).not.toContain("layout-seg");
    expect(cfg).not.toContain("data-layout");
    expect(cfg.indexOf("encadrement")).toBeGreaterThanOrEqual(0);
  });
  it("Kill chain : accès par la Mission et « /killchain » (plus d'Outils), vue plein écran dédiée", () => {
    expect(tag("killchain-btn")).toBe("");
    expect(js).not.toContain('vscode.postMessage({ type: "openKillchain" })');
    expect(findSlash("killchain")?.command).toBe("redwidow.openKillchain");
    const ext = read("../src/extension/extension.ts");
    expect(ext).toMatch(/case "openKillchain":\s*openKillchain\(\);/);
    expect(ext).not.toContain('"redwidow.killchain"');
    const studio = read("../media/studio.js");
    // Les réglages n'ont plus de page Kill chain : le panneau autonome s'ouvre depuis l'hôte.
    expect(studio).not.toContain('type: "openKillchain"');
    expect(studio).toContain("killchain-full");
    expect(studio).toContain("studio-kc-page");
    expect(studio).not.toContain("studio-card studio-kc-page");
    expect(css).toMatch(/body\.killchain-full \.studio-kc-page\s*\{[^}]*height:\s*100%/);
    expect(css).toMatch(/body\.killchain-full \.kc-viewport\s*\{[^}]*height:\s*100%/);
    expect(read("../src/extension/extension.ts")).not.toContain("Cite un conteneur");
  });
  it("chaque chat rend ses cartes ; le Monitor, la Sortie et le Rapport ne sont plus servis par le chat", () => {
    expect(js).not.toContain("cardsFor");
    expect(js).not.toContain("setLayout");
    expect(js).toContain("view.approvals");
    expect(html).not.toContain('id="away-return"');
    expect(html).not.toMatch(/id="monitor(?!-btn)/);
    expect(html).not.toContain("mon-");
    expect(js).not.toMatch(/mode-(monitor|watch|report)|monitorRows|renderReport/);
    expect(html).not.toMatch(/Autoriser une fois|Toujours</);
  });
  it("les sélecteurs testés sont conservés", () => {
    for (const id of [
      "model-chip",
      "cfg-btn",
      "history-btn",
      "thinking",
      "send",
      "no-provider-add",
    ]) {
      expect(tag(id), id).not.toBe("");
    }
    expect(html).toContain('class="brand thinking-mark"');
  });
  it("D2 : plus d'élément .sweep ni de curseur ▍ dans #thinking, plus de classes sweep/pop posées par chat.js", () => {
    expect(html).not.toContain("sweep");
    expect(section('id="log"', "</main>")).toContain('id="thinking" role="status" hidden');
    expect(section('id="thinking"', "</main>")).not.toMatch(/cursor|▍/);
    expect(js).not.toMatch(/\.sweep|"sweep"|"pop"|modelFx|pop-[ab]/);
  });
  it("la bordure orange suit la présence d'une carte dans #approvals", () => {
    expect(js).toContain('classList.toggle("awaiting", approvals.childElementCount > 0)');
    const rule = /body\.awaiting #composer \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("--vscode-editorWarning-foreground");
    expect(rule).toContain("--vscode-inputValidation-warningBorder");
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  it("les rayons suivent la nouvelle charte et l’attente conserve une couleur du thème", () => {
    expect(css).toContain("--jn-r-sm: 8px");
    expect(css).toContain("--jn-r-md: 12px");
    expect(css).toContain("--jn-r-lg: 18px");
    expect(css).toContain("body.awaiting #composer");
    expect(css).toContain("--vscode-editorWarning-foreground");
  });
  it("Configurer garde sa section sans options factices", () => {
    expect(tag("cfg-pop")).toContain('role="dialog"');
    expect(html).toContain('class="cfg-col cfg-model"');
    expect(html).not.toContain("cfg-execution");
  });
});

describe("Compositeur (lot 6) : « + » pour le contexte, modèle près d'Envoyer, « … » dans l'en-tête", () => {
  const html = chatHtml(opts);
  const css = readCss();
  const js = read("../media/chat.js");
  const tag = (id: string) => new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(html)?.[0] ?? "";
  const section = (from: string, to: string) =>
    html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
  const plus = section('id="composer-menu"', 'id="model-pop"');
  const cfg = section('id="cfg-pop"', "<script nonce");
  const more = section('id="more-pop"', 'id="bypass-pop"');
  const header = section('id="bar"', '<aside id="container-warning"');

  it("« + » ne contient que le contexte (Commandes est passé au « / » au lot 7)", () => {
    for (const id of ["attach-btn", "mention-btn", "hash-btn", "research-next"])
      expect(plus, id).toContain(`id="${id}"`);
    for (const id of ["export-chat-btn", "composer-settings", "composer-resources", "model-chip"])
      expect(plus, id).not.toContain(`id="${id}"`);
    expect(plus).not.toContain('id="slash-btn"');
    expect(plus).not.toContain("Commandes");
  });

  it("le sélecteur de modèle est unique : bouton près d'Envoyer, liste dans model-pop", () => {
    expect(html.match(/id="model-chip"/g)).toHaveLength(1);
    expect(html.match(/id="model-list"/g)).toHaveLength(1);
    expect(tag("model-chip")).toContain('aria-controls="model-pop"');
    const toolbar = section('id="toolbar"', "</form>");
    expect(toolbar.indexOf('id="model-chip"')).toBeGreaterThan(toolbar.indexOf('class="spacer"'));
    expect(cfg).not.toContain("effort-model");
    expect(cfg).not.toMatch(/Changer de modèle/);
    expect(js).not.toContain("effort-model");
    expect(js).toContain("place(modelPop, modelChip)");
    expect(js).not.toMatch(/anchor:\s*cfgBtn/);
  });

  it("« Réglages du chat » : effort, encadrement, fournisseur, outils ; plus de modèle", () => {
    for (const id of [
      "effort",
      "supervision",
      "provider",
      "composer-resources",
      "composer-settings",
      "cfg-tools",
    ])
      expect(cfg, id).toContain(`id="${id}"`);
    expect(cfg).not.toContain('id="model-chip"');
    expect(cfg).not.toContain('id="model-filter"');
  });

  it("le menu « … » de l'en-tête porte l'export du fil et l'historique des sessions", () => {
    expect(header).toContain('id="more-btn"');
    expect(tag("more-btn")).toContain('popovertarget="more-pop"');
    expect(tag("more-btn")).toContain('aria-haspopup="menu"');
    expect(tag("more-pop")).toContain('role="menu"');
    expect(more).toContain('id="export-chat-btn"');
    expect(more).toContain('id="sessions-btn"');
    expect(js).toContain('vscode.postMessage({ type: "exportChat" })');
    expect(js).toContain('vscode.postMessage({ type: "openSessions" })');
  });

  it("chaque action d'avant reste joignable", () => {
    const reachable: Record<string, string> = {
      "attach-btn": plus,
      "mention-btn": plus,
      "hash-btn": plus,
      "research-next": plus,
      "export-chat-btn": more,
      "composer-settings": cfg,
      "composer-resources": cfg,
      "model-chip": section('id="toolbar"', "</form>"),
      "history-btn": section('id="toolbar"', "</form>"),
      "terminal-btn": section('id="toolbar"', "</form>"),
      send: section('id="toolbar"', "</form>"),
    };
    for (const [id, zone] of Object.entries(reachable)) expect(zone, id).toContain(`id="${id}"`);
  });

  it("chaque entrée de l'ancien menu Outils est joignable par « / » (le menu est retiré au lot 14)", () => {
    const former: Record<string, string> = {
      environnement: "redwidow.openCockpit",
      monitor: "redwidow.openMonitor",
      killchain: "redwidow.openKillchain",
      toile: "redwidow.openToile",
      rapport: "redwidow.previewReport",
      cockpit: "redwidow.openCockpit",
    };
    for (const [id, command] of Object.entries(former))
      expect(findSlash(id)?.command, id).toBe(command);
    expect(html).not.toMatch(
      /id="(?:tools-btn|tools-pop|monitor-btn|killchain-btn|toile-btn|report-btn|cockpit-btn)"/,
    );
    expect(js).not.toMatch(
      /tools-pop|toolsPop|monitor-btn|killchain-btn|toile-btn|report-btn|cockpit-btn/,
    );
    expect(readCss()).not.toContain("#tools-pop");
  });

  it("Envoyer reste compact et le « + » pivote toujours", () => {
    expect(css).toMatch(/#toolbar #send \{[^}]*width: 32px/);
    expect(css).toMatch(/#toolbar #send \{[^}]*height: 32px/);
    expect(css).toMatch(
      /#composer-menu-btn\[aria-expanded="true"\] \.ico \{\s*transform: rotate\(135deg\)/,
    );
  });

  it("la webview n'envoie que des types fermés pour « … »", () => {
    expect(parseWebviewMessage({ type: "openSessions" })).toEqual({ type: "openSessions" });
    expect(parseWebviewMessage({ type: "openSessions", path: "/x" })).toBeNull();
  });
});

it("les titres Monitor et rapport préservent le mot-symbole, le logo et les contrôles", () => {
  const html = chatHtml(opts);
  const bar = html.slice(html.indexOf('<header id="bar">'), html.indexOf("</header>"));
  expect(bar).toContain('class="brand-name"><span class="brand-ops">Red</span>Widow');
  expect(bar).toContain('id="context-title" class="context-title" hidden');
  const js = read("../media/chat.js");
  const start = js.indexOf('  window.addEventListener("message",');
  const listener = js.slice(start, js.indexOf("\n  function grow()", start));
  const node = (textContent = "") => ({ textContent, title: "", hidden: false });
  const wordmark = node("REDWIDOW");
  const contextTitle = node();
  const title = node("REDWIDOW");
  let receive: (event: { data: unknown }) => void = () => {};
  const nodes = new Map([
    ["title", title],
    ["context-title", contextTitle],
  ]);
  runInNewContext(listener, {
    $: (id: string) => nodes.get(id),
    document: { querySelector: () => wordmark },
    window: {
      addEventListener: (_: string, handler: typeof receive) => {
        receive = handler;
      },
    },
  });
  for (const text of ["Monitor", "Rapport — Projet", "<b>texte littéral</b>", "x".repeat(200)]) {
    receive({ data: { type: "title", text } });
    expect(contextTitle.textContent).toBe(text.slice(0, 120));
    expect(contextTitle.title).toBe(contextTitle.textContent);
    expect(contextTitle.hidden).toBe(false);
    expect(wordmark.textContent).toBe("REDWIDOW");
    expect(title.textContent).toBe("REDWIDOW");
  }
  receive({ data: { type: "title", text: "" } });
  expect(contextTitle.hidden).toBe(true);
  receive({ data: { type: "title", text: { invalid: true } } });
  expect(contextTitle.textContent).toBe("");
});

describe("Bypass des approbations (lot B1, ADR 0006) : pastille MODE", () => {
  const html = chatHtml(opts);
  const css = readCss();
  const js = read("../media/chat.js");
  const tag = (id: string) => new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(html)?.[0] ?? "";
  const cfg = html.slice(html.indexOf('id="cfg-pop"'), html.indexOf("<script nonce"));
  const modePop = html.slice(html.indexOf('id="mode-pop"'), html.indexOf('id="bypass-pop"'));
  /** Corps d'une fonction de chat.js, de sa déclaration à la ligne de fermeture (indentation de 2). */
  const fnBody = (src: string, name: string) => {
    const s = src.indexOf(`function ${name}(`);
    const e = src.indexOf("\n  }\n", s);
    return s < 0 || e < 0 ? "" : src.slice(s, e + 5);
  };

  it("le Bypass et l'Apprentissage ne sont plus dans « Réglages du chat »", () => {
    for (const id of ["bypass-switch", "learning-switch", "bypass-state", "bypass-warn"])
      expect(cfg, id).not.toContain(`id="${id}"`);
    expect(cfg).not.toMatch(/Bypass|Apprentissage/);
    expect(cfg).not.toContain("cfg-execution");
    // Rester joignables : effort, encadrement, fournisseur.
    for (const id of ["effort", "supervision", "provider", "provider-connect"])
      expect(cfg, id).toContain(`id="${id}"`);
  });
  it("la pastille MODE ouvre un menu de trois modes, Supervisé par défaut", () => {
    expect(tag("roe")).toContain('popovertarget="mode-pop"');
    expect(tag("roe")).toContain('aria-haspopup="menu"');
    expect(tag("mode-pop")).toContain('role="menu"');
    for (const id of ["mode-supervised", "mode-learning", "mode-bypass"])
      expect(tag(id), id).toContain('role="menuitemradio"');
    expect(tag("mode-supervised")).toContain('aria-checked="true"');
    expect(tag("mode-learning")).toContain('aria-checked="false"');
    expect(tag("mode-bypass")).toContain('aria-checked="false"');
    expect(tag("mode-state")).toContain('role="status"');
    expect(tag("mode-stop")).toMatch(/\shidden[\s>]/);
    expect(modePop).toContain("Arrêter le Bypass");
  });
  it("avertissement : durée choisie et responsabilité explicite", () => {
    expect(modePop).toContain(
      "Approuve tout pendant la durée choisie, deny compris : chemins sensibles ou hors projet, accès hôte d'un conteneur, dangers shell, sans rien mémoriser.",
    );
    expect(modePop).toContain("Vous en devenez responsable.");
    expect(html).toContain(
      "Pendant le Bypass, les actions de l’agent ne vous sont plus demandées ; vous en êtes responsable.",
    );
  });
  it("plus de badge Bypass ni Apprentissage dans l'en-tête ; le badge bac à sable reste", () => {
    const bar = html.slice(html.indexOf('<header id="bar">'), html.indexOf("</header>"));
    expect(bar).toContain('id="sandbox"');
    expect(bar).toContain('id="roe"');
    expect(bar).not.toContain('id="bypass-badge"');
    expect(bar).not.toContain('id="learning-badge"');
    expect(html).not.toContain("bypass-badge");
    expect(html).not.toContain("learning-badge");
  });
  it("seul le formulaire de durée envoie une activation ; le reste ne fait que demander la coupure", () => {
    const bodies = [...js.matchAll(/postMessage\(\{([^}]*)\}\)/g)]
      .map((m) => m[1]?.trim() ?? "")
      .filter((b) => b.includes("setBypass"));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain('type: "setBypass", enabled: false');
    expect(bodies[1]).toContain('type: "setBypass"');
    expect(bodies[1]).toContain("enabled: true");
    expect(bodies[1]).toContain("durationMs: bypassUnlimited ? null : durationMs");
    // L'activation n'a lieu que dans le gestionnaire du bouton « Activer » du choix de durée.
    const activation = js.slice(
      js.indexOf('$("bypass-activate").addEventListener'),
      js.indexOf("  function resetConversation()"),
    );
    expect(activation).toContain("enabled: true");
    expect(js.replace(activation, "")).not.toContain("enabled: true");
  });
  it("choisir « Bypass » dans le menu n'envoie rien : il ouvre le choix de durée", () => {
    const choose = fnBody(js, "chooseMode");
    expect(choose).toContain("openBypassChoice()");
    const open = fnBody(js, "openBypassChoice");
    expect(open).toContain("bypassPop.showPopover()");
    expect(open).not.toContain("postMessage");
    expect(choose).not.toContain("enabled: true");
    expect(choose).not.toContain('"setBypass"');
    // Un mode choisi n'écrit pas l'état affiché : seul renderBypass le fait.
    expect(choose).not.toMatch(/setAttribute|classList|textContent|replaceChildren/);
  });
  it("Bypass inopérant en Apprentissage : le menu ne l'ouvre pas", () => {
    expect(fnBody(js, "openBypassChoice")).toContain("ctl?.learning === true");
    expect(js).toContain("Bypass inopérant en mode Apprentissage");
    expect(fnBody(js, "renderBypass")).toContain('modeItems.bypass.setAttribute("aria-disabled"');
  });
  it("aria-checked, bypass-on et texte d'état ne sont écrits que par renderBypass", () => {
    const render = fnBody(js, "renderBypass");
    expect(render).toContain('modeItems.bypass.setAttribute("aria-checked"');
    expect(render).toContain('classList.toggle("bypass-on"');
    const outside = js.replace(render, "");
    for (const bad of [
      "modeItems.bypass.setAttribute",
      "modeItems.learning.setAttribute",
      "modeItems.supervised.setAttribute",
      "modeState.textContent",
      "modeStop.hidden",
      'classList.add("bypass-on"',
      'classList.toggle("bypass-on"',
    ]) {
      expect(outside, bad).not.toContain(bad);
    }
    // Rendu appelé seulement par le gestionnaire `message`, à l'ouverture du menu des modes et par
    // renderControls (le mode Apprentissage grise le Bypass, ADR 0010).
    expect(outside.match(/renderBypass\(\)/g)).toHaveLength(3);
  });
  it("le gestionnaire message ne traite le Bypass que sur un message `bypass`", () => {
    expect(js).toContain('else if (message && message.type === "bypass")');
  });
  it("le reset passe toujours par resetConversation (drapeau d'arrêt demandé)", () => {
    expect(js.match(/type: "reset"/g)).toHaveLength(1);
    expect(js).toContain('bypassUserOff = true;\n    vscode.postMessage({ type: "reset" });');
  });
  it("le clic et le rendu de verdict ne créent pas eux-mêmes de minuteur", () => {
    const block = fnBody(js, "renderBypass") + fnBody(js, "chooseMode");
    expect(block.length).toBeGreaterThan(0);
    expect(block).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
  });
  it("bordure active magenta, sans hex ni animation de la bordure", () => {
    const rule = /body\.bypass-on #composer \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("var(--jn-bypass)");
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(rule).not.toMatch(/animation|transition/);
    const section = css
      .slice(css.indexOf("--- Bypass des approbations"), css.indexOf("--- Cockpit"))
      .replace(/\/\*[\s\S]*?\*\//g, "");
    expect(section).not.toMatch(/animation|@keyframes/);
  });
  it("les styles du menu des modes ne contiennent ni style en ligne ni couleur en dur", () => {
    const rules = css.slice(css.indexOf("#mode-pop {"), css.indexOf("#bypass-pop {"));
    expect(rules.length).toBeGreaterThan(0);
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(modePop).not.toMatch(/\sstyle=/);
  });
});

describe("Mode apprentissage (ADR 0010) : pastille MODE", () => {
  const html = chatHtml(opts);
  const js = read("../media/chat.js");
  const tag = (id: string) => new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(html)?.[0] ?? "";

  it("le mode Apprentissage est un choix du menu MODE, entre Supervisé et Bypass", () => {
    expect(tag("mode-learning")).toContain('role="menuitemradio"');
    const order = ["mode-supervised", "mode-learning", "mode-bypass"].map((id) =>
      html.indexOf(`id="${id}"`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(js).not.toContain("innerHTML");
  });
  it("la webview n'envoie setLearning qu'avec une clé booléenne, depuis requestLearning", () => {
    const bodies = [...js.matchAll(/postMessage\(\{([^}]*)\}\)/g)]
      .map((m) => m[1]?.trim() ?? "")
      .filter((b) => b.includes("setLearning"));
    expect(bodies).toEqual(['type: "setLearning", enabled']);
    const calls = [...js.matchAll(/requestLearning\(([^)]*)\)/g)].map((m) => m[1]);
    expect(calls.filter((c) => c !== "enabled").every((c) => c === "false" || c === "true")).toBe(
      true,
    );
  });
  it("l'apprentissage coupe le Bypass demandé et ne s'active pas pendant un tour", () => {
    const choose = js.slice(
      js.indexOf("function chooseMode("),
      js.indexOf("for (const [mode, node]"),
    );
    expect(choose).toContain("ctl.learning === true || ctl.locked");
    expect(choose).toContain("requestBypassOff()");
    expect(js).toContain('document.body.classList.toggle("learning"');
  });
});

describe("HTML localisé des webviews", () => {
  it("traduit les textes statiques et attributs tout en conservant les annotations françaises", () => {
    const french = chatHtml(opts);
    const english = chatHtml({ ...opts, locale: "en" });
    expect(french).toContain('<html lang="fr">');
    expect(english).toContain('<html lang="en">');
    expect(french).toContain('aria-label="Votre consigne"');
    expect(english).toContain('aria-label="Your instruction"');
    expect(english).toContain('placeholder="Write a message…"');
    expect(english).toContain('data-i18n-placeholder="Écrivez un message…"');
    expect(english).toContain('data-i18n="Tout effacer">Clear all</span>');
    expect(english).toContain('id="send"');
    expect(english).toContain(
      'data-i18n="Vous en devenez responsable.">You take responsibility for it.</span>',
    );
  });
  it("charge les traductions avant tous les rendus, pour chaque page", () => {
    for (const renderer of [chatHtml, cockpitHtml, studioHtml, killchainHtml]) {
      const html = renderer({ ...opts, locale: "en" });
      expect(html).toContain('<html lang="en">');
      const scripts = [...html.matchAll(/<script\b([^>]*)>/g)];
      expect(scripts[0]?.[1]).toContain("media/i18n.js");
      for (const script of scripts) expect(script[1]).toContain(`nonce="${opts.nonce}"`);
    }
    expect(cockpitHtml({ ...opts, locale: "en" })).toContain(
      'data-i18n="Conteneurs">Containers</span>',
    );
    expect(studioHtml({ ...opts, locale: "en" })).toContain('aria-label="Settings"');
    expect(killchainHtml({ ...opts, locale: "en" })).toContain(
      '<title data-i18n="Graphe">Graph</title>',
    );
  });
});

describe("Bandeau « conversation libre »", () => {
  const html = chatHtml(opts);
  const js = read("../media/chat.js");
  it("est masqué par défaut, sans style inline, avec le texte et le bouton attendus", () => {
    const notice = /<div id="conversation-only-notice"[^>]*>/.exec(html)?.[0] ?? "";
    expect(notice).toContain(" hidden");
    expect(notice).not.toContain("style=");
    expect(html).toContain("Conversation libre : l'agent n'a ni outils ni accès au projet.");
    expect(html).toContain(
      "Conversation libre : ouvrez un dossier de projet pour donner des outils à l'agent.",
    );
    expect(/<button id="open-main-chat"[^>]*>/.exec(html)?.[0]).toBeDefined();
    expect(html).toContain("Ouvrir le chat du projet");
  });
  it("la webview n'envoie que { type: \"openMainChat\" } et l'hôte lance redwidow.focusChat", () => {
    expect(js).toContain('vscode.postMessage({ type: "openMainChat" })');
    expect(js).toContain('$("conversation-only-notice").hidden = view.conversationOnly !== true');
    expect(read("../src/extension/extension.ts")).toMatch(
      /case "openMainChat":[\s\S]*?executeCommand\("redwidow\.focusChat"\)/,
    );
  });
});
