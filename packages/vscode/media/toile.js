// Page « Toile » : activité du moteur en direct, en graphe d'information en colonnes (façon Maltego).
// Toute la donnée arrive de l'hôte déjà masquée, calculée et bornée (`src/logic/toile.ts`) ; cette page ne fait
// qu'afficher. Aucun message vers l'hôte ne décide de quoi que ce soit (`ready`, `rendered`, `refresh`). Tout le
// texte est inséré en `textContent` ; positions et classes passent par des attributs SVG, jamais par une chaîne
// `style=` (CSP sans `unsafe-inline`).
(() => {
  const vscode = globalThis.RedWidowMissionApi ?? acquireVsCodeApi();
  const fallbackText = (key, ...values) =>
    typeof key === "string"
      ? key
      : key.reduce((out, part, i) => out + part + (values[i] ?? ""), "");
  const t = (...args) => globalThis.RedWidowI18n?.t(...args) ?? fallbackText(...args);
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";

  const KINDS = ["file", "command", "host", "query", "tool", "agent"];
  const KIND_ICON = {
    file: "file",
    command: "terminal",
    host: "globe",
    query: "search",
    tool: "tool",
    agent: "brain",
    detail: "hash",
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
    pending: "Live : cible en cours",
    ok: "Live : cible réussie",
    error: "Live : cible en erreur",
    denied: "Live : cible refusée",
  };
  const VERB_LABEL = {
    read: "lit",
    write: "écrit",
    execute: "exécute",
    fetch: "appelle",
    search: "cherche",
    delegate: "délègue",
    other: "utilise",
  };
  const MARKERS = ["none", "pending", "ok", "error", "denied"];

  // Géométrie (unités du viewBox).
  const COL_W = 300;
  const ROW_H = 96;
  const TILE = 44;
  const ROOT_TILE = 60;
  const LABEL_CHARS = 20;
  const MIN_W = 760;
  const MIN_H = 420;

  const svg = $("toile-svg");
  const emptyEl = $("toile-empty");
  const countsEl = $("toile-counts");
  const legendEl = $("toile-legend");
  const statusEl = $("toile-status");
  const contextEl = $("toile-context");

  // Mouvement réduit : la classe `reduce-motion` coupe toute animation (toile.css, `body:not(.reduce-motion, …)`).
  const reduceQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const syncReduce = () => {
    if (reduceQuery?.matches) document.body.classList.add("reduce-motion");
  };
  syncReduce();
  reduceQuery?.addEventListener?.("change", syncReduce);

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
  const shortValue = (entity) => {
    if (entity.kind !== "file") return entity.value;
    const base = String(entity.value).split(/[\\/]/).filter(Boolean).pop();
    return base ?? entity.value;
  };
  const tileOf = (entity) => (entity.kind === "root" ? ROOT_TILE : TILE);
  const posOf = (entity) => ({ x: num(entity.col) * COL_W, y: num(entity.y) * ROW_H });

  // ───────────────────────────── Vue : zoom et déplacement (fonctions pures) ─────────────────────────────
  // <vue-pure>
  // Une vue est un rectangle de viewBox `{ x, y, w, h }`. `fit` est la vue qui contient tout le graphe : le zoom
  // vaut `fit.w / view.w`, borné à [ZOOM_MIN, ZOOM_MAX], et le rapport largeur/hauteur de `fit` est conservé.
  const ZOOM_MIN = 0.25;
  const ZOOM_MAX = 6;
  const clampNum = (value, min, max) => Math.min(max, Math.max(min, value));
  /** Borne la largeur (donc le zoom) et garde le centre de la vue dans le cadre `fit` élargi d'une taille. */
  const clampView = (view, fit) => {
    const w = clampNum(view.w, fit.w / ZOOM_MAX, fit.w / ZOOM_MIN);
    const h = (w * fit.h) / fit.w;
    const cx = clampNum(view.x + view.w / 2, fit.x - fit.w, fit.x + 2 * fit.w);
    const cy = clampNum(view.y + view.h / 2, fit.y - fit.h, fit.y + 2 * fit.h);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  };
  /** Zoom d'un facteur (> 1 : rapproche) en gardant fixe le point (cx, cy), exprimé en unités du viewBox. */
  const zoomAt = (view, factor, cx, cy, fit) => {
    if (!(factor > 0) || !Number.isFinite(factor)) return view;
    const w = clampNum(view.w / factor, fit.w / ZOOM_MAX, fit.w / ZOOM_MIN);
    const scale = w / view.w;
    return clampView(
      {
        x: cx - (cx - view.x) * scale,
        y: cy - (cy - view.y) * scale,
        w,
        h: view.h * scale,
      },
      fit,
    );
  };
  /** Déplacement de la vue de (dx, dy) unités du viewBox. */
  const panBy = (view, dx, dy, fit) => clampView({ ...view, x: view.x + dx, y: view.y + dy }, fit);
  const zoomLevel = (view, fit) => fit.w / view.w;
  // </vue-pure>

  // ───────────────────────────── Coquille : flèches et calques ─────────────────────────────
  const defs = el("defs");
  for (const status of MARKERS) {
    const marker = el("marker", {
      id: `tl-arrow-${status}`,
      class: `tl-arrow tl-status-${status}`,
      viewBox: "0 0 10 10",
      refX: 9,
      refY: 5,
      markerWidth: 8,
      markerHeight: 8,
      orient: "auto",
    });
    marker.append(el("path", { d: "M0 1.5L9 5L0 8.5z" }));
    defs.append(marker);
  }
  const layers = {
    links: el("g", { class: "tl-links" }),
    entities: el("g", { class: "tl-entities" }),
  };
  svg.append(defs, layers.links, layers.entities);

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

  // ───────────────────────────── Entités ─────────────────────────────
  /** id → { g, body, tile, title, label, badge, status } ; les éléments sont conservés d'une vue à l'autre. */
  const entityEls = new Map();
  /** id → { g, path, label, lock, from, to } */
  const linkEls = new Map();
  /** id → entité de la dernière vue (positions des liens). */
  const known = new Map();
  let lastView = null;
  let lastChat = null;
  let renderedSent = false;

  const badgeGlyph = (status) => {
    if (status === "ok") return el("path", { class: "tl-bglyph", d: "M-4.5 0.5l3 3 6-6.5" });
    if (status === "error")
      return el("path", { class: "tl-bglyph", d: "M-3.5-3.5l7 7M3.5-3.5l-7 7" });
    if (status === "denied") return icon("lock", 12);
    return el("circle", { class: "tl-bdot", cx: 0, cy: 0, r: 3 });
  };

  const buildIcon = (entity) => {
    if (entity.kind === "root") {
      const spider = globalThis.RedWidowSpider?.create("rw-spider tl-spider");
      for (const [key, value] of Object.entries({ x: -22, y: -28, width: 44, height: 55 }))
        spider?.setAttribute(key, String(value));
      return spider ?? null;
    }
    if (entity.kind === "agent") {
      const mini = globalThis.RedWidowSpider?.createMini("rw-spider rw-mini tl-mini");
      for (const [key, value] of Object.entries({ x: -15, y: -12.5, width: 30, height: 25 }))
        mini?.setAttribute(key, String(value));
      return mini ?? null;
    }
    if (entity.kind === "more") {
      return el("text", { class: "tl-more-text" }, `+${num(entity.count)}`);
    }
    return icon(KIND_ICON[entity.kind] ?? "tool", 24);
  };

  const entityTitle = (entity) => {
    if (entity.kind === "root") return t("Araignée centrale : agent principal");
    if (entity.kind === "more")
      return t(entity.of === "detail" ? "{0} détails masqués" : "{0} cibles masquées", {
        0: num(entity.count),
      });
    if (entity.kind === "agent")
      return t(entity.status === "pending" ? "Sous-agent {0} (actif)" : "Sous-agent {0}", {
        0: entity.value,
      });
    const status = entity.status ? ` — ${t(STATUS_LABEL[entity.status])}` : "";
    return `${entity.value}${status}`;
  };
  const entityLabel = (entity) => {
    if (entity.kind === "root") return t("Agent principal");
    if (entity.kind === "more") return "";
    return clip(shortValue(entity), LABEL_CHARS);
  };

  const paintEntity = (entity) => {
    const pos = posOf(entity);
    const size = tileOf(entity);
    let rec = entityEls.get(entity.id);
    if (!rec) {
      const g = el("g", { class: "tl-ent" });
      const body = el("g", { class: "tl-ent-body" });
      const title = el("title", {}, "");
      const tile = el("rect", {
        class: "tl-tile",
        x: -size / 2,
        y: -size / 2,
        width: size,
        height: size,
        rx: round(size * 0.24),
      });
      const label = el("text", { class: "tl-label", y: size / 2 + 17 });
      const glyph = buildIcon(entity);
      body.append(title, tile);
      if (glyph) body.append(glyph);
      body.append(label);
      g.append(body);
      layers.entities.append(g);
      rec = { g, body, title, label, badge: null, status: undefined };
      entityEls.set(entity.id, rec);
    }
    rec.g.setAttribute("transform", `translate(${round(pos.x)} ${round(pos.y)})`);
    rec.g.setAttribute(
      "class",
      `tl-ent tl-kind-${entity.kind}${entity.status ? ` tl-status-${entity.status}` : ""}`,
    );
    rec.g.dataset.kind = entity.kind;
    rec.g.dataset.col = String(entity.col);
    if (entity.status) rec.g.dataset.status = entity.status;
    else delete rec.g.dataset.status;
    rec.title.textContent = entityTitle(entity);
    rec.label.textContent = entityLabel(entity);
    if (rec.status !== entity.status) {
      rec.status = entity.status;
      rec.badge?.remove();
      rec.badge = null;
      if (entity.status) {
        const badge = el("g", {
          class: "tl-badge",
          transform: `translate(${round(size / 2 - 3)} ${round(-size / 2 + 3)})`,
        });
        badge.append(
          el("circle", { class: "tl-badge-bg", cx: 0, cy: 0, r: 10 }),
          badgeGlyph(entity.status),
        );
        rec.body.append(badge);
        rec.badge = badge;
      }
    }
  };

  // ───────────────────────────── Liens ─────────────────────────────
  const paintLink = (link) => {
    const from = known.get(link.from);
    const to = known.get(link.to);
    if (!from || !to) return;
    const a = posOf(from);
    const b = posOf(to);
    const x1 = a.x + tileOf(from) / 2 + 2;
    const x2 = b.x - tileOf(to) / 2 - 3;
    const mx = (x1 + x2) / 2;
    let rec = linkEls.get(link.id);
    if (!rec) {
      const g = el("g", { class: "tl-link" });
      const path = el("path", { class: "tl-wire", pathLength: 1, fill: "none" });
      g.append(path);
      layers.links.append(g);
      rec = { g, path, label: null, lock: null, verb: undefined, denied: false };
      linkEls.set(link.id, rec);
    }
    const status = link.status ?? "none";
    rec.g.setAttribute("class", `tl-link tl-status-${status}`);
    rec.g.dataset.status = status;
    if (link.verb) rec.g.dataset.verb = link.verb;
    rec.path.setAttribute(
      "d",
      `M${round(x1)} ${round(a.y)}C${round(mx)} ${round(a.y)} ${round(mx)} ${round(b.y)} ${round(x2)} ${round(b.y)}`,
    );
    rec.path.setAttribute("marker-end", `url(#tl-arrow-${status})`);
    const midY = (a.y + b.y) / 2;
    const denied = link.status === "denied";
    if (denied !== rec.denied) {
      rec.denied = denied;
      rec.lock?.remove();
      rec.lock = null;
      if (denied) {
        const holder = el("g", { class: "tl-cut-box" });
        const lock = icon("lock", 18);
        lock?.setAttribute("class", "tl-icon tl-cut");
        if (lock) holder.append(lock);
        rec.g.append(holder);
        rec.lock = holder;
      }
    }
    rec.lock?.setAttribute("transform", `translate(${round(mx)} ${round(midY)})`);
    // Étiquette courte au milieu : verbe, sauf lien refusé (le cadenas prend la place) ou sans verbe.
    const text = link.verb && !denied ? t(VERB_LABEL[link.verb] ?? VERB_LABEL.other) : "";
    if (text && !rec.label) {
      rec.label = el("text", { class: "tl-verb" });
      rec.g.append(rec.label);
    }
    if (rec.label) {
      rec.label.textContent = text;
      rec.label.setAttribute("x", String(round(mx)));
      rec.label.setAttribute("y", String(round(midY - 7)));
    }
  };

  // ───────────────────────────── Cadre ─────────────────────────────
  /** Vue qui contient tout le graphe (zoom pour tenir), centrée verticalement sur la racine. */
  const fitOf = (entities) => {
    let maxCol = 0;
    let maxY = 0;
    for (const e of entities) {
      maxCol = Math.max(maxCol, num(e.col));
      maxY = Math.max(maxY, Math.abs(num(e.y) * ROW_H));
    }
    const left = -ROOT_TILE / 2 - 70;
    const right = maxCol * COL_W + TILE / 2 + 90;
    const halfH = Math.max(MIN_H / 2, maxY + TILE / 2 + 50);
    const width = Math.max(MIN_W, right - left);
    const cx = (left + right) / 2;
    return { x: round(cx - width / 2), y: round(-halfH), w: round(width), h: round(2 * halfH) };
  };
  /** Vue « tout contenir » courante ; `userView` reste `null` tant que l'utilisateur n'a pas touché à la vue. */
  let fitView = { x: -500, y: -500, w: 1000, h: 1000 };
  let userView = null;
  const currentView = () => userView ?? fitView;
  const applyView = () => {
    const v = currentView();
    svg.setAttribute("viewBox", `${round(v.x)} ${round(v.y)} ${round(v.w)} ${round(v.h)}`);
  };
  /** Position d'un point d'écran en unités du viewBox (tient compte du cadrage `meet`). */
  const toUnits = (clientX, clientY) => {
    const ctm = svg.getScreenCTM?.();
    if (ctm && typeof svg.createSVGPoint === "function") {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const p = pt.matrixTransform(ctm.inverse());
      return { x: p.x, y: p.y };
    }
    const v = currentView();
    return { x: v.x + v.w / 2, y: v.y + v.h / 2 };
  };
  /** Pixels d'écran par unité du viewBox. */
  const pxPerUnit = () => {
    const ctm = svg.getScreenCTM?.();
    return ctm && ctm.a > 0 ? ctm.a : 1;
  };
  const setView = (view) => {
    userView = clampView(view, fitView);
    applyView();
  };
  const fitToView = () => {
    userView = null;
    applyView();
  };
  /** Zoom immédiat (aucune animation : `prefers-reduced-motion` est donc respecté de fait). */
  const zoomBy = (factor, clientX, clientY) => {
    const v = currentView();
    const c =
      clientX === undefined ? { x: v.x + v.w / 2, y: v.y + v.h / 2 } : toUnits(clientX, clientY);
    setView(zoomAt(v, factor, c.x, c.y, fitView));
  };
  const panPx = (dxPx, dyPx) => {
    const k = pxPerUnit();
    setView(panBy(currentView(), dxPx / k, dyPx / k, fitView));
  };

  const reset = () => {
    for (const map of [entityEls, linkEls]) {
      for (const rec of map.values()) rec.g.remove();
      map.clear();
    }
    known.clear();
    lastCounts = null;
  };

  const render = (view, chatNumber) => {
    const chat = Number.isFinite(chatNumber) ? chatNumber : null;
    // Autre chat : le graphe repart de zéro, les éléments en cache ne lui appartiennent plus.
    if (chat !== lastChat) {
      reset();
      userView = null;
      lastChat = chat;
    }
    lastView = view;
    contextEl.hidden = chat === null;
    contextEl.textContent = chat === null ? "" : `#${chat}`;
    const entities = Array.isArray(view.entities) ? view.entities : [];
    const links = Array.isArray(view.links) ? view.links : [];
    const ids = new Set(entities.map((e) => e.id));
    known.clear();
    for (const e of entities) known.set(e.id, e);
    for (const [id, rec] of entityEls) {
      if (ids.has(id)) continue;
      rec.g.remove();
      entityEls.delete(id);
    }
    const linkIds = new Set(links.map((l) => l.id));
    for (const [id, rec] of linkEls) {
      if (linkIds.has(id)) continue;
      rec.g.remove();
      linkEls.delete(id);
    }
    for (const e of entities) paintEntity(e);
    for (const l of links) paintLink(l);
    fitView = fitOf(entities);
    applyView();
    paintCounts(view.counts);
    emptyEl.hidden = num(view.counts?.total) > 0;
    if (!renderedSent) {
      renderedSent = true;
      requestAnimationFrame(() => vscode.postMessage({ type: "rendered" }));
    }
  };

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (typeof message !== "object" || message === null) return;
    if (message.type === "locale" && (message.locale === "fr" || message.locale === "en")) {
      globalThis.RedWidowI18n?.setLocale(message.locale);
      globalThis.RedWidowI18n?.applyStatic(document);
      paintLegend();
      if (lastView) {
        const view = lastView;
        reset();
        render(view, lastChat);
      }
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

  // ───────────────────────────── Interactions : molette, glisser, boutons, clavier ─────────────────────────────
  const DRAG_THRESHOLD = 4;
  const STEP = 1.25;
  svg.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const factor = Math.exp(clampNum(-event.deltaY * unit, -240, 240) * 0.0022);
      zoomBy(factor, event.clientX, event.clientY);
    },
    { passive: false },
  );

  /** Glisser : état du geste en cours (un seul pointeur) ; `moved` devient vrai au-delà du seuil. */
  let drag = null;
  /** Vrai juste après un vrai glisser : le clic qui suit le relâchement ne doit atteindre aucun nœud. */
  let suppressClick = false;
  svg.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  });
  svg.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      // Capture seulement une fois le glisser avéré : un simple clic garde sa cible (survol, infobulle).
      svg.setPointerCapture?.(event.pointerId);
      svg.classList.add("tl-grabbing");
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    // Le fond suit le curseur : la vue se déplace dans le sens inverse.
    panPx(-dx, -dy);
  });
  const endDrag = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved) {
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
      if (svg.hasPointerCapture?.(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    }
    svg.classList.remove("tl-grabbing");
    drag = null;
  };
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", endDrag);
  svg.addEventListener(
    "click",
    (event) => {
      if (!suppressClick) return;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  svg.addEventListener("dblclick", (event) => {
    if (event.target instanceof Element && event.target.closest(".tl-ent")) return;
    fitToView();
  });

  $("toile-zoom-in")?.addEventListener("click", () => zoomBy(STEP));
  $("toile-zoom-out")?.addEventListener("click", () => zoomBy(1 / STEP));
  $("toile-zoom-fit")?.addEventListener("click", fitToView);

  svg.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const pan = 60;
    const move = (dx, dy) => {
      // Pas en pixels d'écran, converti en unités par `panPx`.
      panPx(dx, dy);
    };
    switch (event.key) {
      case "+":
      case "=":
        zoomBy(STEP);
        break;
      case "-":
      case "_":
        zoomBy(1 / STEP);
        break;
      case "0":
        fitToView();
        break;
      case "ArrowLeft":
        move(-pan, 0);
        break;
      case "ArrowRight":
        move(pan, 0);
        break;
      case "ArrowUp":
        move(0, -pan);
        break;
      case "ArrowDown":
        move(0, pan);
        break;
      default:
        return;
    }
    event.preventDefault();
  });

  paintLegend();
  paintCounts(null);
  vscode.postMessage({ type: "ready" });
})();
