/*
 * Coquille web (ADR 0056, lot 1). Menu latéral et cadres : chaque vue est chargée dans un <iframe>
 * `/view/<nom>` à sa première ouverture, puis seulement masquée (jamais déchargée), pour que le moteur
 * du chat survive aux changements de vue. La vue active vit dans le fragment (`#chat`).
 * Seul message accepté d'un cadre : `rw.attention` (même origine, source = cadre de la vue nommée).
 */
(() => {
  /** Vue à afficher pour un fragment : une vue disponible, sinon la vue par défaut. */
  const resolveView = (hash, available, fallback) => {
    const name = String(hash).replace(/^#/, "");
    return available.includes(name) ? name : fallback;
  };

  /** Vue à ramener au premier plan pour un message reçu, ou `null` si le message est à ignorer. */
  const acceptAttention = (event, origin, available, frameWindows) => {
    if (!event || event.origin !== origin) return null;
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "rw.attention") return null;
    const view = data.view;
    if (typeof view !== "string" || !available.includes(view)) return null;
    const source = frameWindows[view];
    return source && event.source === source ? view : null;
  };

  globalThis.rwShellLogic = Object.freeze({ resolveView, acceptAttention });

  const root = document.getElementById("rw-shell");
  if (!root) return; // Hors coquille (tests) : seule la logique pure est exposée.

  const available = (root.dataset.views ?? "").split(" ").filter(Boolean);
  const fallback = root.dataset.default ?? "chat";
  const content = document.getElementById("rw-content");
  const toggle = document.getElementById("rw-menu-toggle");
  const nav = document.getElementById("rw-nav");
  const links = [...document.querySelectorAll("a[data-view]")];
  const frames = new Map(); // vue -> <iframe>
  let current = "";

  const setMenu = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("rw-open", open);
  };

  const frameFor = (view) => {
    let frame = frames.get(view);
    if (!frame) {
      frame = document.createElement("iframe");
      frame.className = "rw-frame";
      frame.src = `/view/${view}`;
      frame.title = links.find((l) => l.dataset.view === view)?.textContent ?? view;
      frame.hidden = true;
      frames.set(view, frame);
      content.append(frame);
    }
    return frame;
  };

  const show = (view, focus) => {
    current = view;
    for (const [name, frame] of frames) frame.hidden = name !== view;
    frameFor(view).hidden = false;
    for (const link of links) {
      if (link.dataset.view === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    setMenu(false);
    if (focus) frameFor(view).focus();
  };

  const fromHash = (focus) => {
    const view = resolveView(location.hash, available, fallback);
    // Fragment absent, inconnu ou « bientôt » : on le remplace sans ajouter d'entrée d'historique.
    if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
    if (view !== current) show(view, focus);
  };

  toggle.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
  window.addEventListener("hashchange", () => fromHash(true));
  // Choisir la vue déjà active ne change pas le fragment : on referme seulement la liste.
  for (const link of links) link.addEventListener("click", () => setMenu(false));

  window.addEventListener("message", (event) => {
    const windows = {};
    for (const [name, frame] of frames) windows[name] = frame.contentWindow;
    const view = acceptAttention(event, location.origin, available, windows);
    if (!view) return;
    if (view !== current) history.pushState(null, "", `#${view}`);
    show(view, true);
  });

  fromHash(false);
})();
