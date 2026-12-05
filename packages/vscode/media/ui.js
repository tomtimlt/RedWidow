// Logique pure de l'interface du chat (aucun accès au DOM) : testée par vitest, chargée avant
// chat.js par un second <script nonce src> (design-chat-ui.md §5). Aucune dépendance.
((root) => {
  const t = (...args) =>
    root.RedWidowI18n?.t(...args) ??
    (typeof args[0] === "string"
      ? args[0]
      : args[0].reduce((out, part, i) => out + part + (args[i + 1] ?? ""), ""));
  const enabled = (options, i) => i >= 0 && i < options.length && !options[i].disabled;

  /** Nom de l'outil d'exec Exegol (miroir de `EXEGOL_EXEC_TOOL`, vérifié par test). */
  const EXEC_TOOL = "mcp__exegol__exec";
  const KALI_PREFIX = "mcp__kali__";
  const MONITOR_MAX_ROWS = 300; // Même fenêtre que ChatState : aucune commande masquée dans une page.

  /** Famille visuelle d'un outil, sans interpréter son entrée ni sa sortie. */
  function toolIcon(tool) {
    if (typeof tool !== "string") return "tool";
    if (
      tool === EXEC_TOOL ||
      tool === "Bash" ||
      tool.startsWith(KALI_PREFIX) ||
      /^mcp__exegol__task_/.test(tool)
    )
      return "terminal";
    if (["Grep", "Glob", "WebSearch"].includes(tool)) return "search";
    if (["Read", "Write", "Edit", "MultiEdit"].includes(tool)) return "file";
    return "tool";
  }

  const ACTION_VERBS = ["read", "search", "write", "execute", "fetch", "delegate", "other"];
  const ACTION_TARGETS = ["file", "command", "host", "query", "agent", "tool"];
  /** Même plafond que `ACTIVITY_VALUE_MAX` du cœur : la webview ne montre jamais plus. */
  const ACTION_VALUE_MAX = 120;
  /** Segments montrés dans le résumé d'un groupe d'outils ; le reste devient « +N ». */
  const SUMMARY_SEGMENTS = 3;

  /** Action portée par un élément d'outil, ramenée aux seules valeurs connues (sinon « autre »). */
  function safeAction(item) {
    const a = item?.action;
    if (
      a &&
      ACTION_VERBS.includes(a.verb) &&
      a.target &&
      ACTION_TARGETS.includes(a.target.kind) &&
      typeof a.target.value === "string"
    )
      return { verb: a.verb, value: a.target.value.slice(0, ACTION_VALUE_MAX) };
    return { verb: "other", value: "" };
  }

  /** « Lit 2 fichiers · appelle shop.local » : appels regroupés par verbe, 3 segments au plus, puis « +N ». */
  function toolGroupSummary(items) {
    const order = [];
    const groups = new Map();
    for (const item of items) {
      const a = safeAction(item);
      let group = groups.get(a.verb);
      if (!group) {
        group = { calls: 0, values: new Set() };
        groups.set(a.verb, group);
        order.push(a.verb);
      }
      group.calls++;
      if (a.value !== "") group.values.add(a.value);
    }
    const segment = (verb) => {
      const { calls, values } = groups.get(verb);
      const [only] = values;
      const targets = values.size || calls;
      switch (verb) {
        case "read":
          return targets === 1 ? t("Lit 1 fichier") : t("Lit {0} fichiers", { 0: targets });
        case "write":
          return targets === 1 ? t("Modifie 1 fichier") : t("Modifie {0} fichiers", { 0: targets });
        case "search":
          return calls === 1 ? t("Fait 1 recherche") : t("Fait {0} recherches", { 0: calls });
        case "execute":
          return calls === 1 ? t("Lance 1 commande") : t("Lance {0} commandes", { 0: calls });
        case "fetch":
          return values.size === 1
            ? t("Appelle {0}", { 0: only })
            : t("Appelle {0} hôtes", { 0: targets });
        case "delegate":
          return values.size === 1
            ? t("Délègue à {0}", { 0: only })
            : t("Délègue à {0} agents", { 0: targets });
        default:
          return values.size === 1
            ? t("Utilise {0}", { 0: only })
            : targets === 1
              ? t("Utilise 1 outil")
              : t("Utilise {0} outils", { 0: targets });
      }
    };
    const texts = order
      .slice(0, SUMMARY_SEGMENTS)
      .map((verb, i) => (i === 0 ? segment(verb) : lowerFirst(segment(verb))));
    if (order.length > SUMMARY_SEGMENTS) texts.push(`+${order.length - SUMMARY_SEGMENTS}`);
    return texts.join(" · ");
  }
  const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

  /** Badge d'une ligne d'historique : « en cours » seulement pour la conversation courante si elle tourne. */
  function historyBadge(entry, running) {
    if (!entry?.current) return null;
    return running ? t("en cours") : t("actuelle");
  }

  /** Éléments de la vue, tolérant à une vue incomplète. */
  const itemsOf = (view) => (view && Array.isArray(view.items) ? view.items : []);

  /** Statut lisible et tonalité d'un appel d'exec, d'après ce que porte la vue. */
  function execState(item) {
    if (item.status === "denied" || item.decision === "deny")
      return { status: t("refusé"), tone: "err" };
    if (item.status === "interrupted")
      return { status: t("interrompu ou état inconnu"), tone: "err" };
    if (item.status === "error") return { status: t("erreur"), tone: "err" };
    if (item.status === "ok" || item.decision === "allow")
      return { status: t("approuvé"), tone: "ok" };
    return { status: t("en attente"), tone: "wait" };
  }

  /** Argument de commande : tel quel, entre guillemets s'il contient un espace ou est vide. */
  const shellArg = (arg) => (/^[^\s"']+$/.test(arg) ? arg : JSON.stringify(arg));

  /**
   * Conteneur et commande. Exec Exegol : argv joint. Autre objet : le JSON stocké sans
   * `container`. Texte non JSON : affiché tel quel, conteneur vide.
   */
  function execCommand(raw) {
    try {
      const v = JSON.parse(raw);
      if (v !== null && typeof v === "object" && !Array.isArray(v)) {
        const container = typeof v.container === "string" ? v.container : "";
        if (Array.isArray(v.argv) && v.argv.every((a) => typeof a === "string")) {
          return { container, command: v.argv.map(shellArg).join(" ") };
        }
        const rest = { ...v };
        delete rest.container;
        return { container, command: JSON.stringify(rest) };
      }
    } catch {
      // Entrée tronquée par le plafond de description : affichée telle quelle.
    }
    return { container: "", command: raw };
  }

  /**
   * Lignes du Monitor : un exec Exegol ou un outil Kali par ligne, les plus récents seulement. Méta limitée à
   * ce que la vue porte (statut ; ni durée ni volumétrie). `pending` : une autorisation attend, à
   * donner dans le chat.
   */
  function toolFamily(tool) {
    if (toolIcon(tool) === "terminal") return "shell";
    if (/^(?:mcp__web__|WebSearch$|WebFetch$)/.test(tool)) return "web";
    return "other";
  }

  function monitorRows(view, family = "all") {
    const pending = new Set(
      view && Array.isArray(view.approvals) ? view.approvals.map((a) => a.toolUseId) : [],
    );
    const rows = itemsOf(view)
      .filter(
        (it) => it && it.kind === "tool" && (family === "all" || toolFamily(it.tool) === family),
      )
      .map((it) => {
        const raw = typeof it.input === "string" ? it.input : "";
        const { container, command: shellCommand } = execCommand(raw);
        let command = shellCommand;
        let failed = false;
        try {
          const input = JSON.parse(raw);
          if (/http_request$/.test(it.tool)) {
            let result = {};
            try {
              result = JSON.parse(it.output ?? "{}");
            } catch {}
            command = `${input.method ?? "GET"} ${input.url ?? ""}`;
            if (result.status !== undefined) command += ` → ${result.status}`;
            if (typeof result.body === "string")
              command += ` (${result.bytes ?? new TextEncoder().encode(result.body).length} octets)`;
            failed =
              result.status >= 400 ||
              /program\.(?:paced|halted)|web\.timeout|pace\.edgeBanSuspected/.test(it.output ?? "");
          } else if (toolFamily(it.tool) === "web")
            command = input.url ?? input.query ?? shellCommand;
          else if (/read_output$|mcp__projectfiles__/.test(it.tool))
            command =
              [input.path ?? input.file ?? input.filePath, input.pattern ?? input.query]
                .filter(Boolean)
                .join(" · ") || shellCommand;
        } catch {}

        return {
          id: it.id,
          family: toolFamily(it.tool),
          toolUseId: typeof it.toolUseId === "string" ? it.toolUseId : "",
          container,
          command,
          output: typeof it.output === "string" ? it.output : "",
          truncated: it.truncated === true,
          pending: pending.has(it.toolUseId),
          running: it.status === "pending" && it.decision !== "deny",
          ...execState(it),
          ...(failed && { status: t("erreur"), tone: "err" }),
        };
      });
    return rows.slice(-MONITOR_MAX_ROWS);
  }

  /**
   * Navigation clavier d'une listbox. `state.active` : indice actif (-1 = aucun) ; `options` :
   * `[{ disabled? }]`. Les options désactivées sont sautées, la navigation boucle ; liste vide ou
   * entièrement désactivée : `active = -1`. Les autres touches laissent l'état inchangé.
   */
  function listboxKey(state, key, options) {
    let first = -1;
    let last = -1;
    for (let i = 0; i < options.length; i++) {
      if (options[i].disabled) continue;
      if (first === -1) first = i;
      last = i;
    }
    if (first === -1) return { active: -1 };
    const cur = enabled(options, state.active) ? state.active : -1;
    if (key === "Home") return { active: first };
    if (key === "End") return { active: last };
    if (key === "ArrowDown" || key === "ArrowUp") {
      const step = key === "ArrowDown" ? 1 : -1;
      let i = cur === -1 ? (step === 1 ? -1 : options.length) : cur;
      for (let n = 0; n < options.length; n++) {
        i = (i + step + options.length) % options.length;
        if (enabled(options, i)) return { active: i };
      }
    }
    return { active: cur };
  }

  /** Filtre par sous-chaîne insensible à la casse (jamais de RegExp construite depuis la saisie). */
  function filterModels(models, query) {
    const q = String(query ?? "")
      .trim()
      .toLowerCase();
    if (q === "") return models.slice();
    return models.filter((m) =>
      [m.label, m.value, m.description, m.providerLabel, m.free ? "gratuit free" : ""].some(
        (s) => typeof s === "string" && s.toLowerCase().includes(q),
      ),
    );
  }

  /** Origine = préfixe runtime de l’identifiant, jamais déduite du nom commercial. */
  function groupModels(models, fallbackProvider) {
    const names = new Map([
      ["openai", "OpenAI"],
      ["opencode", "OpenCode"],
      ["anthropic", "Anthropic"],
      ["claude", "Claude"],
      ["google", "Google"],
      ["openrouter", "OpenRouter"],
    ]);
    const groups = new Map();
    for (const model of models) {
      const source = model.value === null ? "" : model.value.split("/")[0];
      const provider = model.value?.includes("/") ? source : fallbackProvider;
      const key = model.value === null ? "" : provider;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({
        ...model,
        group: key,
        providerLabel: model.value === null ? t("Par défaut") : (names.get(provider) ?? provider),
        // Ce badge reprend uniquement une indication explicite du catalogue.
        free:
          model.value !== null &&
          (/\bfree\s*$/i.test(model.label) ||
            /:free$/i.test(model.value) ||
            /-free$/i.test(model.value)),
      });
    }
    return [...groups.values()].flat();
  }

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  /**
   * Placement d'un popover ancré. `anchor` : `{ left, top, bottom }`, `size` : `{ width, height }`
   * naturels, `viewport` : `{ width, height }`. Au-dessus par défaut, dessous si la place manque,
   * sinon du côté le plus spacieux (défilement interne via `maxHeight`). Jamais hors de l'écran.
   */
  function placePopover(anchor, size, viewport, margin = 8, gap = 6) {
    const width = Math.max(0, Math.min(size.width, viewport.width - 2 * margin));
    const above = Math.max(0, anchor.top - gap - margin);
    const below = Math.max(0, viewport.height - anchor.bottom - gap - margin);
    const side =
      size.height <= above
        ? "above"
        : size.height <= below
          ? "below"
          : above >= below
            ? "above"
            : "below";
    const room = side === "above" ? above : below;
    const used = Math.min(size.height, room);
    const x = clamp(anchor.left, margin, Math.max(margin, viewport.width - margin - width));
    const y = side === "above" ? anchor.top - gap - used : anchor.bottom + gap;
    return { x: Math.round(x), y: Math.round(y), side, maxHeight: Math.floor(room), width };
  }

  /** Remplissage (0-100) du curseur d'effort pour le cran `index` sur `count`. */
  function effortPct(index, count) {
    if (!(count > 1) || !(index > 0)) return 0;
    return Math.round((Math.min(index, count - 1) / (count - 1)) * 100);
  }

  /** Cran à focaliser pour un piège de focus (Tab / Maj+Tab cyclent). `current` : -1 si hors liste. */
  function tabTarget(count, current, shift) {
    if (count <= 0) return -1;
    if (current < 0) return shift ? count - 1 : 0;
    return (current + (shift ? -1 : 1) + count) % count;
  }

  /**
   * Classes de `body` pilotant les effets : `running` (un tour est en cours), `waiting` (carte
   * d'approbation en attente : tout est figé), `paused` (vue cachée), `readonly`, `reduce-motion`.
   */
  function bodyClasses(view, env) {
    const out = [];
    const readonly = !!view.readonly;
    const running = !!view.busy && !readonly;
    if (running) out.push("running");
    if (running && view.approvals.length > 0) out.push("waiting");
    if (env.hidden) out.push("paused");
    if (readonly) out.push("readonly");
    if (env.reducedMotion) out.push("reduce-motion");
    return out;
  }

  /** Libellé de l'indicateur « thinking » (texte brut, inséré par textContent). */
  function activityLabel(view) {
    if (!view.busy) return "";
    if (view.approvals.length > 0) return t("En attente de votre accord");
    if (view.retry) return t("Fournisseur indisponible · nouvelle tentative en attente");
    for (let i = view.items.length - 1; i >= 0; i--) {
      const it = view.items[i];
      if (it.kind === "tool" && it.status === "pending") return t`Outil : ${it.label}`;
    }
    return t("Réflexion");
  }

  const isFiniteNumber = (v) => typeof v === "number" && Number.isFinite(v);

  /**
   * État effectif d'un message `bypass` (échec fermé) : « on » avec échéance finie ou mode illimité explicite ;
   * « pending » si demandé mais non effectif ; « off » sinon, y compris pour un message mal formé.
   */
  function bypassEffective(push) {
    if (push === null || typeof push !== "object" || push.type !== "bypass") return "off";
    if (typeof push.on !== "boolean" || typeof push.armed !== "boolean") return "off";
    if (push.on)
      return isFiniteNumber(push.expiresAt) || (push.unlimited === true && push.expiresAt === null)
        ? "on"
        : "off";
    return push.armed ? "pending" : "off";
  }

  /** Reste affiché : arrondi à la minute supérieure, comme `formatRemaining` de l'hôte. */
  function remainingText(ms) {
    const minutes = Math.max(0, Math.ceil(ms / 60_000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours > 0 ? `${hours} h ${String(rest).padStart(2, "0")}` : `${rest} min`;
  }

  /**
   * Vue du Bypass, fonction pure. `push` : dernier message `bypass` reçu ; `previous` : le précédent
   * (ou null) ; `userOff` : l'utilisateur a demandé off ou `reset` depuis le message précédent ;
   * `now` : epoch ms (aucun minuteur, le reste est recalculé à chaque appel).
   * Passage à « off » sans `userOff` : « dropped » depuis « pending », « ended » depuis « on ».
   */
  function bypassView(push, previous, userOff, now) {
    const effective = bypassEffective(push);
    const before = bypassEffective(previous);
    let state =
      effective === "on" && push.expiresAt !== null && push.expiresAt <= now ? "ended" : effective;
    if (effective === "off" && !userOff && before !== "off") {
      state = before === "on" ? "ended" : "dropped";
    }
    let text = "";
    let until = null;
    let badge = null;
    if (state === "pending") {
      text = t("En attente : actif dès que l'agent le confirme.");
    } else if (state === "on") {
      until =
        push.unlimited === true
          ? "∞"
          : new Date(push.expiresAt).toLocaleTimeString(
              root.RedWidowI18n?.getLocale() === "en" ? "en-GB" : "fr-FR",
              {
                hour: "2-digit",
                minute: "2-digit",
              },
            );
      text =
        push.unlimited === true
          ? t("∞ illimité")
          : t`Actif jusqu'à ${until} (reste ${remainingText(push.expiresAt - now)}). Échéance fixée par le moteur.`;
      badge = { word: "BYPASS", time: until };
    } else if (state === "dropped") {
      text = t("Bypass désactivé avant confirmation.");
    } else if (state === "ended") {
      text = t("Bypass terminé.");
    }
    return { checked: state === "on" || state === "pending", state, text, badge, until };
  }

  /**
   * Rappel des consignes déjà envoyées. `index` -1 = brouillon (`draft`).
   * Haut seulement sur la première ligne, Bas seulement sur la dernière.
   * `null` : la touche déplace le curseur, l'historique ne change pas.
   */
  function inputRecall(state, key, cursor) {
    if (key !== "up" && key !== "down") return null;
    if (!cursor || typeof cursor.line !== "number" || typeof cursor.lines !== "number") return null;
    if (key === "up" && cursor.line !== 0) return null;
    if (key === "down" && cursor.line !== cursor.lines - 1) return null;
    const entries = Array.isArray(state.entries) ? state.entries : [];
    const index = Number.isInteger(state.index) ? state.index : -1;
    const draft = typeof state.draft === "string" ? state.draft : "";
    const current = typeof state.current === "string" ? state.current : "";
    const n = entries.length;
    if (key === "up") {
      if (n === 0) return null;
      if (index >= n - 1) return { index, draft, value: entries[0] };
      const next = index + 1;
      return {
        index: next,
        draft: index === -1 ? current : draft,
        value: entries[n - 1 - next],
      };
    }
    if (index < 0) return null;
    if (index === 0) return { index: -1, draft, value: draft };
    const next = index - 1;
    return { index: next, draft, value: entries[n - 1 - next] };
  }

  /**
   * Aligne l'historique local sur les consignes de la vue.
   * Garde une consigne envoyée pas encore renvoyée par la vue ; une vue vide ou différente remplace.
   */
  function syncRecallEntries(local, viewUsers) {
    const mine = Array.isArray(local) ? local : [];
    const theirs = Array.isArray(viewUsers) ? viewUsers : [];
    if (theirs.length === 0) return [];
    if (theirs.length >= mine.length && mine.every((text, i) => text === theirs[i]))
      return theirs.slice();
    if (mine.length === theirs.length + 1 && theirs.every((text, i) => text === mine[i]))
      return mine.slice();
    return theirs.slice();
  }

  /** Mention en cours de saisie : `@` collé au curseur. `null` sinon. */
  function mentionSpan(value, cursor) {
    // Les chemins de fichiers (`@src/a.ts`) sont admis, pas les espaces.
    return sigilSpan(value, cursor, "@", "A-Za-z0-9_.\\\\/-");
  }

  /** Citation de terminal en cours de saisie : `#` collé au curseur. `null` sinon. */
  function hashSpan(value, cursor) {
    return sigilSpan(value, cursor, "#");
  }

  function sigilSpan(value, cursor, sigil, chars = "A-Za-z0-9_.-") {
    const text = String(value ?? "");
    const pos = Math.max(0, Math.min(text.length, Number(cursor) || 0));
    const upto = text.slice(0, pos);
    const match = new RegExp(`(?:^|[\\s(])\\${sigil}([${chars}]*)$`).exec(upto);
    if (!match) return null;
    return { query: match[1], start: upto.lastIndexOf(sigil) };
  }

  /** Liste hôte → entrées affichables. Nom court seulement, état connu. */
  function safeContainers(items) {
    if (!Array.isArray(items)) return [];
    const out = [];
    for (const it of items) {
      if (!it || typeof it.name !== "string") continue;
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(it.name)) continue;
      if (it.state !== "running" && it.state !== "stopped") continue;
      out.push({ name: it.name, state: it.state });
    }
    return out;
  }

  const TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

  /** Commande « / » en cours de saisie : le texte entier est `/` suivi de lettres. Sinon `null`. */
  function slashQuery(text) {
    const m = /^\/([A-Za-z]*)$/.exec(typeof text === "string" ? text : "");
    return m ? m[1].toLowerCase() : null;
  }

  /** Registre reçu de l'hôte, ramené à la forme attendue (id, libellé « /id » et description bornés). */
  function safeSlashRegistry(items) {
    if (!Array.isArray(items)) return [];
    const out = [];
    for (const it of items.slice(0, 40)) {
      if (!it || typeof it.id !== "string" || !/^[a-z]{1,20}$/.test(it.id)) continue;
      if (it.label !== `/${it.id}`) continue;
      if (typeof it.description !== "string" || it.description.length > 100) continue;
      out.push({ id: it.id, label: it.label, description: it.description });
    }
    return out;
  }

  /** Filtre à la frappe : identifiants qui commencent par la requête d'abord, puis ceux qui la contiennent. */
  function filterSlash(entries, query, describe = (text) => text) {
    const q = String(query ?? "").toLowerCase();
    if (q === "") return [...entries];
    const starts = entries.filter((e) => e.id.startsWith(q));
    const rest = entries.filter(
      (e) =>
        !e.id.startsWith(q) &&
        (e.id.includes(q) || describe(e.description).toLowerCase().includes(q)),
    );
    return [...starts, ...rest];
  }

  /** Jeton court (nom de conteneur, de terminal) : seul ce motif est affiché ou inséré dans un prompt. */
  function safeToken(value) {
    return typeof value === "string" && TOKEN.test(value);
  }

  /** Terminaux proposés par l'hôte. Deux shells du même conteneur restent deux lignes. */
  function safeTerminals(items) {
    if (!Array.isArray(items)) return [];
    const out = [];
    for (const it of items) {
      if (!it || typeof it.token !== "string" || !TOKEN.test(it.token)) continue;
      const label = typeof it.label === "string" && TOKEN.test(it.label) ? it.label : it.token;
      const hint =
        typeof it.hint === "string" ? it.hint.replace(/\s+/g, " ").trim().slice(0, 80) : "";
      out.push({ token: it.token, label, hint });
    }
    return out;
  }

  /** Terminaux dont le jeton, le libellé ou la commande contient la saisie. */
  function filterTerminals(items, query) {
    const q = String(query ?? "").toLowerCase();
    if (!Array.isArray(items)) return [];
    return items.filter((it) => {
      if (!it || typeof it.token !== "string") return false;
      const blob = `${it.token} ${it.label ?? ""} ${it.hint ?? ""}`.toLowerCase();
      return blob.includes(q);
    });
  }

  /** Conteneurs dont le nom court contient la saisie, dans l'ordre reçu. */
  function filterContainers(items, query) {
    const q = String(query ?? "").toLowerCase();
    if (!Array.isArray(items)) return [];
    return items.filter(
      (it) => it && typeof it.name === "string" && it.name.toLowerCase().includes(q),
    );
  }

  /**
   * Jetons en notation courte : `850`, `42 k` (arrondi au millier), `1,2 M` (millions, une décimale,
   * virgule en français, point sinon ; `1 M` si entier). Jamais de chiffre inventé.
   */
  function formatTokens(n) {
    const v = Math.max(0, Math.round(Number(n) || 0));
    if (v < 999_500) return v < 1000 ? String(v) : `${Math.round(v / 1000)} k`;
    const millions = Math.round(v / 100_000) / 10;
    const text = Number.isInteger(millions) ? String(millions) : millions.toFixed(1);
    const fr = String(root.RedWidowI18n?.getLocale?.() ?? "fr").startsWith("fr");
    return `${fr ? text.replace(".", ",") : text} M`;
  }

  /**
   * Jauge de contexte sous le composer. `context` vient de `view().context` : absent = inconnu.
   * Fenêtre inconnue : pas de pourcentage. Au-delà de 80 % : niveau `warn`.
   */
  function contextGauge(context) {
    const used = context ? Number(context.usedTokens) : Number.NaN;
    if (!Number.isFinite(used) || used < 0)
      return {
        level: "unknown",
        text: "—",
        title: t("Utilisation du contexte inconnue pour ce fournisseur"),
      };
    const windowTokens = Number(context.windowTokens);
    if (!Number.isFinite(windowTokens) || windowTokens <= 0)
      return { level: "ok", text: t`${formatTokens(used)} utilisés`, title: "" };
    const ratio = used / windowTokens;
    const pct = Math.round(ratio * 100);
    return {
      level: ratio > 0.8 ? "warn" : "ok",
      text: t`${formatTokens(used)} / ${formatTokens(windowTokens)} (${pct} %)`,
      title: "",
    };
  }

  /** Réponse de l'hôte au menu `@` : tout est revalidé ; le rendu se fait par textContent. */
  function safeMentionResults(message) {
    const files = [];
    if (message && Array.isArray(message.files))
      for (const f of message.files.slice(0, 20)) {
        if (!f || typeof f.path !== "string" || typeof f.label !== "string") continue;
        if (f.path.length > 1024 || f.label.length > 300) continue;
        files.push({ path: f.path, label: f.label });
      }
    const special = (value) =>
      value && value.available === true
        ? { available: true }
        : { available: false, why: value && value.why === "no-project" ? "no-project" : "empty" };
    return {
      query: message && typeof message.query === "string" ? message.query : "",
      files,
      killchain: special(message && message.killchain),
      sortie: special(message && message.sortie),
    };
  }

  const api = {
    formatTokens,
    contextGauge,
    safeMentionResults,
    EXEC_TOOL,
    toolIcon,
    bypassView,
    historyBadge,
    monitorRows,
    listboxKey,
    filterModels,
    groupModels,
    placePopover,
    effortPct,
    tabTarget,
    bodyClasses,
    activityLabel,
    inputRecall,
    syncRecallEntries,
    mentionSpan,
    hashSpan,
    filterContainers,
    safeContainers,
    safeToken,
    slashQuery,
    safeSlashRegistry,
    filterSlash,
    toolGroupSummary,
    filterTerminals,
    safeTerminals,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RedWidowUI = api;
})(globalThis);
