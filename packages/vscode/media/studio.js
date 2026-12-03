// Traduire au moment de produire les libellés, sans toucher aux données métier.
function studioT(message, ...values) {
  if (globalThis.RedWidowI18n) return globalThis.RedWidowI18n.t(message, ...values);
  return typeof message === "string"
    ? message
    : message.reduce((text, part, i) => text + (i ? values[i - 1] : "") + part, "");
}
// Deux rubriques : réglages de l'engagement actif (Projet) et réglages communs à tous les projets (Global).
// Un quatrième élément désigne une action de l'hôte au lieu d'une page (la fiche programme a sa propre page).
const STUDIO_GROUPS = [
  {
    label: "Projet",
    pages: [
      ["project", "Projet", "project"],
      ["accounts", "Comptes de test", "shield"],
      ["program", "Fiche programme", "book", "openProgram"],
      ["engagement", "Engagement", "shield", "openEngagement"],
      ["containers", "Conteneurs", "container"],
      ["audit", "Audit", "history"],
      ["integrations", "Intégrations", "sliders"],
    ],
  },
  {
    label: "Global",
    pages: [
      ["appearance", "Apparence", "palette"],
      ["providers", "Fournisseurs", "server"],
      ["system", "Système", "settings"],
      ["atlas", "Atlas", "book"],
    ],
  },
];
// Jeux de couleurs : mêmes identifiants que PALETTES dans src/logic/palette.ts (contrôlé par test).
const PALETTES = [
  ["widow", "Widow", "Noir profond et cramoisi : la marque RedWidow"],
  ["sentinelle", "Sentinelle", "Sarcelle et ardoise : veille, terminal, sécurité"],
  ["braise", "Braise", "Cramoisi et acier : la marque d'origine, plus offensive"],
  ["venom", "Venin", "Vert toxique sur acier : terminal, offensif"],
  ["arctic", "Arctique", "Bleu glacier : froid, net, défensif"],
  ["spectre", "Spectre", "Violet et glace : agents, recherche, nuit"],
  ["ultraviolet", "Ultraviolet", "Violet électrique : nuit, IA, laboratoire"],
  ["tactical", "Tactique", "Olive et kaki : terrain, opérations"],
  ["rouge", "Rouge", "Rouge franc"],
  ["orange", "Orange", "Orange vif ; proche de la couleur des alertes"],
  ["jaune", "Jaune", "Jaune soleil ; proche de la couleur des alertes"],
  ["vert", "Vert", "Vert franc"],
  ["bleu", "Bleu", "Bleu franc"],
  ["rose", "Rose", "Rose vif"],
  ["blanc", "Blanc", "Blanc pur, graphite en thème clair"],
  ["aurora", "Aurore", "Dégradé cyan, bleu et violet"],
  ["synthwave", "Synthwave", "Dégradé rose, violet et bleu"],
  ["toxic", "Toxique", "Dégradé lime, vert et cyan"],
  ["bloodmoon", "Lune de sang", "Dégradé cramoisi, magenta et violet"],
  ["ocean", "Abysse", "Dégradé sarcelle, bleu et indigo"],
  ["nebula", "Nébuleuse", "Dégradé rose, violet et cyan"],
  ["multi", "Multicolore", "Six teintes, une par rôle : corail, vert, cyan, bleu, violet et rose"],
  ["editeur", "Éditeur", "Accent du thème VS Code : intégration maximale"],
];
// Pages dont les données ne sont envoyées par l'hôte que lorsqu'elles sont affichées.
const HOST_DATA_PAGES = new Set(["audit", "atlas"]);
function killchainCount(findings) {
  if (!Array.isArray(findings) || findings.length === 0) return null;
  return findings.length;
}
function navModel(current, findings) {
  return STUDIO_GROUPS.map((group) => ({
    label: studioT(group.label),
    items: group.pages.map(([id, label, icon, action]) => {
      const item = { id, label: studioT(label), icon, current: id === current };
      if (action !== void 0) item.action = action;
      return item;
    }),
  }));
}
const MITRE_TACTICS = [
  ["TA0043", "Reconnaissance"],
  ["TA0042", "Resource Development"],
  ["TA0001", "Initial Access"],
  ["TA0002", "Execution"],
  ["TA0003", "Persistence"],
  ["TA0004", "Privilege Escalation"],
  ["TA0005", "Defense Evasion"],
  ["TA0006", "Credential Access"],
  ["TA0007", "Discovery"],
  ["TA0008", "Lateral Movement"],
  ["TA0009", "Collection"],
  ["TA0011", "Command and Control"],
  ["TA0010", "Exfiltration"],
  ["TA0040", "Impact"],
];
function killchainModel(findings) {
  if (!Array.isArray(findings)) return { columns: [], edges: [] };
  const known = new Map(
    MITRE_TACTICS.map(([id, name]) => [id, { tactic: id, label: name, nodes: [] }]),
  );
  const unclassified = { tactic: null, label: studioT("Non classé"), nodes: [] };
  const ids = /* @__PURE__ */ new Set();
  for (const f of findings) {
    if (!f || typeof f !== "object") continue;
    ids.add(f.id);
    (known.get(f.tactic) ?? unclassified).nodes.push(f);
  }
  const columns = [...known.values()].filter((c) => c.nodes.length > 0);
  if (unclassified.nodes.length > 0) columns.push(unclassified);
  const edges = [];
  for (const f of findings) {
    if (!f || typeof f !== "object" || !Array.isArray(f.from)) continue;
    for (const parent of f.from) {
      if (ids.has(parent) && ids.has(f.id)) edges.push({ from: parent, to: f.id });
    }
  }
  return { columns, edges };
}
const KC = { nodeW: 190, nodeH: 118, gapX: 100, gapY: 36, diameter: 52 };
function killchainGraph(findings) {
  const empty = { nodes: [], edges: [], width: 0, height: 0 };
  if (!Array.isArray(findings)) return empty;
  const byId = /* @__PURE__ */ new Map();
  const order = [];
  for (const f of findings) {
    if (!f || typeof f !== "object" || typeof f.id !== "string" || byId.has(f.id)) continue;
    byId.set(f.id, f);
    order.push(f.id);
  }
  if (order.length === 0) return empty;
  const children = new Map(order.map((id) => [id, []]));
  const parents = new Map(order.map((id) => [id, []]));
  const edges = [];
  const seen = /* @__PURE__ */ new Set();
  for (const id of order) {
    const from = byId.get(id).from;
    if (!Array.isArray(from)) continue;
    for (const p of from) {
      if (!byId.has(p) || p === id) continue;
      const key = `${p}\0${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: p, to: id });
      children.get(p).push(id);
      parents.get(id).push(p);
    }
  }
  const indeg = new Map(order.map((id) => [id, parents.get(id).length]));
  const layer = new Map(order.map((id) => [id, 0]));
  const queue = order.filter((id) => indeg.get(id) === 0);
  const placed = /* @__PURE__ */ new Set();
  while (queue.length > 0) {
    const id = queue.shift();
    placed.add(id);
    for (const c of children.get(id)) {
      if (layer.get(c) < layer.get(id) + 1) layer.set(c, layer.get(id) + 1);
      indeg.set(c, indeg.get(c) - 1);
      if (indeg.get(c) === 0) queue.push(c);
    }
  }
  for (const id of order) {
    if (placed.has(id)) continue;
    let max = -1;
    for (const p of parents.get(id)) if (placed.has(p) && layer.get(p) > max) max = layer.get(p);
    layer.set(id, max + 1);
    placed.add(id);
  }
  const maxLayer = Math.max(...order.map((id) => layer.get(id)));
  const cols = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of order) cols[layer.get(id)].push(id);
  const rowOf = /* @__PURE__ */ new Map();
  const reindex = () => {
    for (const col of cols)
      col.forEach((id, i) => {
        rowOf.set(id, i);
      });
  };
  reindex();
  for (let pass = 0; pass < 2; pass++) {
    for (let l = 1; l <= maxLayer; l++) {
      cols[l].sort((a, b) => bary(a, parents, rowOf) - bary(b, parents, rowOf));
      reindex();
    }
  }
  const rows = Math.max(...cols.map((c) => c.length), 1);
  const height = rows * KC.nodeH + (rows - 1) * KC.gapY;
  const nodes = [];
  cols.forEach((col, l) => {
    const colH = col.length * KC.nodeH + (col.length - 1) * KC.gapY;
    const top = (height - colH) / 2;
    col.forEach((id, i) => {
      const f = byId.get(id);
      nodes.push({
        id,
        kind: f.kind,
        state: f.state,
        label: f.label,
        meta: [f.kind, f.technique, f.tactic].filter(Boolean).join(" · "),
        x: l * (KC.nodeW + KC.gapX),
        y: top + i * (KC.nodeH + KC.gapY),
        w: KC.nodeW,
        h: KC.nodeH,
      });
    });
  });
  const width = (maxLayer + 1) * KC.nodeW + maxLayer * KC.gapX;
  return { nodes, edges, width, height };
}
function bary(id, parents, rowOf) {
  const ps = parents.get(id);
  if (ps.length === 0) return rowOf.get(id);
  let sum = 0;
  for (const p of ps) sum += rowOf.get(p);
  return sum / ps.length;
}
// Précision d'une trouvaille (ADR 0055) : gravité, niveau de preuve, dernier verdict de retest.
const SEVERITY_LABEL = {
  info: "Gravité : info",
  low: "Gravité : faible",
  medium: "Gravité : moyenne",
  high: "Gravité : élevée",
  critical: "Gravité : critique",
};
const PROOF_LABEL = {
  observed: "Preuve : observée",
  reproduced: "Preuve : reproduite",
  exploited: "Preuve : exploitée",
};
const RETEST_LABEL = {
  reproduced: "Retest : reproduit",
  fixed: "Retest : corrigé",
  inconclusive: "Retest : non concluant",
};
function findingPrecisionLabels(finding) {
  const last = Array.isArray(finding?.retests) ? finding.retests.at(-1) : undefined;
  return [
    SEVERITY_LABEL[finding?.severity],
    PROOF_LABEL[finding?.proof],
    RETEST_LABEL[last?.verdict],
  ]
    .filter(Boolean)
    .map((label) => studioT(label));
}
const KIND_LABEL = {
  host: "Hôte",
  site: "Site / URL",
  credential: "Identifiant",
  step: "Étape",
  loot: "Loot",
};
const LEGEND_KINDS = ["host", "credential", "site", "step", "loot"];
const STATE_LABEL = {
  confirmed: "Confirmé",
  hypothesis: "Hypothèse",
  failed: "Échec",
};
const LEGEND_STATES = ["confirmed", "hypothesis", "failed"];
function killchainLegend(findings) {
  const kindCounts = /* @__PURE__ */ new Map();
  const stateCounts = /* @__PURE__ */ new Map();
  if (Array.isArray(findings)) {
    for (const f of findings) {
      if (!f || typeof f !== "object") continue;
      if (typeof f.kind === "string" && KIND_LABEL[f.kind] !== void 0) {
        kindCounts.set(f.kind, (kindCounts.get(f.kind) ?? 0) + 1);
      }
      if (typeof f.state === "string" && STATE_LABEL[f.state] !== void 0) {
        stateCounts.set(f.state, (stateCounts.get(f.state) ?? 0) + 1);
      }
    }
  }
  return [
    {
      label: "Type",
      entries: LEGEND_KINDS.map((kind) => ({
        kind,
        label: studioT(KIND_LABEL[kind]),
        count: kindCounts.get(kind) ?? 0,
      })),
    },
    {
      label: studioT("État"),
      entries: LEGEND_STATES.map((state) => ({
        state,
        label: studioT(STATE_LABEL[state]),
        count: stateCounts.get(state) ?? 0,
      })),
    },
  ];
}
const KC_PAD = 28;
const KC_MINIMAP = { maxW: 160, maxH: 100, minViewportW: 640 };
function killchainMinimap(graph, viewport, view) {
  const hidden = { visible: false, width: 0, height: 0, ratio: 0, rects: [], zone: null };
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) return hidden;
  const gw = graph.width + KC_PAD * 2;
  const gh = graph.height + KC_PAD * 2;
  const { scale, tx, ty } = view;
  if (!(scale > 0) || !(viewport.width > 0) || !(viewport.height > 0)) return hidden;
  const vx = -tx / scale;
  const vy = -ty / scale;
  const vw = viewport.width / scale;
  const vh = viewport.height / scale;
  const fits = vx <= 0 && vy <= 0 && vx + vw >= gw && vy + vh >= gh;
  if (viewport.width < KC_MINIMAP.minViewportW || fits) return hidden;
  const ratio = Math.min(KC_MINIMAP.maxW / gw, KC_MINIMAP.maxH / gh);
  const x0 = Math.min(gw, Math.max(0, vx));
  const y0 = Math.min(gh, Math.max(0, vy));
  const x1 = Math.min(gw, vx + vw);
  const y1 = Math.min(gh, vy + vh);
  return {
    visible: true,
    width: gw * ratio,
    height: gh * ratio,
    ratio,
    rects: graph.nodes.map((n) => ({
      id: n.id,
      state: n.state,
      x: (n.x + KC_PAD) * ratio,
      y: (n.y + KC_PAD) * ratio,
      w: n.w * ratio,
      h: n.h * ratio,
    })),
    zone: {
      x: x0 * ratio,
      y: y0 * ratio,
      w: Math.max(0, x1 - x0) * ratio,
      h: Math.max(0, y1 - y0) * ratio,
    },
  };
}
function killchainMinimapRecenter(minimap, viewport, view, px, py) {
  if (!minimap || !(minimap.ratio > 0)) return { tx: view.tx, ty: view.ty };
  const cx = Math.min(minimap.width, Math.max(0, px)) / minimap.ratio;
  const cy = Math.min(minimap.height, Math.max(0, py)) / minimap.ratio;
  return {
    tx: viewport.width / 2 - cx * view.scale,
    ty: viewport.height / 2 - cy * view.scale,
  };
}
// Matrice de couverture : états dans l’ordre d’affichage, libellés produit français (traduits à l’affichage).
const COVERAGE_STATES = ["untested", "negative", "blocked", "prerequisite", "confirmed"];
const COVERAGE_STATE_LABELS = {
  untested: "Non testé",
  negative: "Négatif",
  blocked: "Bloqué",
  prerequisite: "Prérequis manquant",
  confirmed: "Confirmé",
};
/** Modèle d’affichage de la couverture : pourcentage, comptes par état et lignes filtrées (filtre inconnu = tout). */
function coverageModel(coverage, filter) {
  const cells = Array.isArray(coverage?.cells) ? coverage.cells : [];
  const wanted = COVERAGE_STATES.includes(filter) ? filter : null;
  const counts = {};
  for (const state of COVERAGE_STATES) {
    const n = coverage?.counts?.[state];
    counts[state] = Number.isInteger(n) && n >= 0 ? n : 0;
  }
  const percent = coverage?.coveredPercent;
  return {
    total: cells.length ? Math.max(Number(coverage?.total) || 0, cells.length) : 0,
    percent: Number.isInteger(percent) ? Math.min(100, Math.max(0, percent)) : 0,
    counts,
    filter: wanted,
    rows: cells.filter((cell) => wanted === null || cell?.state === wanted),
  };
}
globalThis.RedWidowStudio = {
  coverageModel,
  COVERAGE_STATES,
  STUDIO_GROUPS,
  MITRE_TACTICS,
  KC,
  KC_PAD,
  KC_MINIMAP,
  killchainMinimap,
  killchainMinimapRecenter,
  killchainCount,
  killchainModel,
  killchainGraph,
  killchainLegend,
  navModel,
};
if (typeof acquireVsCodeApi === "function") start();
function start() {
  const t = studioT;
  let lastView = null;
  let pageFingerprint = null;
  let firstRendered = false;
  const providerChanges = new Map();
  const providerPainters = new Map();
  const providerChecks = new Map();
  const providerCheckPainters = new Map();
  const vscode = acquireVsCodeApi();
  // Un changement de langue reconstruit les libellés et conserve l’interaction en cours.
  const captureLocaleState = () => {
    const nodes = [...(document.querySelectorAll?.("*") ?? [])];
    const active = document.activeElement;
    const state = nodes.map((node, index) => ({
      index,
      id: node.id,
      value: node.value,
      checked: node.checked,
      open: node.open,
      top: node.scrollTop,
      left: node.scrollLeft,
      start: node.selectionStart,
      end: node.selectionEnd,
      direction: node.selectionDirection,
      focused: node === active,
    }));
    return () => {
      const next = [...(document.querySelectorAll?.("*") ?? [])];
      for (const item of state) {
        const node = item.id ? document.getElementById(item.id) : next[item.index];
        if (!node) continue;
        if (item.value !== undefined && node.id !== "studio-locale") node.value = item.value;
        if (item.checked !== undefined) node.checked = item.checked;
        if (item.open !== undefined) node.open = item.open;
        if (item.focused) {
          node.focus?.({ preventScroll: true });
          if (typeof item.start === "number")
            node.setSelectionRange?.(item.start, item.end, item.direction);
        }
        node.scrollTop = item.top;
        node.scrollLeft = item.left;
      }
    };
  };

  const killchainOnly = document.body.classList.contains("killchain-full");
  const nav = killchainOnly ? null : document.getElementById("studio-nav");
  const main = document.getElementById("studio-main");
  let legendCollapsed = null;
  let graphPose = null;
  let graphProject;
  let graphFingerprint = null;
  let graphCleanup = () => {};
  let cancelReplay = () => {};
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelReplay();
  });
  let graphStatus = null;
  let graphBar = null;
  let selectedFinding = null;
  let selectedEdge = null;
  let pendingPathEdge = null;
  let legendFilter = { kind: null, state: null };
  let ignoreGraphClick = false;
  let pendingFindingDelete = null;
  let paintFindingSelection = () => {};
  const clearSelection = () => {
    selectedFinding = null;
    selectedEdge = null;
    paintFindingSelection();
  };
  main?.addEventListener("click", (event) => {
    if (ignoreGraphClick) {
      ignoreGraphClick = false;
      return;
    }
    // Les commandes du graphe ne changent pas l’élément sélectionné.
    if (event.target?.closest?.("button, input, select, textarea, a, summary")) return;
    clearSelection();
  });
  main?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      cancelReplay();
      clearSelection();
      event.preventDefault();
    }
  });
  const showGraphError = (message) => {
    if (graphStatus === null) {
      if (message === "" || main === null) return;
      graphStatus = el("p", "kc-live-status");
      graphStatus.setAttribute("role", "status");
      (graphBar ?? main).append(graphStatus);
    }
    graphStatus.textContent = message;
    graphStatus.hidden = message === "";
  };
  const summaryDrafts = /* @__PURE__ */ new Map();
  const summarySaving = /* @__PURE__ */ new Set();
  // Ces brouillons restent en mémoire et ne contiennent jamais le secret.
  const accountDrafts = new Map();
  const accountSaves = new Map();
  const accountEditsPending = new Set();
  const accountPainters = new Map();
  let projectNameDraft = "";
  let projectContainerDraft = "";
  let providerFilter = "";
  const auditDrafts = new Map();
  let lastAuditProject = null;
  let auditPageIndex = 0;
  let auditPageProject = null;
  let coverageFilter = "all";
  let projectPanel = null;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  };
  const decorative = (node) => {
    node.setAttribute("aria-hidden", "true");
    return node;
  };
  // Le menu n'est reconstruit que si son contenu change : un rafraîchissement de vue entre le
  // bouton enfoncé et relâché supprimerait le bouton visé et le clic serait perdu.
  let navSignature = null;
  function paintNav(current, findings, view) {
    if (!nav) return;
    const activeProject = view.projectChoices?.projects?.find(
      (project) => project.id === view.projectChoices.activeId,
    );
    const signature = JSON.stringify([
      current,
      navModel(current, findings),
      activeProject?.name ?? view.projectSummary?.projectName ?? null,
      globalThis.RedWidowI18n?.getLocale() ?? "fr",
    ]);
    if (signature === navSignature && nav.firstChild) return;
    navSignature = signature;
    while (nav.firstChild) nav.removeChild(nav.firstChild);
    nav.append(el("div", "studio-nav-title", t("Réglages")));
    const currentItem = navModel(current, findings)
      .flatMap((group) => group.items)
      .find((item) => item.current);
    const toggle = el(
      "button",
      "secondary studio-nav-toggle",
      `${t("Réglages")} : ${currentItem?.label ?? t("Réglages")}`,
    );
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", "studio-nav-content");
    const content = el("div", "studio-nav-content");
    content.id = "studio-nav-content";
    toggle.addEventListener("click", () => {
      toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true"));
    });
    content.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || toggle.getAttribute("aria-expanded") !== "true") return;
      event.preventDefault();
      toggle.setAttribute("aria-expanded", "false");
      toggle.focus();
    });
    nav.append(toggle, content);
    const language = el("label", "studio-help", t("Langue"));
    language.htmlFor = "studio-locale";
    const locale = el("select", "studio-project-control");
    locale.id = "studio-locale";
    locale.setAttribute("aria-label", t("Langue"));
    for (const [value, label] of [
      ["fr", "FR"],
      ["en", "EN"],
    ]) {
      const option = el("option", "", label);
      option.value = value;
      locale.append(option);
    }
    locale.value = globalThis.RedWidowI18n?.getLocale() ?? "fr";
    locale.addEventListener("change", () => {
      if (locale.value === "fr" || locale.value === "en")
        vscode.postMessage({ type: "setLocale", locale: locale.value });
    });
    content.append(language, locale);
    const active = view.projectChoices?.projects?.find(
      (project) => project.id === view.projectChoices.activeId,
    );
    const activeName = active?.name ?? view.projectSummary?.projectName;
    if (typeof activeName === "string") {
      const context = el("div", "studio-nav-project");
      context.append(
        el("span", "studio-kicker", t("Projet actif")),
        el("strong", "studio-nav-project-name", activeName),
      );
      content.append(context);
    }
    for (const group of navModel(current, findings)) {
      const section = el("div", "studio-group");
      section.append(el("p", "studio-group-title", group.label));
      for (const item of group.items) {
        const b = el(
          "button",
          item.current ? "ghost studio-nav-btn is-current" : "ghost studio-nav-btn",
        );
        b.type = "button";
        b.dataset.page = item.id;
        if (item.current) b.setAttribute("aria-current", "page");
        b.append(
          window.RedWidowIcons.create(item.icon, { className: "ico" }),
          el("span", "btn-text", item.label),
        );
        // Fiche programme et Engagement s'ouvrent dans leur propre onglet : la flèche le signale.
        if (item.action !== void 0) b.append(decorative(el("span", "studio-ext-mark", "↗")));
        if (item.count !== void 0) {
          const count = el("span", "studio-count", String(item.count));
          count.title = t`${item.count} élément${item.count > 1 ? "s" : ""}`;
          b.append(count);
        }
        b.addEventListener("click", () => {
          const compact = window.matchMedia?.("(max-width: 640px)").matches === true;
          toggle.setAttribute("aria-expanded", "false");
          if (item.action) {
            if (compact) toggle.focus();
            vscode.postMessage({ type: item.action });
            return;
          }
          if (lastView && item.id !== current && main) {
            if (HOST_DATA_PAGES.has(item.id)) {
              // Données envoyées par l'hôte pour cette seule page : le contenu attend leur arrivée.
              main.classList.add("is-loading");
              main.setAttribute?.("aria-busy", "true");
              paintNav(item.id, lastView.findings, lastView);
            } else {
              // Navigation instantanée : la dernière vue complète suffit ; l'hôte ne repeint que si l'empreinte change.
              render({ ...lastView, page: item.id });
            }
          }
          if (compact) nav.querySelector(".studio-nav-toggle")?.focus();
          vscode.postMessage({ type: "open", page: item.id });
        });
        section.append(b);
      }
      content.append(section);
    }
  }
  // Apparence : l’hôte confirme l’enregistrement avant d’appliquer le choix.
  const currentPalette = () =>
    PALETTES.some(([id]) => id === document.body.dataset.palette)
      ? document.body.dataset.palette
      : PALETTES[0][0];
  const applyPalette = (id) => {
    if (PALETTES.some(([known]) => known === id)) document.body.dataset.palette = id;
  };
  let repaintPalette = () => {};
  let palettePending = false;
  const promptStyles = [
    ["native", "D’origine", "Conserver le prompt et le thème du conteneur.", "user@kali:~/lab$"],
    [
      "redwidow",
      "RedWidow",
      "Deux lignes : identité et dossier courant.",
      "┌─[RedWidow] user@kali ~/lab\n└─$",
    ],
    ["compact", "Compact", "Utilisateur, hôte et dossier sur une ligne.", "user@kali:~/lab$"],
    ["minimal", "Minimal", "Le dossier courant, sans couleurs.", "~/lab$"],
  ];
  const validPrompt = (id) => promptStyles.some(([known]) => known === id);
  let terminalPrompt = "native";
  let promptPending = false;
  let repaintPrompt = () => {};
  function terminalPromptSection() {
    const section = el("section", "studio-card studio-prompt");
    section.append(
      el("h2", "", t("Prompt du terminal Docker")),
      el(
        "p",
        "studio-help",
        t(
          "Le texte avant le curseur, pas une bannière. S’applique aux nouveaux terminaux Bash ouverts par RedWidow, pour Kali et Exegol. Les terminaux déjà ouverts restent inchangés.",
        ),
      ),
    );
    const group = el("div", "prompt-grid");
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", t("Prompt du terminal Docker"));
    const status = el("p", "studio-help");
    status.setAttribute("role", "status");
    const cards = promptStyles.map(([id, label, detail, example]) => {
      const card = el("button", "prompt-card");
      card.type = "button";
      card.dataset.prompt = id;
      card.setAttribute("role", "radio");
      const title = el("span", "prompt-title", t(label));
      const check = decorative(window.RedWidowIcons.create("check"));
      check.classList.add("prompt-check");
      title.append(check);
      const preview = el("pre", "prompt-preview", example);
      preview.setAttribute("aria-hidden", "true");
      card.append(title, el("span", "studio-help", t(detail)), preview);
      return card;
    });
    repaintPrompt = (message = "") => {
      promptPending = false;
      group.setAttribute("aria-busy", "false");
      status.textContent = message;
      for (const card of cards) {
        const selected = card.dataset.prompt === terminalPrompt;
        card.setAttribute("aria-checked", String(selected));
        card.setAttribute("aria-disabled", "false");
        card.tabIndex = selected ? 0 : -1;
      }
    };
    const choose = (card) => {
      if (promptPending || card.dataset.prompt === terminalPrompt) return;
      promptPending = true;
      group.setAttribute("aria-busy", "true");
      for (const item of cards) item.setAttribute("aria-disabled", "true");
      status.textContent = t("Enregistrement…");
      vscode.postMessage({ type: "setTerminalPrompt", value: card.dataset.prompt });
    };
    cards.forEach((card, index) => {
      card.addEventListener("click", () => choose(card));
      card.addEventListener("keydown", (event) => {
        const next = {
          ArrowRight: index + 1,
          ArrowDown: index + 1,
          ArrowLeft: index - 1,
          ArrowUp: index - 1,
          Home: 0,
          End: cards.length - 1,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        if (promptPending) return;
        const target = cards[(next + cards.length) % cards.length];
        target.focus();
        choose(target);
      });
    });
    group.append(...cards);
    repaintPrompt();
    section.append(
      group,
      status,
      el(
        "p",
        "studio-help",
        t(
          "Aperçus illustratifs. Le nom de l’utilisateur, l’hôte et le dossier suivent le terminal. Aucun fichier .bashrc n’est modifié. Choisissez D’origine pour retrouver votre thème habituel.",
        ),
      ),
    );
    return section;
  }
  // Offres gratuites : carte repliable, ouverte tant qu'aucun fournisseur n'est connecté. Les liens
  // officiels sont désignés par une clé fixe ; l'hôte seul connaît les adresses.
  const FREE_GUIDE_OPTIONS = [
    {
      key: "zen",
      row: "oc-opencode",
      title: "OpenCode Zen (modèles gratuits)",
      who: "Pour qui : tout le monde.",
      how: "Connexion : Configurer, puis choisir OpenCode et se connecter avec la clé Zen.",
      limit: "Limite : selon l’offre du fournisseur ; l’app signale le dépassement du quota.",
    },
    {
      key: "copilot",
      row: "oc-github-copilot",
      title: "GitHub Copilot (gratuit avec le GitHub Student Developer Pack)",
      who: "Pour qui : étudiants et enseignants éligibles au Student Developer Pack.",
      how: "Connexion : Configurer, puis suivre la connexion GitHub proposée.",
      limit: "Limite : selon l’offre du fournisseur.",
    },
    {
      key: "gemini",
      row: "google",
      title: "Google Gemini (clé AI Studio, offre gratuite)",
      who: "Pour qui : tout compte Google.",
      how: "Connexion : créer une clé dans AI Studio, puis Configurer et la saisir dans la boîte sécurisée.",
      limit: "Limite : selon l’offre du fournisseur.",
    },
    {
      key: "openrouter",
      row: "oc-openrouter",
      title: "OpenRouter (modèles :free)",
      who: "Pour qui : tout le monde, avec un compte OpenRouter.",
      how: "Connexion : Configurer, saisir la clé OpenRouter, puis choisir un modèle dont l’id finit par :free.",
      limit: "Limite : selon l’offre du fournisseur.",
    },
  ];
  function freeGuideCard(view, auth) {
    const catalog = view.providerCatalog ?? [];
    const connected =
      auth.claude === true || auth.openai === true || catalog.some((p) => p.connected === true);
    const card = el("details", "free-guide");
    card.open = !connected;
    card.append(el("summary", "", t("Utiliser RedWidow gratuitement")));
    const list = el("div", "free-guide-list");
    for (const option of FREE_GUIDE_OPTIONS) {
      const item = el("div", "free-guide-option");
      item.dataset.free = option.key;
      item.append(
        el("h3", "", t(option.title)),
        el("p", "studio-help", t(option.who)),
        el("p", "studio-help", t(option.how)),
        el("p", "studio-help", t(option.limit)),
      );
      const present = catalog.some((p) => p.id === option.row);
      const action = present
        ? el("button", "ghost free-guide-configure", t("Configurer"))
        : el("button", "ghost free-guide-refresh", t("Actualiser le catalogue"));
      action.type = "button";
      action.addEventListener("click", () =>
        vscode.postMessage(
          present
            ? { type: "configureProvider", id: option.row }
            : { type: "refreshProviderCatalog" },
        ),
      );
      const link = el("button", "ghost free-guide-link", t("Page officielle"));
      link.type = "button";
      link.addEventListener("click", () =>
        vscode.postMessage({ type: "openFreeGuideLink", key: option.key }),
      );
      item.append(action, link);
      list.append(item);
    }
    card.append(list);
    return card;
  }
  // Fournisseurs (Global) : statut en présence/absence seulement ; aucune valeur de secret ni champ de saisie ici.
  // Le jeton se saisit dans la boîte sécurisée de VS Code, ouverte par l'hôte (commande « Configurer »).
  function providersPage(view) {
    const sec = el("section", "studio-card");
    sec.append(
      el("h2", "", t("Fournisseurs IA")),
      el(
        "p",
        "studio-help",
        t(
          "Configurez une connexion, puis activez son accès dans le chat. Les clés restent dans le stockage sécurisé ou le gestionnaire du fournisseur.",
        ),
      ),
    );
    const caps = view.capabilities ?? { providers: [] };
    const auth = view.providerAuth ?? {};
    sec.append(freeGuideCard(view, auth));
    if (view.providerAuthFile)
      sec.append(
        el("p", "studio-help", t("Fichier OpenCode recherché : {0}", { 0: view.providerAuthFile })),
      );
    const keyState = (present) => (present ? t("clé présente : oui") : t("clé présente : non"));
    const providerRow = (p, detail, parent = sec) => {
      const row = el("div", "capability-row");
      const toggle = el("button", "resource-toggle", p.label);
      toggle.type = "button";
      toggle.id = `capability-provider-${p.id}`;
      toggle.setAttribute("role", "switch");
      const status = el("span", "studio-help");
      status.setAttribute("role", "status");
      const paint = (error = false) => {
        const change = providerChanges.get(p.id);
        toggle.setAttribute(
          "aria-checked",
          String(change?.enabled ?? caps.providers.includes(p.id)),
        );
        toggle.setAttribute("aria-disabled", String(change?.pending === true));
        status.textContent = error ? t("Impossible d’enregistrer ce fournisseur. Réessayez.") : "";
      };
      providerPainters.set(p.id, paint);
      paint();
      toggle.addEventListener("click", () => {
        if (providerChanges.get(p.id)?.pending) return;
        const on = toggle.getAttribute("aria-checked") !== "true";
        providerChanges.set(p.id, { enabled: on, previous: !on, pending: true });
        paint();
        vscode.postMessage({ type: "setCapability", kind: "provider", id: p.id, enabled: on });
      });
      row.append(toggle, el("span", "studio-help", detail), status);
      const button = el("button", "ghost resource-configure", t("Configurer"));
      button.type = "button";
      button.addEventListener("click", () =>
        vscode.postMessage({ type: "configureProvider", id: p.id }),
      );
      row.append(button);
      const test = el("button", "ghost resource-test", t("Tester la connexion"));
      test.type = "button";
      test.dataset.provider = p.id;
      const result = el("span", "studio-help provider-test-result");
      result.setAttribute("role", "status");
      const paintTest = () => {
        const check = providerChecks.get(p.id);
        test.disabled = check?.pending === true;
        result.textContent = check?.pending
          ? t("Test du catalogue en cours…")
          : (check?.text ?? "");
        result.classList.toggle("error", check?.error === true);
      };
      providerCheckPainters.set(p.id, paintTest);
      paintTest();
      test.addEventListener("click", () => {
        if (providerChecks.get(p.id)?.pending) return;
        providerChecks.set(p.id, { pending: true });
        paintTest();
        vscode.postMessage({ type: "testProviderConnection", id: p.id });
      });
      row.append(test, result);
      const block = vaultBlock(p.id);
      if (block === null) {
        parent.append(row);
        return;
      }
      const wrap = el("div", "provider-block");
      wrap.append(row, block);
      parent.append(wrap);
    };
    // Coffre à clés (ADR 0056) : section « Clés » seulement pour un fournisseur présent dans `vault`.
    const shownVault = new Set();
    const vaultBlock = (id) => {
      const entries = view.vault?.[id];
      if (Array.isArray(entries)) {
        shownVault.add(id);
        return vaultKeys(id, entries);
      }
      return id === "claude" && auth.claude === true
        ? el("p", "studio-help", t("Jeton d'abonnement, hors du coffre"))
        : null;
    };
    const allProviders = view.providerCatalog ?? [];
    for (const p of allProviders.filter((p) => !p.runtimeId))
      providerRow(
        p,
        p.id === "claude" || p.id === "openai"
          ? keyState(auth[p.id] === true)
          : t("connexion gérée par OpenCode"),
      );
    const catalogHeader = el("div", "provider-catalog-head");
    catalogHeader.append(el("h3", "", t("Fournisseurs OpenCode")));
    const refreshProviders = el("button", "ghost", t("Actualiser le catalogue"));
    refreshProviders.type = "button";
    refreshProviders.disabled = view.providerCatalogStatus === "loading";
    refreshProviders.addEventListener("click", () =>
      vscode.postMessage({ type: "refreshProviderCatalog" }),
    );
    catalogHeader.append(refreshProviders);
    sec.append(catalogHeader);
    const providerStatus = el(
      "p",
      "studio-help",
      view.providerCatalogStatus === "loading"
        ? t("Chargement du catalogue OpenCode…")
        : view.providerCatalogError ||
            t(
              "Activez les fournisseurs souhaités. OpenCode conserve aussi son accès général à tous les modèles connectés.",
            ),
    );
    providerStatus.setAttribute("role", "status");
    sec.append(providerStatus);
    const searchProviders = el("input", "provider-catalog-search");
    searchProviders.type = "search";
    searchProviders.id = "provider-catalog-filter";
    searchProviders.value = providerFilter;
    searchProviders.placeholder = t("Rechercher un fournisseur…");
    searchProviders.setAttribute("aria-label", t("Rechercher un fournisseur"));
    const providerList = el("div", "provider-catalog-list");
    for (const p of allProviders.filter((p) => p.runtimeId))
      providerRow(p, keyState(p.connected === true), providerList);
    const filterProviders = () => {
      providerFilter = searchProviders.value;
      const query = searchProviders.value.trim().toLocaleLowerCase();
      for (const row of providerList.children)
        row.hidden = !row.textContent.toLocaleLowerCase().includes(query);
    };
    searchProviders.addEventListener("input", filterProviders);
    filterProviders();
    sec.append(searchProviders, providerList);
    // Fournisseur du coffre absent du catalogue : sa section reste accessible.
    for (const id of Object.keys(view.vault ?? {}))
      if (!shownVault.has(id)) sec.append(el("h3", "", id), vaultKeys(id, view.vault[id]));
    const addProvider = el("button", "ghost", t("Ajouter Ollama / un endpoint compatible"));
    addProvider.type = "button";
    addProvider.addEventListener("click", () =>
      vscode.postMessage({ type: "configureProvider", id: "add" }),
    );
    sec.append(addProvider);
    return sec;
  }
  // Section « Clés » d'un fournisseur (ADR 0056). Reçoit rang, libellé, empreinte, état et délai : jamais une valeur.
  // L'ajout se fait dans la boîte sécurisée de l'hôte ; seul le libellé se modifie ici.
  const MAX_VAULT_KEYS = 10;
  function vaultKeys(provider, entries) {
    const block = el("div", "vault-keys");
    block.dataset.provider = provider;
    block.append(el("h3", "", t("Clés")));
    const clock = (iso) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "";
      const pad = (n) => String(n).padStart(2, "0");
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    const stateLabel = (state) =>
      state === "active" ? t("active") : state === "exhausted" ? t("épuisée") : t("invalide");
    const send = (type, entry, extra = {}) =>
      vscode.postMessage({ type, provider, id: entry.id, ...extra });
    const small = (text, onClick, disabled = false) => {
      const b = el("button", "ghost", text);
      b.type = "button";
      b.disabled = disabled;
      b.addEventListener("click", onClick);
      return b;
    };
    entries.forEach((entry, index) => {
      const row = el("div", "capability-row vault-key");
      row.dataset.keyId = entry.id;
      const title = el(
        "span",
        "vault-key-name",
        t("clé {0} · {1}", { 0: entry.rank, 1: entry.fingerprint }),
      );
      const label = el("span", "studio-help vault-key-label", entry.label ?? "");
      const until = entry.cooldownUntil ? clock(entry.cooldownUntil) : "";
      const state = el(
        "span",
        `studio-help vault-key-state is-${entry.state}`,
        until
          ? `${stateLabel(entry.state)} · ${t("jusqu'à {0}", { 0: until })}`
          : stateLabel(entry.state),
      );
      const rename = small(t("Renommer"), () => {
        const input = el("input", "vault-key-input");
        input.type = "text";
        input.maxLength = 40;
        input.value = entry.label ?? "";
        input.setAttribute("aria-label", t("Libellé de la clé"));
        input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") send("vaultRename", entry, { label: input.value.trim() });
          else if (event.key === "Escape") input.replaceWith(label);
        });
        label.replaceWith(input);
        input.focus?.();
      });
      row.append(
        title,
        label,
        state,
        rename,
        small(t("Monter"), () => send("vaultMove", entry, { direction: "up" }), index === 0),
        small(
          t("Descendre"),
          () => send("vaultMove", entry, { direction: "down" }),
          index === entries.length - 1,
        ),
        small(t("Supprimer"), () => send("vaultRemove", entry)),
      );
      block.append(row);
    });
    const add = small(
      t("Ajouter une clé"),
      () => vscode.postMessage({ type: "vaultAdd", provider }),
      entries.length >= MAX_VAULT_KEYS,
    );
    block.append(add);
    // OpenCode Zen : import explicite de la clé déjà présente dans le auth.json d'OpenCode (aucune valeur ici).
    if (provider === "opencode")
      block.append(
        small(t("Importer la clé d'OpenCode"), () =>
          vscode.postMessage({ type: "vaultImportOpencode" }),
        ),
      );
    return block;
  }
  // Intégrations (Projet) : connecteurs MCP du projet actif, Burp et profil. Leur usage se choisit dans le chat.
  function integrationsPage(view) {
    const sec = el("section", "studio-card");
    sec.append(
      el("h2", "", t("Connecteurs MCP")),
      el(
        "p",
        "studio-help",
        t(
          "Configurez les services locaux du projet actif. Le chat les propose ensuite dans le menu + pour une sélection explicite. Quatre services maximum.",
        ),
      ),
    );
    const configured = view.mcpConfigured ?? [];
    for (const entry of view.mcpCatalog ?? []) {
      const row = el("div", "capability-row");
      row.append(
        el("span", "studio-ellipsis", entry.label),
        el(
          "span",
          "studio-help",
          configured.some((c) => c.id === entry.id) ? t("configuré") : t("non configuré"),
        ),
      );
      const button = el("button", "ghost resource-configure", t("Configurer"));
      button.type = "button";
      button.addEventListener("click", () =>
        vscode.postMessage({ type: "configureMcp", id: entry.id }),
      );
      row.append(button);
      sec.append(row);
    }
    sec.append(el("h2", "", "Burp Suite MCP"));
    sec.append(
      el(
        "p",
        "studio-help",
        view.burpEnabled
          ? t("Connexion locale activée. Les appels aux outils restent soumis à la gate RedWidow.")
          : t(
              "Connexion désactivée. Installez l’extension MCP officielle dans Burp Suite pour la connecter.",
            ),
      ),
    );
    const configure = el("button", "ghost", t("Configurer Burp Suite MCP…"));
    const test = el("button", "ghost", t("Tester la connexion"));
    configure.type = test.type = "button";
    configure.id = "burp-configure";
    test.id = "burp-test";
    configure.addEventListener("click", () => vscode.postMessage({ type: "configureBurp" }));
    test.addEventListener("click", () => vscode.postMessage({ type: "testBurp" }));
    sec.append(configure, test);
    if (view.burpStatus) {
      const status = el("p", "studio-help", t(view.burpStatus));
      status.setAttribute("role", "status");
      sec.append(status);
    }
    sec.append(
      el("h2", "", t("Profil")),
      el(
        "p",
        "studio-help",
        view.agentProfile
          ? `${t("Profil par défaut du projet :")} ${view.agentProfile}`
          : t("Aucun profil par défaut."),
      ),
      el("p", "studio-help", t("La méthode d’une conversation se choisit dans le chat.")),
    );
    return sec;
  }
  function appearancePage() {
    const sec = el("section", "studio-card");
    sec.append(
      el("h2", "", t("Apparence")),
      el(
        "p",
        "studio-help",
        t(
          "Choisissez le jeu de couleurs de RedWidow. Il s’applique aussitôt à toutes les vues et s’adapte aux thèmes clair, sombre et contraste élevé de VS Code.",
        ),
      ),
    );
    if (
      document.body.classList.contains("vscode-high-contrast") ||
      document.body.classList.contains("vscode-high-contrast-light")
    ) {
      sec.append(
        el(
          "p",
          "studio-help pal-note",
          t(
            "En contraste élevé, RedWidow utilise les couleurs du thème : le choix est enregistré et s’applique dès que vous changez de thème.",
          ),
        ),
      );
    }
    const group = el("div", "pal-grid");
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", t("Jeu de couleurs"));
    const paletteStatus = el("p", "studio-help");
    paletteStatus.setAttribute("role", "status");
    const cards = PALETTES.map(([id, label, detail]) => {
      const card = el("button", "pal-card");
      card.type = "button";
      card.dataset.palette = id;
      card.setAttribute("role", "radio");
      const logo =
        window.RedWidowSpider?.createMini("brand rw-spider rw-mini pal-logo") ??
        window.RedWidowIcons.createBrand("brand pal-logo");
      const swatches = el("span", "pal-sw");
      swatches.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 6; i++) swatches.append(el("i"));
      const bar = el("span", "pal-bar");
      bar.setAttribute("aria-hidden", "true");
      bar.append(el("span", "pal-bar-fill"), el("span", "pal-bar-knob"));
      const top = el("span", "pal-top");
      top.append(logo, swatches);
      const preview = el("span", "pal-preview");
      preview.append(top, bar);
      const text = el("span", "pal-text");
      text.append(el("span", "pal-name", t(label)), el("span", "pal-desc", t(detail)));
      const check = decorative(el("span", "pal-check"));
      check.append(window.RedWidowIcons.create("check"));
      card.append(preview, text, check);
      return card;
    });
    repaintPalette = (error = "") => {
      palettePending = false;
      group.setAttribute("aria-busy", "false");
      paletteStatus.textContent = error;
      const now = currentPalette();
      for (const card of cards) {
        card.setAttribute("aria-disabled", "false");
        const on = card.dataset.palette === now;
        card.setAttribute("aria-checked", String(on));
        card.tabIndex = on ? 0 : -1;
      }
    };
    const choose = (card) => {
      if (palettePending) return;
      palettePending = true;
      group.setAttribute("aria-busy", "true");
      const id = card.dataset.palette;
      for (const item of cards) item.setAttribute("aria-disabled", "true");
      paletteStatus.textContent = t("Enregistrement…");
      vscode.postMessage({ type: "setPalette", palette: id });
    };
    cards.forEach((card, i) => {
      card.addEventListener("click", () => choose(card));
      card.addEventListener("keydown", (event) => {
        if (palettePending) {
          event.preventDefault();
          return;
        }
        const last = cards.length - 1;
        const next = {
          ArrowRight: i + 1,
          ArrowDown: i + 1,
          ArrowLeft: i - 1,
          ArrowUp: i - 1,
          Home: 0,
          End: last,
        }[event.key];
        if (next === void 0) return;
        event.preventDefault();
        const target = cards[(next + cards.length) % cards.length];
        target.focus();
        choose(target);
      });
    });
    group.append(...cards);
    repaintPalette();
    sec.append(group, paletteStatus);
    const content = el("div", "studio-appearance");
    content.append(terminalPromptSection(), sec);
    return content;
  }
  function empty(title, text) {
    const sec = el("section", "studio-card");
    sec.append(el("h2", "", title), el("p", "studio-help", text));
    return sec;
  }
  const SVG_NS = "http://www.w3.org/2000/svg";
  const KIND_ICON_SHAPES = {
    host: [
      ["rect", { x: "2.5", y: "3.5", width: "11", height: "7", rx: "1" }],
      ["line", { x1: "5", y1: "12.5", x2: "11", y2: "12.5" }],
    ],
    site: [
      ["circle", { cx: "8", cy: "8", r: "5.5" }],
      ["path", { d: "M8 2.5C5.7 2.5 5.7 13.5 8 13.5C10.3 13.5 10.3 2.5 8 2.5Z" }],
      ["line", { x1: "2.5", y1: "8", x2: "13.5", y2: "8" }],
    ],
    credential: [
      ["circle", { cx: "5", cy: "8", r: "2.5" }],
      ["line", { x1: "7.4", y1: "8", x2: "13", y2: "8" }],
      ["line", { x1: "13", y1: "8", x2: "13", y2: "10.5" }],
      ["line", { x1: "10.6", y1: "8", x2: "10.6", y2: "10" }],
    ],
    step: [["path", { d: "M5 3L11 8L5 13" }]],
    loot: [
      ["line", { x1: "4", y1: "2.5", x2: "4", y2: "13.5" }],
      ["path", { d: "M4 3L12 5.5L4 8" }],
    ],
  };
  function kindIcon(kind) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("class", "kc-ico-svg");
    for (const [tag, attrs] of KIND_ICON_SHAPES[kind] || []) {
      const shape = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
      svg.append(shape);
    }
    return svg;
  }
  const STATE_BADGE = {
    confirmed: "✓",
    hypothesis: "?",
    failed: "✕",
  };
  function killchainGraphView(graph, findings, projectId, evidence) {
    const wrap = el("div", "studio-kc");
    const bar = el("div", "kc-bar");
    graphBar = bar;
    const fit = el("button", "ghost kc-btn");
    fit.type = "button";
    fit.title = t("Ajuster le graphe à la fenêtre (0)");
    fit.append(window.RedWidowIcons.create("fit"), el("span", "btn-text", t("Ajuster")));
    const zoomOut = el("button", "ghost kc-btn kc-zoom");
    zoomOut.type = "button";
    zoomOut.title = t("Dézoomer (−)");
    zoomOut.setAttribute("aria-label", t("Dézoomer"));
    zoomOut.append(window.RedWidowIcons.create("minus"));
    const zoomIn = el("button", "ghost kc-btn kc-zoom");
    zoomIn.type = "button";
    zoomIn.title = t("Zoomer (+)");
    zoomIn.setAttribute("aria-label", t("Zoomer"));
    zoomIn.append(window.RedWidowIcons.create("plus"));
    bar.append(fit, zoomOut, zoomIn);
    const report = el("button", "ghost kc-btn kc-report");
    report.append(
      window.RedWidowIcons.create("file"),
      el("span", "btn-text", t("Exporter le brouillon")),
    );
    report.type = "button";
    report.title = t("Rapport Markdown du projet, identifiants et loot exclus");
    report.disabled = typeof projectId !== "string";
    report.addEventListener("click", () => {
      if (!report.disabled) vscode.postMessage({ type: "exportReport", projectId });
    });
    bar.append(report);
    const preview = el("button", "ghost kc-btn kc-report-preview");
    preview.append(
      window.RedWidowIcons.create("file"),
      el("span", "btn-text", t("Aperçu du rapport")),
    );
    preview.type = "button";
    preview.disabled = typeof projectId !== "string";
    preview.addEventListener("click", () => {
      if (!preview.disabled) vscode.postMessage({ type: "openReport", projectId });
    });
    bar.append(preview);
    const image = el("button", "ghost kc-btn kc-image");
    image.append(
      window.RedWidowIcons.create("image"),
      el("span", "btn-text", t("Exporter tout le graphe en SVG…")),
    );
    image.type = "button";
    image.title = t(
      "Image SVG de tous les éléments, noms complets et liens (sans filtre ni cadrage)",
    );
    image.disabled = typeof projectId !== "string";
    image.addEventListener("click", () => {
      if (!image.disabled) vscode.postMessage({ type: "exportKillchain", projectId });
    });
    bar.append(image);
    const flow = el("button", "ghost kc-btn kc-flow");
    flow.type = "button";
    flow.textContent = "Attack Flow";
    flow.title = t("Exporter les étapes confirmées au format Attack Flow 2.0");
    flow.disabled = typeof projectId !== "string";
    flow.addEventListener("click", () => {
      if (!flow.disabled) vscode.postMessage({ type: "exportAttackFlow", projectId });
    });
    bar.append(flow);
    // Fiche flottante du nœud sélectionné : contenu complet et suppression, hors de la barre du haut.
    const selection = el("div", "kc-node-card");
    const selectedLabel = el("span", "kc-card-title");
    const nodeMeta = el("div", "kc-card-meta");
    const closeCard = el("button", "ghost kc-btn kc-card-close", "×");
    closeCard.type = "button";
    closeCard.setAttribute("aria-label", t("Fermer"));
    closeCard.addEventListener("click", () => {
      selectedFinding = null;
      paintFindingSelection();
    });
    const remove = el("button", "ghost kc-btn kc-delete");
    remove.type = "button";
    remove.title = t("Supprimer l’élément sélectionné");
    const trash = document.createElementNS(SVG_NS, "svg");
    trash.setAttribute("viewBox", "0 0 16 16");
    trash.setAttribute("class", "kc-ico-svg");
    const trashPath = document.createElementNS(SVG_NS, "path");
    trashPath.setAttribute("d", "M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.5 9h7l.5-9M6.5 7v4M9.5 7v4");
    trash.append(trashPath);
    remove.append(decorative(trash), el("span", "btn-text", t("Supprimer")));
    const proofs = el("div", "kc-proofs");
    const cardHead = el("div", "kc-card-head");
    cardHead.append(selectedLabel, closeCard);
    const cardFoot = el("div", "kc-card-foot");
    cardFoot.append(remove);
    selection.append(cardHead, nodeMeta, proofs, cardFoot);
    selection.addEventListener("click", (event) => event.stopPropagation());
    const edgeSelection = el("div", "kc-selection kc-edge-selection");
    const edgeLabel = el("span", "kc-selection-label");
    const mark = el("button", "ghost kc-btn kc-mark-path", t("Chemin retenu"));
    mark.type = "button";
    mark.setAttribute("aria-pressed", "false");
    edgeSelection.append(edgeLabel, mark);
    edgeSelection.addEventListener("click", (event) => event.stopPropagation());
    bar.append(edgeSelection);
    const retainedEdges = /* @__PURE__ */ new Set();
    for (const entry of findings ?? []) {
      for (const parent of entry?.pathFrom ?? [])
        retainedEdges.add(JSON.stringify([parent, entry.id]));
    }
    const edgeKey = (edge) => JSON.stringify([edge.from, edge.to]);
    // Rejouer : parcourt le chemin retenu nœud par nœud, crochets verrouillés.
    const replay = el("button", "ghost kc-btn kc-replay");
    replay.type = "button";
    replay.title = t("Visualiser les liens retenus, étape par étape. Aucune commande exécutée.");
    replay.setAttribute("aria-pressed", "false");
    replay.append(window.RedWidowIcons.create("play"), el("span", "btn-text", t("Rejouer")));
    image.after(replay);
    const replayStatus = el("span", "kc-replay-status");
    replayStatus.setAttribute("role", "status");
    replay.after(replayStatus);
    const edgeElements = [];
    const nodeButtons = /* @__PURE__ */ new Map();
    paintFindingSelection = () => {
      const selected = graph.nodes.find((node) => node.id === selectedFinding);
      selection.hidden = !selected;
      proofs.replaceChildren();
      const finding = findings?.find((row) => row.id === selectedFinding);
      for (const id of finding?.evidenceIds ?? []) {
        const proof = evidence?.find((row) => row.id === id);
        const button = el("button", "ghost kc-btn", proof?.label ?? t("Preuve indisponible"));
        button.type = "button";
        button.disabled = !proof;
        button.title = proof
          ? `${proof.source.reference} · ${proof.capturedAt} · SHA-256 ${proof.sha256}`
          : id;
        button.addEventListener(
          "click",
          () => proof && vscode.postMessage({ type: "openEvidence", projectId, id }),
        );
        proofs.append(button);
      }
      selectedLabel.textContent = selected?.label ?? "";
      selectedLabel.title = selected?.label ?? "";
      nodeMeta.textContent = [
        finding?.kind,
        finding?.state,
        finding?.technique,
        finding?.tactic,
        ...findingPrecisionLabels(finding),
      ]
        .filter(Boolean)
        .join(" · ");
      nodeMeta.hidden = nodeMeta.textContent === "";
      remove.disabled =
        !selected ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
          projectId ?? "",
        ) ||
        pendingFindingDelete !== null;
      remove.setAttribute("aria-busy", String(pendingFindingDelete !== null));
      const edge = graph.edges.find(
        (row) => selectedEdge && row.from === selectedEdge.from && row.to === selectedEdge.to,
      );
      edgeSelection.hidden = !edge;
      edgeLabel.textContent = edge
        ? `${graph.nodes.find((n) => n.id === edge.from)?.label} → ${graph.nodes.find((n) => n.id === edge.to)?.label}`
        : "";
      edgeLabel.title = edgeLabel.textContent;
      const retained = edge && retainedEdges.has(edgeKey(edge));
      mark.textContent = retained ? t("Retirer du chemin") : t("Marquer le chemin");
      mark.setAttribute("aria-pressed", String(!!retained));
      mark.disabled = !edge || pendingPathEdge !== null || !/^[0-9a-f-]{36}$/.test(projectId ?? "");
      mark.setAttribute("aria-busy", String(pendingPathEdge !== null));
      for (const { edge: row, hit } of edgeElements) {
        hit.setAttribute("aria-pressed", String(!!edge && edgeKey(row) === edgeKey(edge)));
      }
      for (const [id, node] of nodeButtons) {
        node.setAttribute("aria-pressed", String(id === selectedFinding));
        node.classList.toggle("is-selected", id === selectedFinding);
      }
    };
    mark.addEventListener("click", () => {
      if (mark.disabled || !selectedEdge) return;
      pendingPathEdge = { projectId, ...selectedEdge };
      showGraphError("");
      paintFindingSelection();
      vscode.postMessage({
        type: "setPathEdge",
        ...pendingPathEdge,
        retained: !retainedEdges.has(edgeKey(selectedEdge)),
      });
    });
    remove.addEventListener("click", () => {
      if (remove.disabled || selectedFinding === null) return;
      pendingFindingDelete = { projectId, id: selectedFinding };
      showGraphError("");
      paintFindingSelection();
      vscode.postMessage({ type: "deleteFinding", projectId, id: selectedFinding });
    });
    const viewport = el("div", "kc-viewport");
    const canvas = el("div", "kc-canvas");
    const pad = KC_PAD;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "kc-edges");
    svg.setAttribute("aria-label", t("Liens du graphe"));
    svg.setAttribute("width", String(graph.width + pad * 2));
    svg.setAttribute("height", String(graph.height + pad * 2));
    const defs = document.createElementNS(SVG_NS, "defs");
    const marker = document.createElementNS(SVG_NS, "marker");
    marker.setAttribute("id", "kc-arrow");
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "8");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6");
    marker.setAttribute("markerHeight", "6");
    marker.setAttribute("orient", "auto-start-reverse");
    const tip = document.createElementNS(SVG_NS, "path");
    tip.setAttribute("d", "M0 0 L10 5 L0 10 z");
    tip.setAttribute("class", "kc-tip");
    marker.append(tip);
    defs.append(marker);
    const retainedMarker = document.createElementNS(SVG_NS, "marker");
    for (const [name, value] of Object.entries({
      id: "kc-arrow-path",
      viewBox: "0 0 10 10",
      refX: "8",
      refY: "5",
      markerWidth: "6",
      markerHeight: "6",
      orient: "auto-start-reverse",
    }))
      retainedMarker.setAttribute(name, value);
    const retainedTip = document.createElementNS(SVG_NS, "path");
    retainedTip.setAttribute("d", "M0 0 L10 5 L0 10 z");
    retainedTip.setAttribute("class", "kc-tip is-path");
    retainedMarker.append(retainedTip);
    defs.append(retainedMarker);
    svg.append(defs);
    const pos = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const e of graph.edges) {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) continue;
      const x1 = a.x + a.w / 2 + KC.diameter / 2 + pad;
      const y1 = a.y + KC.diameter / 2 + pad;
      const x2 = b.x + b.w / 2 - KC.diameter / 2 + pad;
      const y2 = b.y + KC.diameter / 2 + pad;
      const dx = Math.max(32, Math.abs(x2 - x1) / 2);
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`);
      const retained = retainedEdges.has(edgeKey(e));
      path.setAttribute("class", `kc-edge${retained ? " is-path" : ""}`);
      path.setAttribute("marker-end", retained ? "url(#kc-arrow-path)" : "url(#kc-arrow)");
      path.setAttribute("aria-hidden", "true");
      const hit = document.createElementNS(SVG_NS, "path");
      hit.setAttribute("d", `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`);
      hit.setAttribute("class", "kc-edge-hit");
      hit.setAttribute("role", "button");
      hit.setAttribute("tabindex", "0");
      hit.setAttribute(
        "aria-label",
        t`Lien ${a.label} vers ${b.label}${retained ? t(", chemin retenu") : ""}`,
      );
      const selectEdge = (event) => {
        event?.stopPropagation?.();
        selectedFinding = null;
        selectedEdge = { from: e.from, to: e.to };
        paintFindingSelection();
      };
      hit.addEventListener("pointerdown", (event) => event.stopPropagation());
      hit.addEventListener("click", selectEdge);
      hit.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectEdge(event);
        }
      });
      edgeElements.push({ edge: e, path, hit });
      svg.append(path, hit);
    }
    canvas.append(svg);
    for (const n of graph.nodes) {
      const node = el("div", `kc-node is-${n.state} kind-${n.kind}`);
      node.style.setProperty("left", `${n.x + pad}px`);
      node.style.setProperty("top", `${n.y + pad}px`);
      node.style.setProperty("width", `${n.w}px`);
      const head = el("div", "kc-node-head");
      const ico = el("span", "kc-node-ico");
      ico.append(decorative(kindIcon(n.kind)));
      head.append(ico);
      const stateLabel = t(STATE_LABEL[n.state] || n.state);
      const badge = el("span", `kc-node-badge is-${n.state}`, STATE_BADGE[n.state] || "");
      badge.setAttribute("role", "img");
      badge.setAttribute("aria-label", stateLabel);
      head.append(badge);
      node.append(head);
      node.append(el("span", "kc-node-label", n.label));
      if (n.meta) node.append(el("span", "kc-node-meta", n.meta));
      node.title = [n.label, t(KIND_LABEL[n.kind] || n.kind), stateLabel, n.meta]
        .filter(Boolean)
        .join(" · ");
      node.tabIndex = 0;
      node.setAttribute("role", "button");
      node.setAttribute(
        "aria-label",
        [n.label, t(KIND_LABEL[n.kind] || n.kind), stateLabel, n.meta].filter(Boolean).join(" · "),
      );
      const select = (event) => {
        event?.stopPropagation?.();
        selectedEdge = null;
        selectedFinding = n.id;
        paintFindingSelection();
      };
      node.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      node.addEventListener("click", select);
      node.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        select();
      });
      nodeButtons.set(n.id, node);
      canvas.append(node);
    }
    paintFindingSelection();
    const replayOrder = [...new Set([...retainedEdges].flatMap((key) => JSON.parse(key)))]
      .map((id) => graph.nodes.find((node) => node.id === id))
      .filter(Boolean)
      .sort((a, b) => a.x - b.x || a.y - b.y);
    replay.disabled = replayOrder.length === 0;
    let replayTimer = 0;
    const stopReplay = () => {
      clearTimeout(replayTimer);
      replayTimer = 0;
      for (const node of nodeButtons.values()) node.classList.remove("is-replay", "is-visited");
      for (const { path } of edgeElements) path.classList.remove("is-lit");
      viewport.classList.remove("is-replaying");
      replay.setAttribute("aria-pressed", "false");
      replay.firstChild.replaceWith(window.RedWidowIcons.create("play"));
      replay.lastChild.textContent = t("Rejouer");
    };
    cancelReplay = stopReplay;
    const replayStep = (index) => {
      if (!replay.isConnected) return stopReplay();
      if (index >= replayOrder.length) {
        replayStatus.textContent = t("Parcours visualisé.");
        replayTimer = setTimeout(() => {
          stopReplay();
          replayStatus.textContent = "";
        }, 1400);
        return;
      }
      const current = replayOrder[index];
      for (const node of nodeButtons.values()) node.classList.remove("is-replay");
      nodeButtons.get(current.id)?.classList.add("is-replay", "is-visited");
      const visited = new Set(replayOrder.slice(0, index + 1).map((node) => node.id));
      for (const { edge, path } of edgeElements)
        path.classList.toggle(
          "is-lit",
          retainedEdges.has(edgeKey(edge)) && visited.has(edge.from) && visited.has(edge.to),
        );
      replayStatus.textContent = t`Étape ${index + 1}/${replayOrder.length} : ${current.label}`;
      replayTimer = setTimeout(() => replayStep(index + 1), 700);
    };
    replay.addEventListener("click", (event) => {
      event.stopPropagation();
      if (replayTimer) {
        stopReplay();
        replayStatus.textContent = t("Rejeu interrompu.");
        return;
      }
      stopReplay();
      clearSelection();
      viewport.classList.add("is-replaying");
      replay.setAttribute("aria-pressed", "true");
      replay.firstChild.replaceWith(window.RedWidowIcons.create("stop"));
      replay.lastChild.textContent = t("Arrêter");
      replayStep(0);
    });
    viewport.append(canvas);
    const aside = el("aside", "kc-legend");
    const legendHead = el("div", "kc-legend-head");
    const legendToggle = el("button", "ghost kc-legend-toggle");
    legendToggle.type = "button";
    legendToggle.setAttribute("aria-controls", "kc-legend-body");
    legendToggle.append(
      el("span", "btn-text", t("Légende")),
      window.RedWidowIcons.create("caret", "caret"),
    );
    legendHead.append(legendToggle);
    const legendBody = el("div", "kc-legend-body");
    legendBody.id = "kc-legend-body";
    const filterButtons = [];
    const resetFilter = el("button", "ghost kc-filter-reset", t("Tout afficher"));
    resetFilter.type = "button";
    const paintFilter = () => {
      const matching = new Set(
        graph.nodes
          .filter(
            (node) =>
              (!legendFilter.kind || node.kind === legendFilter.kind) &&
              (!legendFilter.state || node.state === legendFilter.state),
          )
          .map((node) => node.id),
      );
      for (const [id, node] of nodeButtons) node.classList.toggle("is-dimmed", !matching.has(id));
      for (const { edge, path, hit } of edgeElements) {
        path.classList.toggle("is-dimmed", !matching.has(edge.from) || !matching.has(edge.to));
        hit.classList.toggle("is-dimmed", !matching.has(edge.from) || !matching.has(edge.to));
      }
      for (const button of filterButtons)
        button.setAttribute(
          "aria-pressed",
          String(legendFilter[button.dataset.filterField] === button.dataset.filterValue),
        );
      resetFilter.disabled = !legendFilter.kind && !legendFilter.state;
    };
    resetFilter.addEventListener("click", () => {
      legendFilter = { kind: null, state: null };
      paintFilter();
    });
    legendBody.append(resetFilter);
    for (const group of killchainLegend(findings)) {
      const sec = el("div", "kc-legend-group");
      sec.append(el("p", "kc-legend-title", group.label));
      const ul = el("ul", "kc-legend-list");
      for (const entry of group.entries) {
        const li = el("li", "");
        const button = el("button", "ghost kc-legend-item");
        button.type = "button";
        const field = entry.kind !== void 0 ? "kind" : "state";
        const value = entry.kind ?? entry.state;
        button.setAttribute("aria-pressed", String(legendFilter[field] === value));
        button.title = t`Mettre en évidence : ${entry.label}`;
        button.addEventListener("click", () => {
          legendFilter[field] = legendFilter[field] === value ? null : value;
          clearSelection();
          paintFilter();
        });
        if (entry.kind !== void 0) {
          const dot = el("span", `kc-dot kind-${entry.kind}`);
          dot.append(decorative(kindIcon(entry.kind)));
          button.append(dot);
        } else {
          button.append(decorative(el("span", `studio-kc-swatch is-${entry.state}`)));
        }
        button.append(el("span", "kc-legend-label", entry.label));
        button.append(el("span", "kc-legend-count", String(entry.count)));
        button.dataset.filterField = field;
        button.dataset.filterValue = value;
        filterButtons.push(button);
        li.append(button);
        ul.append(li);
      }
      sec.append(ul);
      legendBody.append(sec);
    }
    const pathHelp = el(
      "p",
      "studio-help kc-path-help",
      t(
        "Chemin retenu : liens verts marqués par l’agent ou par vous. Sélectionnez un lien pour le modifier.",
      ),
    );
    legendBody.append(pathHelp);
    paintFilter();
    aside.append(legendHead, legendBody);
    const setLegendCollapsed = (collapsed) => {
      legendCollapsed = collapsed;
      aside.classList.toggle("is-collapsed", collapsed);
      wrap.classList.toggle("legend-collapsed", collapsed);
      legendToggle.setAttribute("aria-expanded", String(!collapsed));
      legendBody.hidden = collapsed;
      legendToggle.title = collapsed ? t("Déplier la légende") : t("Replier la légende");
    };
    legendToggle.addEventListener("click", () => setLegendCollapsed(!legendCollapsed));
    if (legendCollapsed === null) {
      legendCollapsed =
        typeof matchMedia === "function" && matchMedia("(max-width: 640px)").matches;
    }
    setLegendCollapsed(legendCollapsed);
    bar.append(
      el(
        "p",
        "studio-help kc-export-help",
        t(
          "Le SVG comprend tous les nœuds, noms et liens, même masqués par le cadrage ou les filtres.",
        ),
      ),
    );
    wrap.append(bar, viewport, aside, selection);
    let scale = graphPose?.scale ?? 1;
    let tx = graphPose?.tx ?? 0;
    let ty = graphPose?.ty ?? 0;
    const mini = el("div", "kc-minimap");
    mini.setAttribute("role", "img");
    mini.setAttribute("aria-label", t("Minimap du graphe : zone actuellement visible"));
    const miniSvg = document.createElementNS(SVG_NS, "svg");
    miniSvg.setAttribute("class", "kc-minimap-svg");
    mini.append(miniSvg);
    viewport.append(mini);
    let miniGeom = null;
    const viewSize = () => {
      const vb = viewport.getBoundingClientRect();
      return { width: vb.width, height: vb.height };
    };
    const paintMinimap = () => {
      miniGeom = killchainMinimap(graph, viewSize(), { scale, tx, ty });
      mini.hidden = !miniGeom.visible;
      if (!miniGeom.visible) return;
      while (miniSvg.firstChild) miniSvg.removeChild(miniSvg.firstChild);
      miniSvg.setAttribute("width", String(miniGeom.width));
      miniSvg.setAttribute("height", String(miniGeom.height));
      for (const r of miniGeom.rects) {
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("class", `kc-minimap-node is-${r.state}`);
        rect.setAttribute("x", String(r.x));
        rect.setAttribute("y", String(r.y));
        rect.setAttribute("width", String(Math.max(1, r.w)));
        rect.setAttribute("height", String(Math.max(1, r.h)));
        miniSvg.append(rect);
      }
      const zone = document.createElementNS(SVG_NS, "rect");
      zone.setAttribute("class", "kc-minimap-zone");
      zone.setAttribute("x", String(miniGeom.zone.x));
      zone.setAttribute("y", String(miniGeom.zone.y));
      zone.setAttribute("width", String(miniGeom.zone.w));
      zone.setAttribute("height", String(miniGeom.zone.h));
      miniSvg.append(zone);
    };
    const apply = () => {
      graphPose = { scale, tx, ty };
      canvas.style.setProperty("transform", `translate(${tx}px, ${ty}px) scale(${scale})`);
      paintMinimap();
    };
    const recenterFrom = (ev) => {
      if (!miniGeom || !miniGeom.visible) return;
      const mb = miniSvg.getBoundingClientRect();
      const next = killchainMinimapRecenter(
        miniGeom,
        viewSize(),
        { scale, tx, ty },
        ev.clientX - mb.left,
        ev.clientY - mb.top,
      );
      tx = next.tx;
      ty = next.ty;
      apply();
    };
    let miniDrag = false;
    mini.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      touched = true;
      miniDrag = true;
      mini.setPointerCapture(ev.pointerId);
      recenterFrom(ev);
    });
    mini.addEventListener("pointermove", (ev) => {
      if (miniDrag) recenterFrom(ev);
    });
    const endMiniDrag = () => {
      miniDrag = false;
    };
    mini.addEventListener("pointerup", endMiniDrag);
    mini.addEventListener("pointercancel", endMiniDrag);
    mini.addEventListener("wheel", (ev) => ev.stopPropagation(), { passive: true });
    const setScale = (next, cx, cy) => {
      const s = Math.min(2.5, Math.max(0.2, next));
      const vb = viewport.getBoundingClientRect();
      const px = cx === void 0 ? vb.width / 2 : cx;
      const py = cy === void 0 ? vb.height / 2 : cy;
      tx = px - ((px - tx) * s) / scale;
      ty = py - ((py - ty) * s) / scale;
      scale = s;
      apply();
    };
    const fitToView = () => {
      const vb = viewport.getBoundingClientRect();
      const gw = graph.width + pad * 2;
      const gh = graph.height + pad * 2;
      if (vb.width === 0 || gw === 0) return;
      scale = Math.min(1, vb.width / gw, vb.height / gh);
      tx = (vb.width - gw * scale) / 2;
      ty = (vb.height - gh * scale) / 2;
      apply();
    };
    fit.addEventListener("click", fitToView);
    zoomIn.addEventListener("click", () => setScale(scale * 1.2));
    zoomOut.addEventListener("click", () => setScale(scale / 1.2));
    viewport.tabIndex = 0;
    viewport.setAttribute("role", "group");
    viewport.setAttribute(
      "aria-label",
      t(
        "Graphe : flèches pour se déplacer, + et − pour zoomer, 0 pour ajuster, Échap pour désélectionner",
      ),
    );
    viewport.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        stopReplay();
        clearSelection();
        return;
      }
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const step = ev.shiftKey ? 160 : 48;
      const moves = {
        ArrowLeft: [step, 0],
        ArrowRight: [-step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      if (moves[ev.key]) {
        tx += moves[ev.key][0];
        ty += moves[ev.key][1];
        apply();
      } else if (ev.key === "+" || ev.key === "=") setScale(scale * 1.2);
      else if (ev.key === "-" || ev.key === "−") setScale(scale / 1.2);
      else if (ev.key === "0") fitToView();
      else return;
      touched = true;
      ev.preventDefault();
    });
    viewport.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const vb = viewport.getBoundingClientRect();
        setScale(
          scale * (ev.deltaY < 0 ? 1.1 : 1 / 1.1),
          ev.clientX - vb.left,
          ev.clientY - vb.top,
        );
      },
      { passive: false },
    );
    let drag = null;
    viewport.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      ignoreGraphClick = false;
      drag = { x: ev.clientX - tx, y: ev.clientY - ty, startX: ev.clientX, startY: ev.clientY };
      viewport.setPointerCapture(ev.pointerId);
      viewport.classList.add("is-panning");
    });
    viewport.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      if (Math.abs(ev.clientX - drag.startX) + Math.abs(ev.clientY - drag.startY) > 4)
        ignoreGraphClick = true;
      tx = ev.clientX - drag.x;
      ty = ev.clientY - drag.y;
      apply();
    });
    const endDrag = () => {
      drag = null;
      viewport.classList.remove("is-panning");
    };
    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", () => {
      endDrag();
      ignoreGraphClick = false;
    });
    let touched = graphPose !== null;
    for (const b of [zoomIn, zoomOut]) b.addEventListener("click", () => (touched = true));
    viewport.addEventListener("wheel", () => (touched = true), { passive: true });
    viewport.addEventListener("pointerdown", () => (touched = true));
    if (typeof ResizeObserver === "function") {
      let disposed = false;
      const observer = new ResizeObserver(() => {
        if (disposed) return;
        if (!touched) fitToView();
        else paintMinimap();
      });
      observer.observe(viewport);
      graphCleanup = () => {
        stopReplay();
        disposed = true;
        observer.disconnect();
      };
    } else {
      graphCleanup = stopReplay;
      if (!touched) fitToView();
    }
    if (touched) apply();
    return wrap;
  }
  // Couverture : données écrites par l’agent, donc rendues par textContent uniquement (jamais de HTML).
  function coverageSection(coverage) {
    const part = el("div", "audit-coverage");
    part.append(el("h3", "", t("Couverture")));
    const model = coverageModel(coverage, coverageFilter);
    if (!model.total) {
      part.append(el("p", "studio-help", t("Aucune case de couverture enregistrée.")));
      return part;
    }
    if (model.counts.confirmed > 0) {
      const count = model.counts.confirmed;
      part.append(
        el(
          "p",
          "coverage-banner",
          count === 1 ? t("1 faille confirmée") : t`${count} failles confirmées`,
        ),
      );
    }
    part.append(
      el("p", "studio-help", t`${model.percent} % des cases testées (${model.total} cases)`),
    );
    const counts = el("p", "audit-filters");
    for (const state of COVERAGE_STATES)
      counts.append(
        el(
          "span",
          `audit-badge coverage-state is-${state}`,
          `${t(state === "prerequisite" ? "Prérequis" : COVERAGE_STATE_LABELS[state])} : ${model.counts[state]}`,
        ),
      );
    part.append(counts);
    const bar = el("div", "audit-filters");
    const field = el("label", "", t("Filtrer par état"));
    const select = el("select", "studio-project-control");
    select.id = "audit-coverage-filter";
    for (const [value, text] of [
      ["all", t("Tous les états")],
      ...COVERAGE_STATES.map((state) => [state, t(COVERAGE_STATE_LABELS[state])]),
    ]) {
      const option = el("option", "", text);
      option.value = value;
      select.append(option);
    }
    select.value = model.filter ?? "all";
    select.addEventListener("change", () => {
      coverageFilter = select.value;
      render(lastView, true);
    });
    field.append(select);
    bar.append(field);
    part.append(bar);
    if (!model.rows.length) {
      part.append(el("p", "studio-help", t("Aucune case dans cet état.")));
      return part;
    }
    const wrap = el("div", "md-table");
    const table = el("table");
    const columns = el("colgroup");
    for (let i = 0; i < 5; i++) columns.append(el("col"));
    table.append(columns);
    const head = el("tr");
    for (const text of ["Surface", "Paramètre", "Classe", "État", "Note"])
      head.append(el("th", "", t(text)));
    table.append(el("thead"));
    table.lastChild.append(head);
    const body = el("tbody");
    for (const cell of model.rows) {
      const row = el("tr");
      row.append(
        el("td", "", String(cell.surface ?? "")),
        el("td", "", String(cell.parameter ?? "")),
        el("td", "", String(cell.testClass ?? "")),
        (() => {
          const td = el("td");
          if (COVERAGE_STATES.includes(cell.state))
            td.append(
              el(
                "span",
                `audit-badge coverage-state is-${cell.state}`,
                t(COVERAGE_STATE_LABELS[cell.state]),
              ),
            );
          return td;
        })(),
        el("td", "", String(cell.note ?? "")),
      );
      body.append(row);
    }
    table.append(body);
    wrap.append(table);
    part.append(wrap);
    return part;
  }
  function auditPage(view, project) {
    const label = (value) => globalThis.RedWidowI18n?.auditLabel(value) ?? value;
    const sec = el("section", "studio-card audit-page");
    sec.append(el("h2", "", t("Audit")));
    if (!project) {
      sec.append(
        el("p", "studio-help", t("Activez un projet pour démarrer sa collecte Audit automatique.")),
      );
      return sec;
    }
    if (view.auditError) {
      const error = el("p", "audit-warning", view.auditError);
      error.setAttribute("role", "alert");
      sec.append(error);
    }
    const audit = view.audit;
    if (!audit) {
      sec.append(el("p", "studio-help", t("Journal d’audit indisponible.")));
      return sec;
    }
    const head = el("div", "audit-toolbar");
    const toggle = el("button", "resource-toggle", t("Capture automatique"));
    toggle.type = "button";
    toggle.id = "audit-enabled";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(audit.enabled));
    toggle.addEventListener("click", () => {
      toggle.disabled = true;
      vscode.postMessage({ type: "setAuditEnabled", projectId: project, enabled: !audit.enabled });
    });
    head.append(toggle, el("span", "audit-badge", audit.enabled ? t("Auto") : t("En pause")));
    const download = el("button", "primary", t("Exporter l’archive d’audit du projet (.zip)…"));
    download.type = "button";
    download.id = "audit-export";
    download.addEventListener("click", () =>
      vscode.postMessage({ type: "exportAudit", projectId: project }),
    );
    head.append(download);
    sec.append(
      head,
      el(
        "p",
        "studio-help",
        t(
          "Actions de l’agent et captures périodiques des terminaux RedWidow associés au projet, même sans IA. Conservation séparée du chat, sans effacement automatique.",
        ),
      ),
      el("p", "studio-help", t("Une exécution enregistrée ne constitue pas un contrôle validé.")),
      el(
        "p",
        "studio-help",
        t(
          "Les captures manuelles sont périodiques et bornées ; les outils externes ne sont pas enregistrés.",
        ),
      ),
      el(
        "p",
        "studio-help",
        t(
          "Le ZIP contient un HTML autonome, le registre, les preuves conservées, les JSONL et un manifeste SHA-256. Ces empreintes ne sont ni une signature ni un horodatage indépendant.",
        ),
      ),
    );
    if (audit.health?.incomplete || !audit.enabled) {
      const warning = el(
        "p",
        "audit-warning",
        t(
          "Collecte partielle : pauses, captures indisponibles ou sorties tronquées. Consultez les traces et le manifeste.",
        ),
      );
      warning.setAttribute("role", "status");
      sec.append(warning);
      if (audit.health?.error) sec.append(el("pre", "audit-raw", audit.health.error));
    }
    if (audit.viewLimited)
      sec.append(
        el(
          "p",
          "audit-warning",
          t(
            "Aperçu limité aux traces récentes. Les journaux conservés restent présents dans le ZIP ; le registre exporté est également un aperçu.",
          ),
        ),
      );
    sec.append(
      el(
        "p",
        "studio-help",
        t`${audit.tests.length} contrôles · ${Math.ceil(audit.bytes / 1024)} Kio conservés`,
      ),
    );
    sec.append(coverageSection(audit.coverage));
    const registry = el("section", "audit-tests");
    registry.setAttribute("aria-labelledby", "audit-registry-title");
    const registryTitle = el("h3", "", t("Registre des contrôles"));
    registryTitle.id = "audit-registry-title";
    registry.append(registryTitle);
    registry.append(
      el(
        "p",
        "studio-help",
        t(
          "Brouillons automatiques et annotations de l’agent : vérifiez objectif, cible et preuves avant de les qualifier.",
        ),
      ),
    );
    if (!audit.tests.length)
      registry.append(el("p", "studio-help", t("Aucun contrôle enregistré.")));
    if (auditPageProject !== project) {
      auditPageIndex = 0;
      auditPageProject = project;
    }
    const pageCount = Math.max(1, Math.ceil(audit.tests.length / 25));
    auditPageIndex = Math.min(auditPageIndex, pageCount - 1);
    const navigation = el("div", "audit-filters");
    for (const [text, delta] of [
      ["Précédents", -1],
      ["Suivants", 1],
    ]) {
      const button = el("button", "ghost", t(text));
      button.disabled = delta < 0 ? auditPageIndex === 0 : auditPageIndex === pageCount - 1;
      button.addEventListener("click", () => {
        auditPageIndex += delta;
        render(lastView, true);
      });
      navigation.append(button);
    }
    navigation.append(el("span", "studio-help", `${auditPageIndex + 1} / ${pageCount}`));
    navigation.setAttribute("aria-label", t("Pages du registre des contrôles"));
    registry.append(navigation);
    for (const test of [...audit.tests]
      .reverse()
      .slice(auditPageIndex * 25, (auditPageIndex + 1) * 25)) {
      const item = el("details", "audit-test");
      item.id = `audit-test-${test.id}`;
      const summary = el("summary");
      summary.append(
        el("strong", "", test.objective),
        el("span", "audit-badge", t(test.reviewed ? "Revu par l’opérateur" : "À qualifier")),
      );
      item.append(
        summary,
        el("p", "studio-help", `${test.startedAt} → ${test.ts}`),
        el(
          "p",
          "",
          `${test.target} · ${label(test.execution)} · ${label(test.conclusion)} · ${label(test.author)}`,
        ),
        el("pre", "audit-raw", test.observed),
        el("p", "studio-help audit-refs", `ID : ${test.id}\n${test.evidenceIds.join("\n")}`),
      );
      const form = el("form", "audit-review");
      const draftKey = `${project}:${test.id}`;
      const draft = auditDrafts.get(draftKey) ?? {
        objective: test.objective,
        target: test.target,
        testContext: test.testContext,
        method: test.method,
        observed: test.observed,
        conclusion: test.conclusion === "unreviewed" ? "inconclusive" : test.conclusion,
      };
      const labels = {
        objective: "Objectif du contrôle",
        target: "Cible",
        testContext: "Contexte de test / accès",
        method: "Méthode",
        observed: "Observations et limites",
      };
      const limits = {
        objective: 500,
        target: 500,
        testContext: 1000,
        method: 1000,
        observed: 8000,
      };
      for (const key of Object.keys(labels)) {
        const label = el("label", "", t(labels[key]));
        const input = el(key === "observed" ? "textarea" : "input", "studio-project-control");
        input.id = `audit-edit-${test.id}-${key}`;
        input.name = key;
        input.value = draft[key] ?? "";
        input.maxLength = limits[key];
        input.required = ["objective", "method", "observed"].includes(key);
        if (key === "observed") input.rows = 4;
        input.addEventListener("input", () => {
          draft[key] = input.value;
          auditDrafts.set(draftKey, draft);
          if (auditDrafts.size > 1000) auditDrafts.delete(auditDrafts.keys().next().value);
        });
        label.htmlFor = input.id;
        form.append(label, input);
      }
      const outcomeLabel = el("label", "", t("Conclusion du contrôle"));
      const outcome = el("select", "studio-project-control");
      outcome.id = `audit-edit-${test.id}-conclusion`;
      outcomeLabel.htmlFor = outcome.id;
      for (const value of ["finding", "not-observed", "inconclusive"]) {
        const option = el("option", "", label(value));
        option.value = value;
        outcome.append(option);
      }
      outcome.value = draft.conclusion;
      outcome.addEventListener("change", () => {
        draft.conclusion = outcome.value;
        auditDrafts.set(draftKey, draft);
      });
      const save = el("button", "ghost", t("Enregistrer ma qualification"));
      save.type = "submit";
      form.append(outcomeLabel, outcome, save);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        save.disabled = true;
        vscode.postMessage({
          type: "reviewAuditTest",
          projectId: project,
          testId: test.id,
          claim: { ...draft },
        });
      });
      item.append(form);
      registry.append(item);
    }
    sec.append(registry);
    return sec;
  }

  function render(view, force = false) {
    if (main) {
      main.classList.remove("is-loading");
      main.removeAttribute?.("aria-busy");
    }
    if (validPrompt(view.terminalPrompt)) terminalPrompt = view.terminalPrompt;
    lastView = { ...view, summarySaved: undefined, summaryFailed: undefined };
    // Une arrivée de traces ne doit pas interrompre la saisie dans une qualification.
    if (
      !force &&
      view.page === "audit" &&
      lastAuditProject === view.projectId &&
      document.activeElement?.closest?.(".audit-review") &&
      !document.activeElement.disabled
    )
      return;
    if (typeof view.summarySaved === "string") {
      summaryDrafts.delete(view.summarySaved);
      summarySaving.delete(view.summarySaved);
    }
    if (typeof view.summaryFailed === "string") summarySaving.delete(view.summaryFailed);
    if (!main) return;
    const page = killchainOnly ? "killchain" : view.page;
    const project = typeof view.projectId === "string" ? view.projectId : null;
    if (page === "providers") {
      for (const [id, change] of providerChanges) {
        if (!change.pending && (view.capabilities?.providers ?? []).includes(id) === change.enabled)
          providerChanges.delete(id);
      }
    }
    const pageFields = {
      project: [
        "dockerLoading",
        "dockerUnavailable",
        "projectChoices",
        "projectBusy",
        "projectCreated",
        "creationContainers",
        "unassociated",
        "projectError",
        "projectSummary",
        "linkedBanner",
        "summarySaved",
        "summaryFailed",
        "summaryError",
      ],
      accounts: ["testAccounts"],
      system: ["dockerLoading", "dockerUnavailable", "docker", "daemon", "exegol", "limits"],
      containers: [
        "containers",
        "docker",
        "daemon",
        "exegol",
        "dockerLoading",
        "dockerUnavailable",
      ],
      providers: [
        "capabilities",
        "providerAuth",
        "vault",
        "providerAuthFile",
        "providerCatalog",
        "providerCatalogStatus",
        "providerCatalogError",
      ],
      integrations: ["mcpConfigured", "mcpCatalog", "burpEnabled", "burpStatus", "agentProfile"],
      audit: ["audit", "auditError"],
      killchain: ["findings", "evidence"],
      appearance: ["terminalPrompt"],
      atlas: [
        "sources",
        "courseCompleted",
        "courseDocumentsAvailable",
        "courseSources",
        "courseDocuments",
        "courseSource",
        "courseDocument",
        "coursePickedName",
        "courseContent",
        "courseSection",
      ],
    };
    const nextPageFingerprint = JSON.stringify([
      page,
      project,
      globalThis.RedWidowI18n?.getLocale() ?? "fr",
      (pageFields[page] ?? []).map((key) => view[key]),
    ]);
    if (!killchainOnly) paintNav(page, view.findings, view);
    if (page === "killchain") showGraphError("");
    if (!force && pageFingerprint === nextPageFingerprint) return;
    pageFingerprint = nextPageFingerprint;
    if (project !== graphProject) {
      graphProject = project;
      graphPose = null;
      graphFingerprint = null;
      selectedFinding = null;
      selectedEdge = null;
      pendingPathEdge = null;
      legendFilter = { kind: null, state: null };
      pendingFindingDelete = null;
    }
    const findingExists = (id) =>
      Array.isArray(view.findings) && view.findings.some((entry) => entry?.id === id);
    if (selectedFinding !== null && !findingExists(selectedFinding)) selectedFinding = null;
    if (
      selectedEdge &&
      !view.findings?.some(
        (node) => node?.id === selectedEdge.to && node.from?.includes(selectedEdge.from),
      )
    )
      selectedEdge = null;
    if (pendingFindingDelete !== null && !findingExists(pendingFindingDelete.id)) {
      pendingFindingDelete = null;
    }
    const fingerprint =
      page === "killchain"
        ? JSON.stringify([
            view.findings ?? [],
            view.evidence ?? [],
            globalThis.RedWidowI18n?.getLocale() ?? "fr",
          ])
        : null;
    showGraphError("");
    if (!force && fingerprint !== null && fingerprint === graphFingerprint) return;
    graphFingerprint = fingerprint;
    const restoreAudit =
      page === "audit" && lastAuditProject === project ? captureLocaleState() : () => {};
    lastAuditProject = page === "audit" ? project : null;
    graphCleanup();
    graphCleanup = () => {};
    paintFindingSelection = () => {};
    graphStatus = null;
    graphBar = null;
    while (main.firstChild) main.removeChild(main.firstChild);
    if (page === "audit") {
      main.append(auditPage(view, project));
      restoreAudit();
      return;
    }
    if (page === "accounts") {
      const sec = el("section", "studio-card");
      sec.append(el("h2", "", t("Comptes de test")));
      sec.append(
        el(
          "p",
          "studio-help",
          t(
            "Facultatifs : les comptes du projet actif peuvent être utilisés par l’agent. Les valeurs courtes peuvent rester lisibles dans les journaux.",
          ),
        ),
      );
      if (!project) {
        sec.append(el("p", "studio-help", t("Activez un projet pour ajouter un compte.")));
        main.append(sec);
        return;
      }
      const projectName =
        view.projectChoices?.projects?.find((item) => item.id === project)?.name ??
        view.projectSummary?.projectName ??
        project;
      sec.append(el("p", "studio-help", `${t("Projet actif")} : ${projectName}`));
      const draft = accountDrafts.get(project) ?? {
        label: "",
        host: "",
        identifier: "",
        kind: "password",
      };
      accountDrafts.set(project, draft);
      for (const account of view.testAccounts ?? []) {
        const row = el("div", "studio-account-row");
        row.append(el("span", "", `${account.label}${account.host ? ` · ${account.host}` : ""}`));
        const remove = el("button", "ghost", t("Supprimer"));
        remove.type = "button";
        remove.addEventListener("click", () =>
          vscode.postMessage({
            type: "deleteTestAccount",
            projectId: project,
            label: account.label,
          }),
        );
        row.append(remove);
        sec.append(row);
      }
      const form = el("form", "studio-card");
      form.append(el("h3", "", t("Ajouter ou remplacer un compte")));
      const field = (label, type, name, required = false) => {
        const wrapper = el("label", "studio-account-field", t(label));
        const input = el("input", "studio-project-control");
        input.type = type;
        input.name = name;
        input.required = required;
        input.autocomplete = "off";
        if (name !== "secret") {
          input.value = draft[name];
          input.addEventListener("input", () => {
            draft[name] = input.value;
          });
        }
        wrapper.append(input);
        form.append(wrapper);
        return input;
      };
      const label = field("Libellé (A, B…)", "text", "label", true);
      label.maxLength = 16;
      label.pattern = "[A-Z][A-Z0-9_]{0,15}";
      const host = field("Site ou hôte (facultatif)", "text", "host");
      host.addEventListener("input", () => host.setCustomValidity(""));
      const identifier = field("Identifiant", "text", "identifier");
      identifier.maxLength = 512;
      identifier.required = draft.kind === "password";
      const kindLabel = el("label", "studio-account-field", t("Type de secret"));
      const kind = el("select", "studio-project-control");
      for (const [value, text] of [
        ["password", "Mot de passe"],
        ["cookie", "Cookie de session"],
      ]) {
        const option = el("option", "", t(text));
        option.value = value;
        kind.append(option);
      }
      kind.value = draft.kind;
      kind.addEventListener("change", () => {
        draft.kind = kind.value;
        identifier.required = kind.value === "password";
        clearSave();
      });
      kindLabel.append(kind);
      form.append(kindLabel);
      const secret = field("Secret", "password", "secret", true);
      secret.maxLength = 8192;
      const warning = el(
        "p",
        "studio-help",
        t("Valeur trop courte pour être masquée dans les journaux."),
      );
      warning.setAttribute("role", "status");
      const updateWarning = () => {
        warning.hidden = ![identifier.value, secret.value].some(
          (value) => value.length > 0 && value.length < 6,
        );
      };
      identifier.addEventListener("input", updateWarning);
      secret.addEventListener("input", updateWarning);
      updateWarning();
      form.append(warning);
      const save = el("button", "primary", t("Enregistrer"));
      save.type = "submit";
      const status = el("p", "studio-help");
      status.setAttribute("role", "status");
      const paintSave = () => {
        const state = accountSaves.get(project);
        save.disabled = state === "pending";
        status.textContent =
          state === "pending"
            ? t("Enregistrement en cours…")
            : state === "saved"
              ? t("Compte enregistré.")
              : state === "failed"
                ? t("Enregistrement impossible. Ressaisissez le secret et réessayez.")
                : "";
      };
      const clearSave = () => {
        if (accountSaves.get(project) === "pending") accountEditsPending.add(project);
        else {
          accountSaves.delete(project);
          paintSave();
        }
      };
      for (const input of [label, host, identifier, secret])
        input.addEventListener("input", clearSave);
      accountPainters.set(project, paintSave);
      paintSave();
      form.append(save, status);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (accountSaves.get(project) === "pending") return;
        let hostname = host.value.trim().toLowerCase();
        let validHost = true;
        try {
          if (hostname.includes("://")) {
            hostname = new URL(hostname).hostname;
            validHost = hostname.length > 0;
          }
          if (hostname) {
            validHost &&=
              hostname.length <= 253 &&
              !/[\s/@:?#%*\\]/u.test(hostname) &&
              /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(hostname) &&
              !hostname.includes("..") &&
              new URL(`https://${hostname}`).hostname.toLowerCase().replace(/\.$/, "") === hostname;
          }
        } catch {
          validHost = false;
        }
        if (!validHost) {
          host.setCustomValidity(t("Saisissez un hôte valide."));
          host.reportValidity();
          return;
        }
        host.setCustomValidity("");
        accountEditsPending.delete(project);
        accountSaves.set(project, "pending");
        paintSave();
        vscode.postMessage({
          type: "saveTestAccount",
          projectId: project,
          account: {
            label: label.value.trim().toUpperCase(),
            host: hostname,
            identifier: identifier.value,
            secret: secret.value,
            kind: kind.value,
          },
        });
        secret.value = "";
        updateWarning();
      });
      sec.append(form);
      main.append(sec);
      return;
    }
    if (page === "project") {
      const sec = el("section", "studio-card");
      sec.append(el("h2", "", t("Projet")));
      for (const [label, type] of [
        [t("Ouvrir le dossier du projet"), "openWorkspace"],
        [t("Disposer les panneaux"), "arrangePanels"],
        [t("Préparer et vérifier les fichiers de mission"), "prepareMission"],
      ]) {
        const button = el("button", "ghost", label);
        button.type = "button";
        button.addEventListener("click", () => vscode.postMessage({ type }));
        sec.append(button);
      }
      const repoPolicy = view.repoPolicy;
      if (repoPolicy && typeof repoPolicy.state === "string") {
        const policySec = el("div", "studio-project-active");
        policySec.append(el("p", "studio-kicker", t("Politique du dépôt")));
        const digest = typeof repoPolicy.digest === "string" ? repoPolicy.digest : "";
        const labels = {
          absent: t("Aucune politique du dépôt."),
          invalid: t("Politique du dépôt illisible ou invalide."),
          untrusted: t("Non approuvée : ignorée tant que tu ne l’as pas relue."),
          trusted: t("Approuvée : appliquée aux prochains runs."),
          modified: t(
            "Modifiée depuis l’approbation : ignorée tant qu’elle n’est pas réapprouvée.",
          ),
        };
        policySec.append(el("p", "studio-help", labels[repoPolicy.state] ?? labels.invalid));
        if (digest) policySec.append(el("p", "studio-project-path", `sha256 ${digest}`));
        if (repoPolicy.state === "untrusted" || repoPolicy.state === "modified") {
          // Aucun paramètre : l'hôte déduit le chemin et demande une confirmation humaine.
          const approve = el("button", "ghost", t("Relire et approuver…"));
          approve.type = "button";
          approve.addEventListener("click", () => vscode.postMessage({ type: "trustRepoPolicy" }));
          policySec.append(approve);
        }
        sec.append(policySec);
      }
      const choices = view.projectChoices;
      if (choices && Array.isArray(choices.projects)) {
        const projectBusy = view.projectBusy === true;
        if (projectBusy)
          sec.append(
            el(
              "p",
              "studio-help",
              t("Attendez la fin du travail en cours pour changer de projet."),
            ),
          );
        if (typeof view.projectCreated === "string") {
          projectNameDraft = "";
          projectContainerDraft = "";
          projectPanel = "choose";
        }
        // Tous les conteneurs à dossier partagé, démarrés ou éteints (ADR 0053).
        const containers = Array.isArray(view.creationContainers) ? view.creationContainers : [];
        if (!containers.some((row) => row.name === projectContainerDraft))
          projectContainerDraft = containers[0]?.name ?? "";
        const noContainerText = t("Créez d'abord un conteneur.");
        const unassociated = new Set(Array.isArray(view.unassociated) ? view.unassociated : []);
        // Les sélecteurs de conteneur (création, déplacement) restent alignés sur le même brouillon.
        const pickers = [];
        const containerPicker = (id) => {
          const pick = el("select", "studio-project-control");
          pick.id = id;
          pick.setAttribute("aria-label", t("Conteneur du projet"));
          for (const row of containers) {
            const option = el("option", "", row.short);
            option.value = row.name;
            pick.append(option);
          }
          pick.value = projectContainerDraft;
          pick.disabled = projectBusy || containers.length === 0;
          pick.addEventListener("change", () => {
            projectContainerDraft = pick.value;
            for (const other of pickers) other.value = pick.value;
          });
          pickers.push(pick);
          return pick;
        };
        const current = choices.projects.find((p) => p.id === choices.activeId);
        const active = el("div", "studio-project-active");
        active.append(el("p", "studio-kicker", t("Projet actif")));
        active.append(
          el("p", "studio-project-active-name", current?.name ?? t("Aucun projet actif")),
        );
        if (current) active.append(el("p", "studio-project-path", current.workspace));
        sec.append(active);
        if (choices.projects.length === 0) projectPanel = "create";
        else if (projectPanel === null) projectPanel = "choose";
        const tabs = el("div", "studio-project-tabs");
        tabs.setAttribute("role", "group");
        tabs.setAttribute("aria-label", t("Gestion des projets"));
        const chooseTab = el("button", "", t("Projets"));
        chooseTab.type = "button";
        chooseTab.id = "project-choose-tab";
        chooseTab.disabled = choices.projects.length === 0;
        const createTab = el("button", "", t("Nouveau projet"));
        createTab.type = "button";
        createTab.id = "project-create-tab";
        const choosePanel = el("div", "studio-project-panel");
        choosePanel.id = "project-choose-panel";
        choosePanel.setAttribute("role", "region");
        choosePanel.setAttribute("aria-labelledby", chooseTab.id);
        const createPanel = el("div", "studio-project-panel");
        createPanel.id = "project-create-panel";
        createPanel.setAttribute("role", "region");
        createPanel.setAttribute("aria-labelledby", createTab.id);
        chooseTab.setAttribute("aria-controls", choosePanel.id);
        createTab.setAttribute("aria-controls", createPanel.id);
        const showPanel = (next) => {
          projectPanel = next;
          choosePanel.hidden = next !== "choose";
          createPanel.hidden = next !== "create";
          for (const [button, id] of [
            [chooseTab, "choose"],
            [createTab, "create"],
          ]) {
            button.className = `ghost studio-project-tab${next === id ? " is-current" : ""}`;
            button.setAttribute("aria-pressed", String(next === id));
          }
        };
        chooseTab.addEventListener("click", () => {
          if (!chooseTab.disabled) showPanel("choose");
        });
        createTab.addEventListener("click", () => showPanel("create"));
        showPanel(projectPanel);
        tabs.append(chooseTab, createTab);
        sec.append(tabs, choosePanel, createPanel);
        if (choices.projects.length > 0) {
          const label2 = el("label", "studio-help", t("Projet sélectionné"));
          label2.htmlFor = "project-choice";
          const select = el("select", "studio-project-control");
          select.id = "project-choice";
          select.disabled = projectBusy;
          const placeholder = el("option", "", t("Choisir un projet…"));
          placeholder.value = "";
          placeholder.disabled = true;
          select.append(placeholder);
          for (const project2 of choices.projects) {
            const option = el(
              "option",
              "",
              unassociated.has(project2.id)
                ? `${project2.name} · ${t("Non associé")}`
                : project2.name,
            );
            option.value = project2.id;
            select.append(option);
          }
          select.value = choices.activeId ?? "";
          const activate = el("button", "primary", t("Activer le projet"));
          activate.type = "button";
          const selectionStatus = el("span", "studio-help");
          selectionStatus.setAttribute("role", "status");
          const update2 = () => {
            const isActive = !!select.value && select.value === choices.activeId;
            activate.disabled = projectBusy || !select.value || isActive;
            activate.hidden = isActive;
            selectionStatus.textContent = isActive ? t("Actif") : "";
          };
          select.addEventListener("change", update2);
          activate.addEventListener("click", () => {
            if (activate.disabled) return;
            activate.disabled = true;
            vscode.postMessage({ type: "activateProject", projectId: select.value });
          });
          update2();
          const rename = el("button", "ghost", t("Renommer le projet sélectionné…"));
          const remove = el("button", "ghost", t("Supprimer le projet sélectionné…"));
          const program = el("button", "ghost", t("Périmètre et règles du projet actif…"));
          program.type = "button";
          program.id = "project-program";
          program.addEventListener("click", () => vscode.postMessage({ type: "openProgram" }));
          const engagement = el("button", "ghost", t("Autorisation du projet actif…"));
          engagement.type = "button";
          engagement.id = "project-engagement";
          engagement.addEventListener("click", () =>
            vscode.postMessage({ type: "openEngagement" }),
          );
          const exportButton = el("button", "ghost", t("Exporter le projet sélectionné…"));
          exportButton.type = "button";
          exportButton.id = "project-export";
          exportButton.addEventListener("click", () => {
            if (exportButton.disabled) return;
            exportButton.disabled = true;
            vscode.postMessage({ type: "exportProject", projectId: select.value });
          });
          rename.type = remove.type = "button";
          rename.id = "project-rename";
          remove.id = "project-delete";
          const managementState = () => {
            rename.disabled =
              remove.disabled =
              exportButton.disabled =
                projectBusy || !select.value;
          };
          select.addEventListener("change", managementState);
          for (const [button, type] of [
            [rename, "renameProject"],
            [remove, "deleteProject"],
          ]) {
            button.addEventListener("click", () => {
              if (button.disabled) return;
              rename.disabled = remove.disabled = true;
              vscode.postMessage({ type, projectId: select.value });
            });
          }
          managementState();
          // Projet « non associé » (ADR 0053) : badge et déplacement confirmé par l'hôte, sans chemin.
          const relocateRow = el("div", "studio-project-relocate");
          relocateRow.id = "project-relocate";
          const badge = el("span", "studio-badge", t("Non associé"));
          badge.id = "project-unassociated";
          const relocatePick = containerPicker("project-relocate-container");
          const relocate = el("button", "ghost", t("Déplacer dans un conteneur…"));
          relocate.type = "button";
          relocate.id = "project-relocate-button";
          const relocateState = () => {
            const flagged = unassociated.has(select.value);
            relocateRow.hidden = !flagged;
            relocate.disabled = projectBusy || !flagged || !relocatePick.value;
          };
          select.addEventListener("change", relocateState);
          relocate.addEventListener("click", () => {
            if (relocate.disabled) return;
            relocate.disabled = true;
            vscode.postMessage({
              type: "relocateProject",
              projectId: select.value,
              container: relocatePick.value,
            });
          });
          relocateRow.append(
            badge,
            relocatePick,
            relocate,
            ...(containers.length === 0 ? [el("p", "studio-help", noContainerText)] : []),
          );
          relocateState();
          const management = el("details", "studio-project-management");
          management.append(
            el("summary", "", t("Gérer le projet sélectionné")),
            exportButton,
            rename,
            remove,
            program,
            engagement,
          );
          choosePanel.append(label2, select, selectionStatus, relocateRow, activate, management);
        }
        // ADR 0053 : un seul parcours. Le conteneur est obligatoire ; l'hôte relit son dossier partagé.
        const label = el("label", "studio-help", t("Nom du nouveau projet"));
        label.htmlFor = "project-name";
        const name = el("input", "studio-project-control");
        name.id = "project-name";
        name.type = "text";
        name.maxLength = 80;
        name.value = projectNameDraft;
        name.disabled = projectBusy;
        const containerLabel = el("label", "studio-help", t("Conteneur du projet"));
        containerLabel.htmlFor = "project-container";
        const containerSelect = containerPicker("project-container");
        const create = el("button", "primary", t("Créer le projet"));
        create.type = "button";
        const adopt = el("button", "ghost", t("Dossier existant dans ce conteneur…"));
        adopt.type = "button";
        adopt.id = "project-adopt";
        const importButton = el("button", "ghost", t("Importer un projet…"));
        importButton.type = "button";
        importButton.id = "project-import";
        const update = () => {
          const ready = !projectBusy && containers.length > 0 && !!containerSelect.value;
          create.disabled = !ready || !name.value.trim();
          adopt.disabled = !ready;
          importButton.disabled = !ready;
        };
        containerSelect.addEventListener("change", update);
        name.addEventListener("input", () => {
          projectNameDraft = name.value;
          update();
        });
        create.addEventListener("click", () => {
          if (create.disabled) return;
          create.disabled = true;
          vscode.postMessage({
            type: "createProject",
            name: name.value.trim(),
            container: containerSelect.value,
          });
        });
        // Le dossier est choisi par l'hôte, ouvert sur le partage du conteneur ; aucun chemin n'est envoyé.
        adopt.addEventListener("click", () => {
          if (adopt.disabled) return;
          adopt.disabled = true;
          vscode.postMessage({
            type: "adoptProject",
            container: containerSelect.value,
            name: name.value.trim(),
          });
        });
        importButton.addEventListener("click", () => {
          if (importButton.disabled) return;
          importButton.disabled = true;
          vscode.postMessage({ type: "importProject", container: containerSelect.value });
        });
        update();
        createPanel.append(
          el("p", "studio-help", t("Choisissez le conteneur du projet, puis donnez-lui un nom.")),
          containerLabel,
          containerSelect,
          ...(containers.length === 0 ? [el("p", "studio-help", noContainerText)] : []),
          label,
          name,
          el(
            "p",
            "studio-help",
            t(
              "Le projet est créé sous le dossier partagé du conteneur, démarré ou éteint. Pour un dossier existant, le nom est proposé d'après le dossier choisi.",
            ),
          ),
          create,
          adopt,
          importButton,
        );
      }
      if (typeof view.projectError === "string") {
        const error = el("p", "studio-help", t(view.projectError));
        error.setAttribute("role", "status");
        sec.append(error);
      }
      if (!choices && typeof view.projectSummary?.projectName === "string") {
        sec.append(el("p", "studio-name", view.projectSummary.projectName));
      }
      if (view.dockerLoading || view.dockerUnavailable) {
        sec.append(
          el(
            "p",
            "studio-help",
            view.dockerUnavailable
              ? t("État des conteneurs indisponible.")
              : t("Mise à jour des conteneurs…"),
          ),
        );
      }
      if (!view.linkedBanner && !view.dockerLoading && !view.dockerUnavailable) {
        sec.append(
          el(
            "p",
            "studio-help",
            t("Aucun conteneur affiché. Gérez les associations dans le cockpit."),
          ),
        );
      } else if (view.linkedBanner) {
        const b = view.linkedBanner;
        sec.append(el("p", "studio-kicker", t("Espace affiché")));
        sec.append(el("p", "studio-name", b.name));
        sec.append(el("p", "studio-help", b.workspace));
      }
      const summary = view.projectSummary;
      if (summary && typeof summary.projectId === "string" && typeof summary.text === "string") {
        const id = summary.projectId;
        sec.append(el("h2", "", t("Mémoire du projet")));
        sec.append(
          el(
            "p",
            "studio-help",
            t("Notes privées du projet. Non transmises automatiquement aux conversations."),
          ),
        );
        const label = el("label", "studio-help", t("Résumé de session"));
        label.htmlFor = "project-summary";
        const input = el("textarea", "studio-summary");
        input.id = "project-summary";
        input.rows = 10;
        input.maxLength = 8192;
        input.value = summaryDrafts.get(id) ?? summary.text;
        input.disabled = summarySaving.has(id);
        input.setAttribute("aria-describedby", "summary-status");
        const status = el("p", "studio-help");
        status.id = "summary-status";
        status.setAttribute("role", "status");
        const save = el("button", "primary", t("Enregistrer le résumé"));
        save.type = "button";
        const update = () => {
          const bytes = new TextEncoder().encode(input.value).length;
          save.disabled = bytes > 8192 || summarySaving.has(id);
          status.textContent =
            bytes > 8192
              ? t("Résumé trop long : 8 Kio maximum.")
              : t`${bytes} / 8192 octets · Les secrets reconnus sont masqués à l’enregistrement.`;
        };
        input.addEventListener("input", () => {
          summaryDrafts.set(id, input.value);
          update();
        });
        save.addEventListener("click", () => {
          if (save.disabled) return;
          summaryDrafts.set(id, input.value);
          summarySaving.add(id);
          input.disabled = true;
          save.disabled = true;
          status.textContent = t("Enregistrement…");
          vscode.postMessage({ type: "saveSummary", projectId: id, text: input.value });
        });
        update();
        if (view.summarySaved === id) status.textContent = t("Résumé enregistré.");
        if (typeof view.summaryError === "string") status.textContent = t(view.summaryError);
        sec.append(label, input, status, save);
      } else if (typeof view.summaryError === "string") {
        const error = el("p", "studio-help", t(view.summaryError));
        error.setAttribute("role", "status");
        sec.append(error);
      }
      main.append(sec);
      return;
    }
    if (page === "containers" || page === "system") {
      const sec = el("section", "studio-card");
      const header = el("div", "studio-section-head");
      header.append(el("h2", "", page === "system" ? t("Système") : t("Conteneurs")));
      if (page === "containers") {
        const manage = el("button", "secondary");
        manage.type = "button";
        manage.append(
          window.RedWidowIcons.create("sliders"),
          el("span", "btn-text", t("Gérer les econtainers")),
        );
        manage.addEventListener("click", () => vscode.postMessage({ type: "openCockpit" }));
        header.append(manage);
      }
      sec.append(header);
      if (view.dockerLoading || view.dockerUnavailable) {
        sec.append(
          el(
            "p",
            "studio-help",
            view.dockerUnavailable
              ? t("État des conteneurs indisponible.")
              : t("Mise à jour des conteneurs…"),
          ),
        );
      }
      // Tuiles d'état : pictogramme, libellé, valeur et pastille de ton.
      const dl = el("dl", "studio-dl studio-tiles");
      const row = (k, v, tone, icon) => {
        const tile = el("div", `studio-tile tone-${tone}`);
        const head = el("dt", "studio-tile-label");
        head.append(window.RedWidowIcons.create(icon, "ico studio-tile-ico"), el("span", "", k));
        const value = el("dd", "studio-tile-value");
        value.append(decorative(el("span", "dot")), el("span", "", v));
        tile.append(head, value);
        dl.append(tile);
      };
      row(
        "Docker",
        view.docker === "present" ? t("présent") : view.docker === "absent" ? t("absent") : "—",
        view.docker === "present" ? "ok" : view.docker === "absent" ? "warn" : "idle",
        "image",
      );
      row(
        t("Démon"),
        view.daemon === "reachable"
          ? t("joignable")
          : view.daemon === "unreachable"
            ? t("injoignable")
            : "—",
        view.daemon === "reachable" ? "ok" : view.daemon === "unreachable" ? "err" : "idle",
        "pulse",
      );
      row(
        "Exegol",
        view.exegol === "present" ? t("présent") : view.exegol === "absent" ? t("absent") : "—",
        view.exegol === "present" ? "ok" : view.exegol === "absent" ? "warn" : "idle",
        "server",
      );
      sec.append(dl);
      if (page === "system") {
        const limits = view.limits ?? {};
        sec.append(
          el("h2", "", t("Limites par défaut")),
          el(
            "p",
            "studio-help",
            t(
              "Valeurs globales pour tous les projets, lues depuis les paramètres VS Code (redwidow.maxTurns, redwidow.ultracode.*). Le niveau d’effort se choisit dans le chat.",
            ),
          ),
        );
        const limitList = el("dl", "studio-dl studio-tiles");
        for (const [k, v, unit] of [
          [t("Tours maximum"), limits.maxTurns, ""],
          [t("Ultracode : tours maximum"), limits.ultracodeMaxTurns, ""],
          [t("Ultracode : budget maximum"), limits.ultracodeMaxBudgetUsd, " USD"],
        ]) {
          const tile = el("div", `studio-tile tone-${typeof v === "number" ? "ok" : "idle"}`);
          const head = el("dt", "studio-tile-label");
          head.append(
            window.RedWidowIcons.create("settings", "ico studio-tile-ico"),
            el("span", "", k),
          );
          const value = el("dd", "studio-tile-value");
          value.append(
            decorative(el("span", "dot")),
            el("span", "", typeof v === "number" ? `${v}${unit}` : t("sans plafond")),
          );
          tile.append(head, value);
          limitList.append(tile);
        }
        sec.append(limitList);
      }
      if (page === "containers") {
        const running = (view.containers ?? []).filter((c) => c.state === "running").length;
        const listHead = el("div", "studio-list-head");
        listHead.append(
          el("p", "studio-kicker", t("Conteneurs")),
          el("span", "studio-count", t`${running}/${(view.containers ?? []).length} actifs`),
        );
        if ((view.containers ?? []).length > 0) sec.append(listHead);
        const ul = el("ul", "studio-rows");
        for (const c of view.containers ?? []) {
          const li = el(
            "li",
            `studio-row studio-space ${c.state === "running" ? "is-running" : "is-stopped"}`,
          );
          li.append(
            window.RedWidowIcons.create("container", "ico studio-space-ico"),
            el("span", "studio-ellipsis", c.name),
            el("span", "studio-state", c.state === "running" ? t("en cours") : t("arrêté")),
          );
          li.querySelector(".studio-state").prepend(
            decorative(el("span", `dot ${c.state === "running" ? "is-running" : "is-stopped"}`)),
          );
          ul.append(li);
        }
        if ((view.containers ?? []).length > 0) sec.append(ul);
        if (
          (view.containers ?? []).length === 0 &&
          !view.dockerLoading &&
          !view.dockerUnavailable
        ) {
          sec.append(
            el(
              "p",
              "studio-help",
              t("Aucun conteneur pour l’instant. Créez-en un depuis « Gérer les econtainers »."),
            ),
          );
        }
      }
      main.append(sec);
      return;
    }
    if (page === "providers") {
      main.append(providersPage(view));
      return;
    }
    if (page === "integrations") {
      main.append(integrationsPage(view));
      return;
    }
    if (page === "killchain") {
      if (killchainOnly) {
        const sec2 = el("section", "studio-kc-page");
        const graph = killchainGraph(view.findings);
        if (graph.nodes.length > 0) {
          sec2.append(killchainGraphView(graph, view.findings, project, view.evidence));
        } else {
          const wrap = el("div", "studio-kc");
          const viewport = el("div", "kc-viewport kc-empty");
          viewport.append(
            el(
              "p",
              "studio-help",
              t("Le graphe est vide : les éléments notés par l’agent apparaîtront ici."),
            ),
          );
          wrap.append(viewport);
          sec2.append(wrap);
        }
        main.append(sec2);
      }
      return;
    }
    if (page === "appearance") {
      main.append(appearancePage());
      return;
    }
    if (page === "atlas") {
      const english = globalThis.RedWidowI18n?.getLocale() === "en";
      const text = (fr, en) => (english ? en : fr);
      const sec = empty("Atlas", text("Bibliothèque locale de cours.", "Local course library."));
      const pickDocument = () => {
        const pick = el("button", "", text("Choisir un document", "Choose a document"));
        pick.type = "button";
        pick.addEventListener("click", () => vscode.postMessage({ type: "coursePickDocument" }));
        sec.append(pick);
      };
      if (view.courseSource) {
        const back = el("button", "", text("Retour", "Back"));
        back.type = "button";
        back.addEventListener("click", () => vscode.postMessage({ type: "courseBack" }));
        sec.append(back);
        const source = (view.courseSources || []).find((entry) => entry.id === view.courseSource);
        sec.append(
          el(
            "h2",
            "",
            view.coursePickedName
              ? text("Document choisi", "Selected document")
              : source?.name || text("Source indisponible", "Source unavailable"),
          ),
        );
        if (view.courseDocument) {
          const document = (view.courseDocuments || []).find(
            (entry) => entry.id === view.courseDocument,
          );
          sec.append(
            el(
              "h3",
              "",
              view.coursePickedName ||
                document?.name ||
                text("Document indisponible", "Document unavailable"),
            ),
          );
          const sections = view.courseContent?.sections;
          if (Array.isArray(sections) && sections.length) {
            const index = Math.max(0, Math.min(view.courseSection || 0, sections.length - 1));
            sec.append(el("p", "studio-help", `${index + 1} / ${sections.length}`));
            sec.append(el("pre", "", sections[index]));
            for (const [label, next] of [
              [text("Précédent", "Previous"), index - 1],
              [text("Suivant", "Next"), index + 1],
            ]) {
              const button = el("button", "", label);
              button.type = "button";
              button.disabled = next < 0 || next >= sections.length;
              button.addEventListener("click", () =>
                vscode.postMessage({ type: "courseSection", section: next }),
              );
              sec.append(button);
            }
          } else
            sec.append(
              el(
                "p",
                "studio-help",
                text(
                  "Document indisponible ou trop volumineux.",
                  "Document unavailable or too large.",
                ),
              ),
            );
        } else {
          pickDocument();
          const docs = Array.isArray(view.courseDocuments) ? view.courseDocuments : [];
          if (!docs.length)
            sec.append(
              el(
                "p",
                "studio-help",
                text(
                  "Aucun document Markdown ou texte disponible.",
                  "No Markdown or text documents available.",
                ),
              ),
            );
          for (const doc of docs) {
            const button = el("button", "", doc.name);
            button.type = "button";
            button.addEventListener("click", () =>
              vscode.postMessage({ type: "courseDocument", id: doc.id }),
            );
            sec.append(button);
          }
        }
        main.append(sec);
        return;
      }
      const course = el("section", "studio-section");
      course.append(
        el("h2", "", text("Masquer les secrets dans les journaux", "Redacting secrets in logs")),
      );
      course.append(
        el(
          "p",
          "studio-help",
          text(
            "Objectif : repérer et masquer les secrets avant leur écriture dans un journal. Les exemples ci-dessous sont entièrement factices.",
            "Goal: identify and redact secrets before writing a log. The examples below are entirely fictional.",
          ),
        ),
      );
      course.append(
        el(
          "p",
          "",
          text(
            "Un journal peut contenir des jetons, mots de passe ou clés dans des champs structurés, des URL et des messages d’erreur. Évitez de les collecter ; sinon, masquez-les avant tout stockage ou envoi.",
            "Logs can contain tokens, passwords or keys in structured fields, URLs and error messages. Avoid collecting them; otherwise, redact them before storage or transmission.",
          ),
        ),
      );
      course.append(
        el(
          "pre",
          "",
          'Avant / Before: {"user":"demo","token":"FAKE_TOKEN_123"}\nAprès / After:  {"user":"demo","token":"[REDACTED]"}',
        ),
      );
      course.append(
        el(
          "p",
          "",
          text(
            "Exercice : dans l’URL factice /api?token=FAKE_TOKEN_123, remplacez la valeur du jeton par [REDACTED]. Vérifiez aussi les champs imbriqués, les variantes de casse et les erreurs. Un filtre par nom seul ne repère pas tous les secrets.",
            "Exercise: in the fictional URL /api?token=FAKE_TOKEN_123, replace the token value with [REDACTED]. Also check nested fields, case variations and errors. A name-based filter alone cannot detect every secret.",
          ),
        ),
      );
      course.append(
        el(
          "p",
          "studio-help",
          text(
            "Solution : /api?token=[REDACTED]. Testez avec des données factices et contrôlez chaque destination du journal. Si un vrai secret a été exposé, révoquez-le et remplacez-le.",
            "Solution: /api?token=[REDACTED]. Test with fictional data and check every log destination. If a real secret was exposed, revoke and replace it.",
          ),
        ),
      );
      const progress = el(
        "button",
        "primary",
        view.courseCompleted === true
          ? text("Marquer comme non terminé", "Mark as incomplete")
          : text("Marquer comme terminé", "Mark as complete"),
      );
      progress.type = "button";
      progress.addEventListener("click", () =>
        vscode.postMessage({ type: "setCourseProgress", completed: view.courseCompleted !== true }),
      );
      course.append(
        el(
          "p",
          "studio-help",
          view.courseCompleted === true
            ? text("Terminé", "Completed")
            : text("À faire", "Not completed"),
        ),
        progress,
      );
      sec.append(course);
      sec.append(el("h2", "", text("Vos sources de cours", "Your course sources")));
      const open = el("button", "primary", t("Ouvrir le dossier de cours"));
      open.type = "button";
      open.addEventListener("click", () => vscode.postMessage({ type: "openCours" }));
      sec.append(open);
      pickDocument();
      if (view.courseDocumentsAvailable === false) {
        sec.append(
          el(
            "p",
            "studio-help",
            text(
              "Sur cette plateforme, choisissez chaque document avec le sélecteur de fichiers.",
              "On this platform, choose each document with the file picker.",
            ),
          ),
        );
        main.append(sec);
        return;
      }
      const sources = Array.isArray(view.courseSources) ? view.courseSources : [];
      if (sources.length === 0) {
        sec.append(
          el("p", "studio-help", text("Aucune source disponible.", "No sources available.")),
        );
      } else {
        for (const src of sources) {
          const button = el("button", "", src.name);
          button.type = "button";
          button.addEventListener("click", () =>
            vscode.postMessage({ type: "courseSource", id: src.id }),
          );
          sec.append(button);
        }
      }
      main.append(sec);
      return;
    }
    main.append(empty(t("Réglages"), t("Choisissez une rubrique dans la navigation.")));
  }
  window.addEventListener("pagehide", () => graphCleanup());
  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (msg?.type === "locale" && (msg.locale === "fr" || msg.locale === "en")) {
      const restore = captureLocaleState();
      globalThis.RedWidowI18n?.setLocale(msg.locale);
      if (lastView) render(lastView, true);
      globalThis.RedWidowI18n?.applyStatic(document);
      restore();
      return;
    }
    if (
      msg?.type === "testAccountSaveResult" &&
      typeof msg.projectId === "string" &&
      typeof msg.success === "boolean" &&
      accountSaves.get(msg.projectId) === "pending"
    ) {
      const edited = accountEditsPending.delete(msg.projectId);
      accountSaves.set(msg.projectId, msg.success ? (edited ? "" : "saved") : "failed");
      accountPainters.get(msg.projectId)?.();
      return;
    }
    if (msg?.type === "pathEdgeState") {
      if (
        !pendingPathEdge ||
        msg.projectId !== pendingPathEdge.projectId ||
        msg.from !== pendingPathEdge.from ||
        msg.to !== pendingPathEdge.to
      )
        return;
      pendingPathEdge = null;
      paintFindingSelection();
      if (typeof msg.error === "string") showGraphError(t(msg.error));
      return;
    }
    if (msg?.type === "findingDeleteState") {
      if (
        pendingFindingDelete === null ||
        msg.projectId !== pendingFindingDelete.projectId ||
        msg.id !== pendingFindingDelete.id ||
        typeof msg.busy !== "boolean"
      ) {
        return;
      }
      if (!msg.busy) pendingFindingDelete = null;
      paintFindingSelection();
      if (typeof msg.error === "string") showGraphError(t(msg.error));
      return;
    }
    if (msg?.type === "findingsError") {
      if (msg.projectId !== void 0 && msg.projectId !== graphProject) return;
      showGraphError(
        typeof msg.message === "string" ? msg.message : t("Actualisation du graphe indisponible."),
      );
      return;
    }
    if (msg?.type === "palette" && PALETTES.some(([id]) => id === msg.value)) {
      applyPalette(msg.value);
      repaintPalette();
      return;
    }
    if (msg?.type === "paletteError") {
      repaintPalette(t("Impossible d’enregistrer le jeu de couleurs. Réessayez."));
      return;
    }
    if (msg?.type === "terminalPrompt" && validPrompt(msg.value)) {
      terminalPrompt = msg.value;
      if (lastView) lastView.terminalPrompt = msg.value;
      repaintPrompt(
        msg.error
          ? t("Impossible d’enregistrer le prompt. Réessayez.")
          : t("Enregistré. Ouvrez un nouveau terminal pour appliquer ce choix."),
      );
      return;
    }
    if (
      msg?.type === "providerConnectionResult" &&
      typeof msg.id === "string" &&
      typeof msg.pending === "boolean" &&
      providerChecks.has(msg.id)
    ) {
      providerChecks.set(msg.id, {
        pending: msg.pending,
        text: typeof msg.text === "string" ? msg.text.slice(0, 8000) : "",
        error: msg.error === true,
      });
      providerCheckPainters.get(msg.id)?.();
      return;
    }
    if (msg?.type === "capabilityState" && typeof msg.id === "string") {
      const change = providerChanges.get(msg.id);
      if (!change?.pending || msg.enabled !== change.enabled || typeof msg.error !== "boolean")
        return;
      change.pending = false;
      if (msg.error) change.enabled = change.previous;
      providerPainters.get(msg.id)?.(msg.error);
      return;
    }
    if (msg?.type !== "view") return;
    render(msg);
    if (!firstRendered) {
      firstRendered = true;
      vscode.postMessage({ type: "rendered" });
    }
  });
  vscode.postMessage({ type: "ready" });
}
