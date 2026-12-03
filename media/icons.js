(() => {
  // Source unique des pictogrammes : grille 24 px, trait 1,5, extrémités arrondies.
  // Les emplacements <svg data-icon="…"> des pages HTML sont remplis au chargement.
  const ring = (cx, cy, r) => `M${cx + r} ${cy}a${r} ${r} 0 1 1-${r * 2} 0 ${r} ${r} 0 0 1 ${r * 2} 0`;
  const paths = {
    loader: ["M20 12a8 8 0 1 1-8-8"],
    trash: ["M4 7h16", "M9 7V4.5h6V7", "M6 7l1 13h10l1-13", "M10 11v5", "M14 11v5"],
    ban: [ring(12, 12, 9), "m5.6 5.6 12.8 12.8"],
    search: [ring(10.5, 10.5, 6.5), "m15.5 15.5 5 5"],
    file: ["M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z", "M14 3.5V8h4.5"],
    tool: ["M14 6a5 5 0 0 0-6 6L3 17a3 3 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-4 2-2-2z"],
    terminal: ["m5 8 4 4-4 4", "M12 16h7"],
    folder: ["M3.5 7.5a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"],
    space: ["m12 3 8 4.5v9L12 21l-8-4.5v-9z", "M4 7.5 12 12l8-4.5", "M12 12v9"],
    image: ["M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z", "m3.5 16 5-5 4.5 4.5 2.5-2.5 5 5", "M15.5 9h.01"],
    play: ["m8 5 11 7-11 7z"],
    stop: ["M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"],
    link: [
      "m10 13 4-4",
      "M9 15l-2 2a3.5 3.5 0 0 1-5-5l5-5a3.5 3.5 0 0 1 5 0",
      "m15 9 2-2a3.5 3.5 0 0 1 5 5l-5 5a3.5 3.5 0 0 1-5 0"
    ],
    plus: ["M12 5v14", "M5 12h14"],
    minus: ["M5 12h14"],
    close: ["M6 6l12 12", "M18 6 6 18"],
    fit: ["M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9", "M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9", "M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15", "M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"],
    download: ["M12 4v11", "m7 10 5 5 5-5", "M5 20h14"],
    chevronRight: ["m9 6 6 6-6 6"],
    chevronDown: ["m6 9 6 6 6-6"],
    caret: ["m7 10 5 5 5-5"],
    down: ["M12 5v14", "M5.5 12.5 12 19l6.5-6.5"],
    send: ["M12 19V5", "M5.5 11.5 12 5l6.5 6.5"],
    refresh: ["M20 12a8 8 0 1 1-2.3-5.7", "M20 4v5h-5"],
    settings: [
      "M10.3 3.5h3.4l.6 2.4 1.7 1 2.4-.7 1.7 2.9-1.8 1.7v2l1.8 1.7-1.7 2.9-2.4-.7-1.7 1-.6 2.4h-3.4l-.6-2.4-1.7-1-2.4.7-1.7-2.9 1.8-1.7v-2L3.9 9.1l1.7-2.9 2.4.7 1.7-1z",
      ring(12, 12, 2.75)
    ],
    sliders: ["M4 7h10M18 7h2M4 17h4M12 17h8", ring(16, 7, 2), ring(10, 17, 2)],
    project: ["M3.5 7.5a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"],
    book: ["M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1z", "M12 6v14"],
    // Graphe : quatre nœuds ronds reliés par des liens courbes, comme la vue.
    graph: [
      ring(4.5, 12, 2.25),
      ring(12, 6, 2.25),
      ring(12, 18, 2.25),
      ring(19.5, 12, 2.25),
      "M6.4 10.8C7.6 8.3 8.4 7.1 9.8 6.6",
      "M6.4 13.2C7.6 15.7 8.4 16.9 9.8 17.4",
      "M14.2 6.6C15.6 7.1 16.4 8.3 17.6 10.8",
      "M14.2 17.4C15.6 16.9 16.4 15.7 17.6 13.2"
    ],
    server: [
      "M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 19 10.5H5A1.5 1.5 0 0 1 3.5 9V5A1.5 1.5 0 0 1 5 3.5z",
      "M5 13.5h14a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19v-4A1.5 1.5 0 0 1 5 13.5z",
      "M7 7h.01M7 17h.01M11 7h6M11 17h6"
    ],
    shield: ["M12 3 19.5 6v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z", "m9 12 2 2 4-4"],
    check: ["m5 12.5 4.5 4.5L19 7"],
    bolt: ["M13 3 5.5 13.5h6L10.5 21 18 10.5h-6z"],
    clock: [ring(12, 12, 9), "M12 7v5l3 2"],
    copy: ["M9.5 9h9A1.5 1.5 0 0 1 20 10.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 19.5v-9A1.5 1.5 0 0 1 9.5 9z", "M5 15h-.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"],

    history: ["M3.5 12a8.5 8.5 0 1 0 2.5-6", "M3.5 4.5V9H8", "M12 8v4l2.5 1.5"],
    info: [ring(12, 12, 9), "M12 11v5.5M12 7.5h.01"],
    at: [ring(12, 12, 4), "M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"],
    hash: ["M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"],
    slash: ["M15 4 9 20"],
    clip: ["m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6L15.5 7"],
    pulse: ["M3 12h4l2.5-6 5 12L17 12h4"],
    // Palette de peintre : contour arrondi, encoche du pouce et trois pastilles.
    palette: [
      "M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A3.6 3.6 0 0 0 21 8.7C21 5.5 17 3 12 3z",
      "M7.5 11.5h.01",
      "M9.5 7.5h.01",
      "M14.5 7.5h.01"
    ],
    sparkle: ["M12 3.5 13.8 9a2 2 0 0 0 1.2 1.2l5.5 1.8-5.5 1.8a2 2 0 0 0-1.2 1.2L12 20.5 10.2 15A2 2 0 0 0 9 13.8L3.5 12 9 10.2A2 2 0 0 0 10.2 9z"]
  };
  // Pictogrammes pleins (grille 256) : contours en couleur du texte, accent en
  // couleur de signature. Cerveau « idée » fourni pour le raisonnement (CC BY,
  // crédits dans media/ATTRIBUTIONS.md).
  const filled = {
    brain: {
      viewBox: "0 0 256 256",
      shapes: [
        ...[
        "m107.06 229.47c-7.58 0-13.08-3.77-16.23-5.93l-.08-.05-.37.08c-3.87.89-11.08 2.54-17.69-2-5.94-4.06-7.45-10.76-8.16-15.52-4.21-.54-10.23-1.95-14.32-7.6a19.73 19.73 0 0 1 -3.53-13.45c-14-6.82-15.38-16.75-15.9-20.62-1.78-13.08 4.22-20.23 8.64-24.05-3-6.52-7.6-18.54-3.18-32.38a35.26 35.26 0 0 1 18.21-21.54c-.93-5.35-1-13.53 5.12-23.13 7-10.91 16.37-13.24 22.25-13.77a28 28 0 0 1 5.49-10.9c7.65-9.62 22.13-12.28 33-6 10.26 5.87 10.69 18.75 11.13 32.39v1.22c.32 9.58 1.72 126 .18 135.21-1.93 11.61-8.59 25.85-21 27.78a23.41 23.41 0 0 1 -3.56.26zm-15.22-22.24a10.49 10.49 0 0 1 3.15.46 18.08 18.08 0 0 1  4.88 2.65c3 2.07 5.38 3.5 8.34 3 2.71-.42 6.51-7.65 7.67-14.59 1.12-8.18.09-117.61-.39-132.05v-1.23c-.26-7.84-.57-17.6-3.14-19.08-4-2.31-9.72-1.33-12.47 2.13a12.18 12.18 0 0 0 -2.88 6.92c-.29 2.06-.82 5.89-4.46 8.28-2.31 1.52-4.68 1.56-6.77 1.6-3.84.07-8.62.17-12.7 6.56-4.33 6.79-3 11.49-2.16 14.6.57 2.05 1.43 5.15-.39 8.38-1.53 2.71-3.92 3.7-6 4.57-3.76 1.56-10 4.17-13 13.39-3 9.53 1 17.82 3.41 22.77 1.19 2.44 2.05 4.21 2.11 6.48.13 4.75-3.3 7.38-5.35 9-3 2.34-5.92 4.54-5 11.25.73 5.41 4.22 7.26 8.71 9.12 2.06.85 4.18 1.73 5.8 3.82 2.53 3.28 2 6.92 1.7 9.33s-.4 3.54.33 4.55c.61.84 3.27 1.11 5 1.28 2.83.28 6.36.63 9 3.56 2.16 2.41 2.55 5.27 3 8.3.2 1.48.73 5.4 1.59 6.16.82.56 3.37 0 5.06-.42a22.44 22.44 0 0 1 4.96-.79z",
        "m150.54 227.64a20 20 0 0 1 -8.87-2.06c-15.19-7.4-17.09-20.14-18-26.26-1.36-9.09 0-124.6.62-135.93.64-12.4 1.15-22.19 10-29.72 10-8.48 24.76-5.64 32.29 2.33a32.91 32.91 0 0 1 6.82 10.88c5.06-.13 12.83.44 18.12 7a20.39 20.39 0 0 1 4.76 12.84 21.51 21.51 0 0 1  11.93 13 22.48 22.48 0 0 1 -.07 15.47c4.24 3.19 10 9.12 12.41 20.72a32.1 32.1 0 0 1 -3.95 23.62c4.37 4.12 10 11.67 7.77 24.26-1.86 10.66-8.76 16.09-13.29 18.88a19.24 19.24 0 0 1 -3.58 14.67c-4.63 6.12-11.19 7.64-15.16 8.27-1.88 3.5-5 9.16-10.36 12.67-5.8 3.79-11.56 4.18-15 4.41l-1.24.09-.79.42c-2.73 1.54-8.05 4.44-14.41 4.44zm-1.91-183.1a6 6 0 0 0 -4 1.34c-3.07 2.6-3.72 5.35-4.4 18.35s-1.75 124.77-.73 132.77c.91 6.13 2.11 10.76 9.18 14.2 2.42 1.18 5.34-.21 8.63-2a20.77 20.77 0 0 1 3.52-1.65 20.52 20.52 0 0 1  5.09-.78c2.47-.17 5-.34 7.32-1.84 2.07-1.35 3.91-4.79 5.14-7.06 1.43-2.66 2.66-5 5.25-6.41a13.88 13.88 0 0 1 5.14-1.45c2.7-.38 4.86-.79 6-2.29.77-1 .71-2 .15-4.61a12.82 12.82 0 0 1 -.19-6.32c1-3.75 3.92-5.39 6.26-6.7 3.82-2.15 6.81-4.18 7.65-9 1.17-6.75-2-9.24-5.1-11.64-1.85-1.44-4.38-3.42-5-7s1.25-6.44 2.74-8.63c2.15-3.15 5.1-7.47 3.61-14.59-1.76-8.43-5.68-10.87-8.53-12.65-1.82-1.13-4.08-2.54-5.23-5.47-1.54-3.89.09-7.26 1.06-9.28 1.06-2.2 1.9-3.94.89-6.86-.89-2.58-2.32-3.27-5-4.35-2-.81-4.76-1.93-6.49-4.83a12.23 12.23 0 0 1 -1.37-7.34c.11-1.92.16-2.88-1.15-4.5-1-1.29-5-1.07-7.14-1-2.56.14-5 .28-7.46-1.07-3.35-1.82-4.45-4.92-5.33-7.42a19.12 19.12 0 0 0 -4.14-7.46 9.53 9.53 0 0 0 -6.36-2.46z"
        ].map((d) => [d, ""]),
        ...[
        "m11.15 147.17c2.17 0 15.49-3.55 17.67-4.89s-.4-8.91-2.07-9.25-15.75 3.73-17.67 4.89-.08 9.28 2.07 9.25z",
        "m8.36 97.94c-1.7-1.74.58-8.44 3.17-8.47s14.95 4.09 16.47 5.53-.27 8.17-3.17 8.47-14.6-3.62-16.47-5.53z",
        "m34.5 67.22c-1.09-2.18 3.14-7.85 5.61-7.09s7.89 4.87 8.79 6.68-2.76 7.69-5.61 7.09-7.59-4.3-8.79-6.68z",
        "m24 196.51c-2.43-.12-5.31-6.58-3.44-8.37s8-4.47 10.13-4.4 5.36 6.17 3.44 8.37-7.5 4.52-10.13 4.4z",
        "m241.72 104.39c-1.64-.17-10.78 1.87-12.52 3s .88 8.66 2.11 9.14 11-2 12.52-3-.47-8.97-2.11-9.14z",
        "m219.86 88.45c-2.43-.09-5.38-6.52-3.52-8.33s13.66-7.32 15.74-7.26 5.57 5.83 3.67 8-13.22 7.68-15.89 7.59z",
        "m250 142c2.06 1.29 1.41 8.34-1.1 9s-15.49-.47-17.27-1.56-1.65-8 1.1-9 15.01.13 17.27 1.56z",
        "m238.12 177.63c1.72 1.72-.52 8.44-3.11 8.49s-8.52-2.18-10-3.64.21-8.17 3.11-8.49 8.11 1.75 10 3.64z"
        ].map((d) => [d, ""]),
        ["m152.16 76c-4.5-3.15-51.77 44.84-50.25 48.77s16.93 3.7 19 6.09-16.74 44.47-13.25 47.2c2.62 2 49.83-44.23 49.13-48.38s-13.36-3.37-16.13-6 14.72-45.41 11.5-47.68z", "ico-accent"]
      ]
    }
  };
  const SVG_NS = "http://www.w3.org/2000/svg";
  // Logo (mêmes tracés que BRAND_SHAPES dans src/views.mjs, contrôlés par test).
  const BRAND = {
    wing: "M12 1.8v5M12 17.2v5M1.8 12h5M17.2 12h5",
    star: "M12 5.2a6.8 6.8 0 1 0 0 13.6a6.8 6.8 0 1 0 0-13.6zM12 7.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6z",
    node: { cx: "19.2", cy: "4.8", r: "1.4" }
  };
  const createBrand = (className) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", className || "brand");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const wing = document.createElementNS(SVG_NS, "path");
    wing.setAttribute("class", "brand-wing");
    wing.setAttribute("d", BRAND.wing);
    const core = document.createElementNS(SVG_NS, "g");
    core.setAttribute("class", "brand-core");
    const star = document.createElementNS(SVG_NS, "path");
    star.setAttribute("class", "brand-lead");
    star.setAttribute("d", BRAND.star);
    star.setAttribute("fill-rule", "evenodd");
    core.append(star);
    const orbit = document.createElementNS(SVG_NS, "g");
    orbit.setAttribute("class", "brand-orbit");
    const node = document.createElementNS(SVG_NS, "circle");
    node.setAttribute("class", "brand-node");
    for (const [key, value] of Object.entries(BRAND.node)) node.setAttribute(key, value);
    orbit.append(node);
    svg.append(wing, core, orbit);
    return svg;
  };
  const ATTRS = {
    viewBox: "0 0 24 24",
    width: "16",
    height: "16",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false"
  };
  const fill = (svg, name) => {
    for (const [key, value] of Object.entries(ATTRS)) svg.setAttribute(key, value);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const solid = filled[name];
    if (solid) {
      svg.setAttribute("viewBox", solid.viewBox);
      svg.setAttribute("stroke", "none");
      for (const [d, cls] of solid.shapes) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", "currentColor");
        path.setAttribute("fill-rule", "evenodd");
        if (cls) path.setAttribute("class", cls);
        svg.append(path);
      }
    } else for (const d of paths[name] || paths.space) {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    svg.dataset.icon = name;
    return svg;
  };
  const create = (name, options) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    const className = typeof options === "string" ? options : options?.className;
    svg.setAttribute("class", className || "ico");
    return fill(svg, name);
  };
  for (const slot of document.querySelectorAll("svg[data-icon]")) fill(slot, slot.dataset.icon);
  window.RedWidowIcons = Object.freeze({ create, createBrand, names: Object.freeze([...Object.keys(paths), ...Object.keys(filled)]) });
})();
