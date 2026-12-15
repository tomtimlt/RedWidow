/*
 * Compatibilité VS Code → navigateur (ADR 0054). Chargé avant le script de la vue, avec le même
 * nonce. Fournit `acquireVsCodeApi()` : `postMessage` passe par WebSocket, l'état par
 * `sessionStorage`. Les messages du serveur redeviennent des événements `message` de `window`.
 * Affiche aussi les dialogues demandés par l'hôte ; tout texte venu du serveur passe par
 * `textContent`, jamais par `innerHTML`.
 */
(() => {
  const view = document.currentScript?.dataset.view ?? "";
  const MAX_QUEUE = 200;
  const stateKey = `redwidow:state:${view}`;
  let api;
  let ws;
  let attempts = 0;
  let closedForGood = false;
  const queue = [];

  // ---- Pont WebSocket ----------------------------------------------------------------------
  const rawSend = (frame) => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(frame);
    else {
      if (queue.length >= MAX_QUEUE) queue.shift();
      queue.push(frame);
    }
  };
  const send = (msg) => rawSend(JSON.stringify({ view, msg }));

  const sessionLost = async () => {
    try {
      const res = await fetch("/", { credentials: "same-origin", redirect: "manual" });
      if (res.type === "opaqueredirect" || res.status === 401) location.assign("/login");
    } catch {
      // Serveur injoignable : on réessaiera.
    }
  };

  const connect = () => {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${scheme}://${location.host}/ws?view=${encodeURIComponent(view)}`);
    ws.addEventListener("open", () => {
      attempts = 0;
      while (queue.length > 0 && ws.readyState === WebSocket.OPEN) ws.send(queue.shift());
    });
    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      let frame;
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!frame || typeof frame !== "object" || frame.view !== view) return;
      handleServerMessage(frame.msg);
    });
    ws.addEventListener("close", (event) => {
      if (event.code === 4401) return location.assign("/login");
      if (closedForGood) return;
      attempts += 1;
      if (attempts >= 3) void sessionLost();
      setTimeout(connect, Math.min(10_000, 500 * 2 ** Math.min(attempts, 5)));
    });
  };

  const handleServerMessage = (msg) => {
    const type = msg && typeof msg === "object" ? msg.type : undefined;
    if (type === "rw.dialog") return showDialog(msg);
    if (type === "rw.dialogCancel") return closeDialog(String(msg.id), false);
    if (type === "rw.openExternal") {
      try {
        const url = new URL(String(msg.url));
        if (["http:", "https:", "mailto:"].includes(url.protocol))
          window.open(url.href, "_blank", "noopener,noreferrer");
      } catch {
        // Adresse invalide : ignorée.
      }
      return;
    }
    if (type === "rw.copyText") return copyText(msg.text);
    window.dispatchEvent(new MessageEvent("message", { data: msg }));
  };

  // Copie dans le presse-papier (« Copier la commande » du cockpit) : texte borné, jamais interprété.
  const copyText = (value) => {
    if (typeof value !== "string" || value === "" || value.length > 1024) return;
    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        // Copie refusée par le navigateur.
      }
      area.remove();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).catch(fallback);
    else fallback();
  };

  window.addEventListener("pagehide", () => {
    closedForGood = true;
  });

  // ---- API VS Code -------------------------------------------------------------------------
  window.acquireVsCodeApi = () => {
    if (api) return api;
    api = {
      postMessage: (msg) => send(msg),
      getState: () => {
        try {
          const text = sessionStorage.getItem(stateKey);
          return text === null ? undefined : JSON.parse(text);
        } catch {
          return undefined;
        }
      },
      setState: (state) => {
        try {
          sessionStorage.setItem(stateKey, JSON.stringify(state));
        } catch {
          // Stockage plein ou refusé : l'état n'est simplement pas conservé.
        }
        return state;
      },
    };
    return Object.freeze(api);
  };

  document.addEventListener("DOMContentLoaded", () => document.body.classList.add("vscode-dark"));

  // ---- Dialogues ---------------------------------------------------------------------------
  const open = new Map(); // id -> { backdrop, previous }
  const text = (value, max = 4000) => (typeof value === "string" ? value.slice(0, max) : "");
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };

  const closeDialog = (id, answer, value) => {
    const entry = open.get(id);
    if (!entry) return;
    open.delete(id);
    entry.backdrop.remove();
    entry.previous?.focus?.();
    if (answer) send({ type: "rw.dialogResult", id, value: value ?? null });
  };

  function showDialog(d) {
    const id = text(d.id, 64);
    if (!id || open.has(id)) return;
    const backdrop = el("div", "rw-backdrop");
    const modal = el("div", "rw-modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const heading = el("h2", undefined, text(d.title, 200) || "RedWidow");
    heading.id = `rw-dialog-${id}`;
    modal.setAttribute("aria-labelledby", heading.id);
    modal.append(heading);
    const answer = (value) => closeDialog(id, true, value);
    const cancel = () => answer(null);
    const actions = el("div", "rw-actions");
    const button = (label, onClick, secondary) => {
      const b = el("button", secondary ? "rw-secondary" : "", label);
      b.type = "button";
      b.addEventListener("click", onClick);
      return b;
    };
    let focus;

    switch (d.kind) {
      case "confirm": {
        modal.append(el("p", undefined, text(d.message)));
        if (d.detail) modal.append(el("p", "rw-detail", text(d.detail)));
        const ok = button(text(d.confirmLabel, 80) || "Confirmer", () => answer(true));
        actions.append(
          button(text(d.cancelLabel, 80) || "Annuler", () => answer(false), true),
          ok,
        );
        focus = ok;
        break;
      }
      case "message": {
        modal.append(el("p", undefined, text(d.message)));
        const items = Array.isArray(d.actions) ? d.actions.slice(0, 8) : [];
        items.forEach((label, i) => {
          const b = button(text(label, 80), () => answer(i));
          actions.append(b);
          focus ??= b;
        });
        const close = button("Fermer", cancel, true);
        actions.append(close);
        focus ??= close;
        break;
      }
      case "quickPick": {
        if (d.placeHolder) modal.append(el("p", "rw-detail", text(d.placeHolder)));
        const list = el("div", "rw-list");
        (Array.isArray(d.items) ? d.items.slice(0, 200) : []).forEach((item, i) => {
          const parts = [text(item?.label, 200), text(item?.description, 200)].filter(Boolean);
          const b = button(parts.join(" — "), () => answer(i));
          if (item?.detail) b.title = text(item.detail, 500);
          list.append(b);
          focus ??= b;
        });
        modal.append(list);
        actions.append(button("Annuler", cancel, true));
        break;
      }
      case "inputBox":
      case "pickPath": {
        const isPath = d.kind === "pickPath";
        const prompt = isPath
          ? `Chemin absolu sur le serveur (${d.canSelectFolders && !d.canSelectFiles ? "dossier" : d.canSelectFolders ? "fichier ou dossier" : "fichier"})`
          : text(d.prompt);
        if (prompt) modal.append(el("p", undefined, prompt));
        const input = el("input");
        input.type = d.password ? "password" : "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = text(isPath ? d.defaultPath : d.value, 4096);
        input.placeholder = text(d.placeHolder, 200);
        input.addEventListener("keydown", (event) => {
          if (event.key !== "Enter") return;
          // Sans cela, la touche Entrée active le bouton qui reprend le focus à la fermeture.
          event.preventDefault();
          answer(input.value);
        });
        modal.append(input);
        actions.append(
          button("Annuler", cancel, true),
          button("OK", () => answer(input.value)),
        );
        focus = input;
        break;
      }
      default:
        return;
    }

    modal.append(actions);
    backdrop.append(modal);
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        cancel();
      }
    });
    const previous = document.activeElement;
    open.set(id, { backdrop, previous });
    document.body.append(backdrop);
    const target = focus ?? modal.querySelector("button");
    target?.focus();
    // Cadre masqué dans la coquille : on la prévient (rien d'autre que le nom de la vue), puis on reprend le focus.
    if (window.parent !== window) {
      window.parent.postMessage({ type: "rw.attention", view }, location.origin);
      setTimeout(() => target?.focus(), 50);
    }
  }

  connect();
})();
