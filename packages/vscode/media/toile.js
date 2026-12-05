// Page « Toile » : activité du moteur en direct. Toute la donnée arrive de l'hôte déjà masquée, calculée
// et bornée (`src/logic/toile.ts`) ; cette page ne fait qu'afficher. Aucun message vers l'hôte ne décide de
// quoi que ce soit (`ready`, `rendered`, `refresh`). Tout le texte est inséré en `textContent` ; positions et
// classes passent par des attributs SVG, jamais par une chaîne `style=` (CSP sans `unsafe-inline`).
(() => {
  const vscode = acquireVsCodeApi();
  const fallbackText = (key, ...values) =>
    typeof key === "string"
      ? key
      : key.reduce((out, part, i) => out + part + (values[i] ?? ""), "");
  const t = (...args) => globalThis.RedWidowI18n?.t(...args) ?? fallbackText(...args);
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";

  /** Même ordre et mêmes secteurs que `TOILE_KINDS` côté hôte. */
  const KINDS = ["file", "command", "host", "query", "tool", "agent"];
  const KIND_ICON = {
    file: "file",
    command: "terminal",
    host: "globe",
    query: "search",
    tool: "tool",
    agent: "brain",
  };
  const KIND_LABEL = {
    file: "Fichiers",
    command: "Commandes",
    host: "Hôtes",
    query: "Recherches",
    tool: "Outils",
    agent: "Agents",
  };
  const STATUS_LABEL = {
    pending: "Toile : cible en cours",
    ok: "Toile : cible réussie",
    error: "Toile : cible en erreur",
    denied: "Toile : cible refusée",
  };
  const STATUSES = ["pending", "ok", "error", "denied"];
  const RING_RADIUS = { 1: 230, 2: 420 };
  const BADGE_RADIUS = 325;
  const WEB_EDGE = 480;
  const AGENT_RADIUS = 120;
  const HALF = 520;
  const AGENT_ANGLES = [45, 135, 225, 315];
  const WEB_RINGS = [75, 150, 325, 480];
  const NODE_RADIUS = 30;
  const LABEL_CHARS = { 1: 11, 2: 18 };

  // Mouvement : les animations CSS sont réservées à `body:not(.reduce-motion, …)` (toile.css) ; celles pilotées
  // d'ici (course de l'araignée) passent par `motionOn()`. Mouvement réduit ou contraste élevé : tout est statique.
  const reduceQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const syncReduce = () => {
    if (reduceQuery?.matches) document.body.classList.add("reduce-motion");
  };
  syncReduce();
  reduceQuery?.addEventListener?.("change", () => {
    syncReduce();
    runHub(null);
  });
  const motionOn = () =>
    !reduceQuery?.matches &&
    !document.body.classList.contains("reduce-motion") &&
    !document.body.classList.contains("vscode-high-contrast") &&
    !document.body.classList.contains("vscode-high-contrast-light");

  const svg = $("toile-svg");
  const emptyEl = $("toile-empty");
  const countsEl = $("toile-counts");
  const legendEl = $("toile-legend");
  const statusEl = $("toile-status");
  const contextEl = $("toile-context");

  const el = (tag, attrs, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs ?? {})) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const html = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const num = (value) => (Number.isFinite(value) ? value : 0);
  const round = (value) => Math.round(value * 10) / 10;
  /** Étirement horizontal : la toile épouse la largeur réelle de la zone (recalculé au redimensionnement). */
  let sx = 1;
  /** Angle en degrés depuis le haut, sens horaire → point du plan (x étiré par `sx`). */
  const polar = (angle, radius) => {
    const rad = (num(angle) * Math.PI) / 180;
    return { x: round(radius * sx * Math.sin(rad)), y: round(-radius * Math.cos(rad)) };
  };
  const icon = (name, size) => {
    const node = globalThis.RedWidowIcons?.create(name, "tl-icon");
    node?.setAttribute("width", String(size));
    node?.setAttribute("height", String(size));
    node?.setAttribute("x", String(-size / 2));
    node?.setAttribute("y", String(-size / 2));
    return node;
  };
  const clip = (text, max) => {
    const chars = Array.from(String(text));
    return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
  };
  /** Fichier : nom seul (le chemin complet reste dans le `<title>`) ; sinon la valeur telle quelle. */
  const shortValue = (node) => {
    if (node.kind !== "file") return node.value;
    const base = String(node.value).split(/[\\/]/).filter(Boolean).pop();
    return base ?? node.value;
  };

  // ───────────────────────────── Fond fixe : secteurs, anneaux, araignée ─────────────────────────────
  const layers = {
    grid: el("g", { class: "tl-grid" }),
    threads: el("g", { class: "tl-threads" }),
    nodes: el("g", { class: "tl-nodes" }),
    badges: el("g", { class: "tl-badges" }),
    agents: el("g", { class: "tl-agents" }),
    hub: el("g", { class: "tl-hub" }),
  };
  /** Filigrane, anneaux d'emplacements et secteurs : recalculés quand l'étirement `sx` change. */
  const buildGrid = () => {
    const parts = [];
    for (const r of WEB_RINGS)
      parts.push(el("ellipse", { class: "tl-web", cx: 0, cy: 0, rx: round(r * sx), ry: r }));
    for (let i = 0; i < 12; i++) {
      const end = polar(i * 30 + 15, WEB_EDGE);
      parts.push(el("line", { class: "tl-web", x1: 0, y1: 0, x2: end.x, y2: end.y }));
    }
    for (const r of [RING_RADIUS[1], RING_RADIUS[2]])
      parts.push(el("ellipse", { class: "tl-ring", cx: 0, cy: 0, rx: round(r * sx), ry: r }));
    for (let i = 0; i < KINDS.length; i++) {
      const end = polar(i * 60, WEB_EDGE);
      parts.push(el("line", { class: "tl-sector", x1: 0, y1: 0, x2: end.x, y2: end.y }));
    }
    layers.grid.replaceChildren(...parts);
  };
  buildGrid();
  const spider = globalThis.RedWidowSpider?.create("rw-spider tl-spider");
  if (spider) {
    for (const [key, value] of Object.entries({ x: -50, y: -62, width: 100, height: 124 }))
      spider.setAttribute(key, String(value));
  }
  const hubTitle = el("title", {}, "");
  layers.hub.append(hubTitle, el("circle", { class: "tl-halo", cx: 0, cy: 0, r: 74 }));
  if (spider) layers.hub.append(spider);
  svg.append(layers.grid, layers.threads, layers.nodes, layers.badges, layers.agents, layers.hub);

  // ───────────────────────────── Légende et compteurs ─────────────────────────────
  const paintLegend = () => {
    legendEl.replaceChildren(
      ...KINDS.map((kind) => {
        const item = html("li", `tl-legend-item tl-kind-${kind}`);
        const glyph = globalThis.RedWidowIcons?.create(KIND_ICON[kind], "ico");
        if (glyph) item.append(glyph);
        item.append(html("span", "", t(KIND_LABEL[kind])));
        return item;
      }),
    );
  };
  const COUNT_LABELS = [
    ["total", "Actions : {0}"],
    ["pending", "En cours : {0}"],
    ["error", "Erreurs : {0}"],
    ["denied", "Refusées : {0}"],
  ];
  const countsText = (counts) =>
    COUNT_LABELS.map(([key, label]) => t(label, { 0: num(counts?.[key]) }));
  /** Dernières valeurs affichées : un compteur qui monte reçoit `tl-bump` (animation de rebond). */
  let lastCounts = null;
  const paintCounts = (counts) => {
    countsEl.replaceChildren(
      ...COUNT_LABELS.map(([key, label]) => {
        const li = html("li", `tl-count tl-count-${key}`, t(label, { 0: num(counts?.[key]) }));
        li.dataset.count = key;
        if (lastCounts && num(counts?.[key]) > num(lastCounts[key])) li.classList.add("tl-bump");
        return li;
      }),
    );
    lastCounts = { ...counts };
    statusEl.textContent = countsText(counts).join(" · ");
  };

  // ───────────────────────────── Rendu par clés : les éléments sont conservés d'une vue à l'autre ─────────────────────────────
  /** key → { g, circle, glyph, label, title } */
  const nodeEls = new Map();
  /** toolUseId → { g, lines } */
  const threadEls = new Map();
  /** secteur → { g, text } */
  const badgeEls = new Map();
  /** id → { g, slot } ; la place d'un sous-agent est fixée à son arrivée. */
  const agentEls = new Map();
  const nodePos = new Map();
  let lastView = null;
  let lastChat = null;
  let renderedSent = false;

  const glyphFor = (status) => {
    if (status === "ok") return el("path", { class: "tl-glyph", d: "M-9 0l6 6 12-12" });
    if (status === "error") return el("path", { class: "tl-glyph", d: "M-8-8l16 16M8-8l-16 16" });
    if (status === "denied") return icon("lock", 20);
    return el("circle", { class: "tl-glyph tl-dot", cx: 0, cy: 0, r: 5 });
  };

  const paintNode = (node) => {
    const pos = polar(node.angle, RING_RADIUS[node.ring] ?? RING_RADIUS[2]);
    nodePos.set(node.key, pos);
    let rec = nodeEls.get(node.key);
    if (!rec) {
      const g = el("g", { class: "tl-node" });
      const title = el("title", {}, "");
      const pulse = el("circle", { class: "tl-pulse", cx: 0, cy: 0, r: NODE_RADIUS + 6 });
      const circle = el("circle", { class: "tl-node-disc", cx: 0, cy: 0, r: NODE_RADIUS });
      const glyphBox = el("g", { class: "tl-glyph-box" });
      const label = el("text", { class: "tl-label" });
      g.append(title, pulse, circle, glyphBox, label);
      layers.nodes.append(g);
      rec = { g, title, circle, glyphBox, label, status: null };
      nodeEls.set(node.key, rec);
    }
    rec.g.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
    rec.g.setAttribute(
      "class",
      `tl-node tl-kind-${node.kind} tl-status-${node.status} tl-ring-${node.ring}`,
    );
    rec.g.dataset.kind = node.kind;
    rec.g.dataset.status = node.status;
    rec.g.dataset.slot = String(node.slot);
    rec.title.textContent = `${node.value} — ${t(STATUS_LABEL[node.status] ?? STATUS_LABEL.pending)}`;
    rec.label.textContent = clip(shortValue(node), LABEL_CHARS[node.ring] ?? LABEL_CHARS[2]);
    // Étiquette côté extérieur, dans l'axe du rayon : ancrage selon le côté, au-dessus ou au-dessous près de l'axe vertical.
    const dir = { x: pos.x, y: pos.y };
    const norm = Math.hypot(dir.x, dir.y) || 1;
    const ux = dir.x / norm;
    const uy = dir.y / norm;
    const gap = NODE_RADIUS + 10;
    const side = ux > 0.4 ? "start" : ux < -0.4 ? "end" : "middle";
    rec.label.setAttribute("text-anchor", side);
    rec.label.setAttribute("x", String(round(side === "middle" ? 0 : ux * gap)));
    rec.label.setAttribute(
      "y",
      String(
        round(side === "middle" ? (uy < 0 ? -(NODE_RADIUS + 10) : NODE_RADIUS + 20) : uy * gap + 5),
      ),
    );
    if (rec.status !== node.status) {
      rec.status = node.status;
      rec.glyphBox.replaceChildren(glyphFor(node.status));
    }
  };

  const agentSlot = () => {
    const taken = new Set([...agentEls.values()].map((rec) => rec.slot));
    for (let i = 0; i < AGENT_ANGLES.length; i++) if (!taken.has(i)) return i;
    return 0;
  };
  const paintAgents = (agents) => {
    const ids = new Set(agents.map((a) => a.id));
    for (const [id, rec] of agentEls) {
      if (ids.has(id)) continue;
      rec.g.remove();
      agentEls.delete(id);
    }
    for (const agent of agents) {
      let rec = agentEls.get(agent.id);
      if (!rec) {
        const slot = agentSlot();
        const pos = polar(AGENT_ANGLES[slot] ?? 45, AGENT_RADIUS);
        const g = el("g", { class: "tl-agent", transform: `translate(${pos.x} ${pos.y})` });
        const title = el("title", {}, "");
        g.append(title);
        const mini = globalThis.RedWidowSpider?.createMini("rw-spider rw-mini tl-mini");
        if (mini) {
          for (const [key, value] of Object.entries({ x: -28, y: -23, width: 56, height: 46 }))
            mini.setAttribute(key, String(value));
          g.append(mini);
        }
        layers.agents.append(g);
        rec = { g, title, slot, pos };
        agentEls.set(agent.id, rec);
      }
      rec.g.setAttribute("class", `tl-agent${agent.active ? " tl-active" : ""}`);
      rec.g.dataset.active = String(Boolean(agent.active));
      rec.title.textContent = t(agent.active ? "Sous-agent {0} (actif)" : "Sous-agent {0}", {
        0: agent.id,
      });
    }
  };

  /**
   * Fil tracé de `from` à `to`. `pathLength` normalisé à 1 : le tracé et la coupure se font par `stroke-dasharray`
   * (CSS), sans style en ligne. Fil refusé : deux moitiés (de chaque extrémité vers la coupure) et un cadenas.
   */
  const buildWire = (from, to, denied) => {
    const wire = (cls, a, b) =>
      el("line", {
        class: cls,
        pathLength: 1,
        x1: round(a.x),
        y1: round(a.y),
        x2: round(b.x),
        y2: round(b.y),
      });
    if (!denied) return [wire("tl-wire", from, to)];
    const mid = {
      x: from.x + (to.x - from.x) * 0.5,
      y: from.y + (to.y - from.y) * 0.5,
    };
    const lock = icon("lock", 22);
    lock?.setAttribute("class", "tl-icon tl-cut");
    const holder = el("g", {
      class: "tl-cut-box",
      transform: `translate(${round(mid.x)} ${round(mid.y)})`,
    });
    if (lock) holder.append(lock);
    return [wire("tl-wire tl-cut-a", from, to), wire("tl-wire tl-cut-b", to, from), holder];
  };

  const paintThreads = (threads) => {
    const ids = new Set(threads.map((th) => th.toolUseId));
    for (const [id, rec] of threadEls) {
      if (ids.has(id)) continue;
      rec.g.remove();
      threadEls.delete(id);
    }
    for (const thread of threads) {
      const to = nodePos.get(thread.targetKey);
      const existing = threadEls.get(thread.toolUseId);
      if (!to) {
        // Cible sans emplacement (« +N ») : pas de fil.
        if (existing) {
          existing.g.remove();
          threadEls.delete(thread.toolUseId);
        }
        continue;
      }
      const from = (thread.agentId !== null && agentEls.get(thread.agentId)?.pos) || { x: 0, y: 0 };
      const rec = existing ?? { g: el("g", { class: "tl-thread" }), sig: "" };
      if (!existing) {
        layers.threads.append(rec.g);
        threadEls.set(thread.toolUseId, rec);
      }
      rec.from = from;
      rec.to = to;
      rec.g.setAttribute("class", `tl-thread tl-status-${thread.status}`);
      rec.g.dataset.status = thread.status;
      rec.g.dataset.verb = thread.verb;
      rec.g.dataset.phase = thread.phase;
      // Les segments ne sont recréés que si la forme change : sinon l'animation de tracé rejouerait à chaque vue.
      const denied = thread.status === "denied";
      const sig = `${from.x},${from.y},${to.x},${to.y},${denied}`;
      if (rec.sig === sig) continue;
      rec.sig = sig;
      rec.g.replaceChildren(...buildWire(from, to, denied));
    }
  };

  // ───────────────────────────── Course de l'araignée centrale ─────────────────────────────
  const hubAt = { x: 0, y: 0 };
  /** Clé du fil que l'araignée est partie rejoindre (`null` : au centre). */
  let hubFor = null;
  let hubAnim = null;
  const hubNow = () => {
    const m = globalThis.DOMMatrixReadOnly
      ? new DOMMatrixReadOnly(getComputedStyle(layers.hub).transform)
      : null;
    return m ? { x: m.m41, y: m.m42 } : { ...hubAt };
  };
  /** Envoie l'araignée vers `dest` (ou la ramène au centre) ; sans mouvement, elle reste au centre. */
  const runHub = (dest, key = null) => {
    if (dest === null ? hubFor === null && hubAnim === null : key === hubFor) return;
    hubFor = dest === null ? null : key;
    if (!motionOn() || typeof layers.hub.animate !== "function") {
      for (const a of layers.hub.getAnimations?.() ?? []) a.cancel();
      layers.hub.classList.remove("tl-running");
      hubAnim = null;
      return;
    }
    const target = dest ?? { x: 0, y: 0 };
    const start = hubNow();
    const dist = Math.hypot(target.x - start.x, target.y - start.y);
    const previous = hubAnim;
    hubAnim = layers.hub.animate(
      [
        { transform: `translate(${round(start.x)}px, ${round(start.y)}px)` },
        { transform: `translate(${round(target.x)}px, ${round(target.y)}px)` },
      ],
      {
        duration: Math.max(300, Math.min(900, dist * 2.4)),
        easing: "cubic-bezier(0.3, 0, 0.2, 1)",
        fill: "forwards",
      },
    );
    previous?.cancel();
    layers.hub.classList.add("tl-running");
    const mine = hubAnim;
    mine.onfinish = () => {
      // Arrivée à la cible : elle y travaille (pattes en mouvement) ; de retour au centre, elle se pose.
      if (dest !== null || hubAnim !== mine) return;
      layers.hub.classList.remove("tl-running");
      mine.cancel();
      hubAnim = null;
    };
  };
  /** Cible courante de l'agent principal : son dernier fil encore en cours, l'araignée s'arrête avant le nœud. */
  const driveHub = (threads) => {
    let current = null;
    for (const th of threads) {
      if (th.agentId !== null || th.status !== "pending") continue;
      const rec = threadEls.get(th.toolUseId);
      if (rec) current = { id: th.toolUseId, to: rec.to };
    }
    if (!current) {
      runHub(null);
      return;
    }
    const k = 0.6;
    runHub({ x: round(current.to.x * k), y: round(current.to.y * k) }, `${current.id}@${sx}`);
  };

  const paintBadges = (more) => {
    KINDS.forEach((kind, index) => {
      const count = num(more?.[kind]);
      let rec = badgeEls.get(kind);
      if (count <= 0) {
        rec?.g.remove();
        badgeEls.delete(kind);
        return;
      }
      const pos = polar(index * 60, BADGE_RADIUS);
      if (!rec) {
        const g = el("g", { class: `tl-badge tl-kind-${kind}` });
        const title = el("title", {}, "");
        const text = el("text", { class: "tl-badge-text" });
        g.append(
          title,
          el("rect", { class: "tl-badge-bg", x: -30, y: -15, width: 60, height: 30, rx: 15 }),
          text,
        );
        layers.badges.append(g);
        rec = { g, title, text };
        badgeEls.set(kind, rec);
      }
      rec.g.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
      rec.text.textContent = t("+{0}", { 0: count });
      rec.title.textContent = t("{0} cibles masquées dans ce secteur", { 0: count });
    });
  };

  const reset = () => {
    for (const map of [nodeEls, threadEls, badgeEls, agentEls]) {
      for (const rec of map.values()) rec.g.remove();
      map.clear();
    }
    nodePos.clear();
    runHub(null);
    lastCounts = null;
  };

  const render = (view, chatNumber) => {
    const chat = Number.isFinite(chatNumber) ? chatNumber : null;
    // Autre chat : la Toile repart de zéro, les éléments en cache ne lui appartiennent plus.
    if (chat !== lastChat) {
      reset();
      lastChat = chat;
    }
    lastView = view;
    contextEl.hidden = chat === null;
    contextEl.textContent = chat === null ? "" : `#${chat}`;
    const nodes = Array.isArray(view.nodes) ? view.nodes : [];
    const threads = Array.isArray(view.threads) ? view.threads : [];
    const agents = Array.isArray(view.agents) ? view.agents : [];
    const keys = new Set(nodes.map((n) => n.key));
    for (const [key, rec] of nodeEls) {
      if (keys.has(key)) continue;
      rec.g.remove();
      nodeEls.delete(key);
      nodePos.delete(key);
    }
    for (const node of nodes) paintNode(node);
    paintAgents(agents);
    paintThreads(threads);
    driveHub(threads);
    paintBadges(view.more);
    paintCounts(view.counts);
    hubTitle.textContent = t("Araignée centrale : agent principal");
    emptyEl.hidden = num(view.counts?.total) > 0;
    if (!renderedSent) {
      renderedSent = true;
      requestAnimationFrame(() => vscode.postMessage({ type: "rendered" }));
    }
  };

  /** Adapte le cadre et l'étirement à la taille réelle de la zone : la toile remplit la largeur disponible. */
  const fit = () => {
    const w = svg.clientWidth;
    const h = svg.clientHeight;
    const next = w > 0 && h > 0 ? Math.min(1.7, Math.max(1, Math.round((w / h) * 20) / 20)) : 1;
    if (next === sx && svg.hasAttribute("viewBox")) return;
    sx = next;
    svg.setAttribute(
      "viewBox",
      `${round(-HALF * sx)} ${-HALF} ${round(2 * HALF * sx)} ${2 * HALF}`,
    );
    buildGrid();
    if (lastView) render(lastView, lastChat);
  };
  globalThis.ResizeObserver
    ? new ResizeObserver(fit).observe(svg)
    : window.addEventListener("resize", fit);
  fit();

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (typeof message !== "object" || message === null) return;
    if (message.type === "locale" && (message.locale === "fr" || message.locale === "en")) {
      globalThis.RedWidowI18n?.setLocale(message.locale);
      globalThis.RedWidowI18n?.applyStatic(document);
      paintLegend();
      if (lastView) render(lastView, lastChat);
      return;
    }
    if (
      message.type === "view" &&
      message.page === "toile" &&
      typeof message.view === "object" &&
      message.view !== null
    )
      render(message.view, message.chatNumber);
  });

  paintLegend();
  paintCounts(null);
  vscode.postMessage({ type: "ready" });
})();
