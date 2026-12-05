import { randomBytes } from "node:crypto";
import { type Locale, translateFr } from "@redwidow/messages";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_TOTAL_BYTES,
  MAX_ATTACHMENTS,
} from "./attachments.js";
import { PRODUCT_NAME } from "./brand.js";
import {
  MISSION_TABS,
  type MissionTarget,
  missionSubKey,
  missionSubs,
  missionTabKey,
} from "./mission.js";
import { paletteOf } from "./palette.js";
import { shortcutLabel } from "./shortcuts.js";
import type { StudioScope } from "./studio.js";

/** Échappement des traductions insérées dans les attributs ou les textes statiques. */
const localized = (text: string, locale: Locale): string =>
  translateFr(text, locale).replace(
    /[&<>"]/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );

/** Nonce CSP aléatoire, nouveau à chaque rendu. */
export const makeNonce = (): string => randomBytes(18).toString("base64url");

export interface ChatHtmlOptions {
  palette?: unknown;
  locale?: Locale;
  /** Catalogue de traduction local, chargé avant les scripts de rendu. */
  i18nUri?: string;
  nonce: string;
  /** `webview.cspSource`. */
  cspSource: string;
  /** URI webview de `media/chat.js`, `media/ui.js` (logique pure, chargée avant) et `media/css/chat.css`. */
  scriptUri: string;
  uiUri: string;
  /** Feuille de la page, chargée après la base commune. */
  styleUri: string;
  /** Base commune `css/base.css`, chargée avant la feuille de page ; par défaut à côté de `styleUri`. */
  baseStyleUri?: string;
  /** Catalogue SVG local, chargé avant les scripts de rendu. */
  iconsUri?: string;
  /** Araignée décorative locale ; chargée sous le même nonce que le chat. */
  spiderUri?: string;
  /** Libellé du raccourci d'ouverture d'un terminal (selon la plate-forme), par exemple « Alt+J T ». */
  terminalShortcut?: string;
}

/** Valeurs insérées dans des attributs : jamais de guillemet, chevron ni espace. */
const SAFE = /^[A-Za-z0-9_\-+/=:.%~@]+$/;

/**
 * Icônes au trait (16 px, `currentColor`), en SVG inline : rendu net et centré quel que soit la police,
 * contrairement aux glyphes Unicode. Aucun attribut d'événement, aucune ressource externe.
 */
const ICONS = new Set([
  "loader",
  "link",
  "container",
  "brain",
  "book",
  "shield",
  "history",
  "plus",
  "close",
  "terminal",
  "folder",
  "clip",
  "at",
  "hash",
  "slash",
  "pulse",
  "graph",
  "toile",
  "killchain",
  "stop",
  "send",
  "down",
  "caret",
  "refresh",
  "sparkle",
  "sliders",
  "search",
  "check",
  "bolt",
  "play",
  "chevronRight",
  "copy",
  "download",
  "more",
]);
const icon = (name: string, cls = "ico"): string => {
  if (!ICONS.has(name)) throw new Error(`Pictogramme inconnu : ${name}`);
  return `<svg class="${cls}" data-icon="${name}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"></svg>`;
};

/**
 * Marque RedWidow : viseur vide et satellite.
 * SVG inline avec classes CSS pour les couleurs de marque. Décoratif : `aria-hidden`.
 */
export const BRAND_SHAPES =
  '<path class="brand-wing" d="M12 1.8v5M12 17.2v5M1.8 12h5M17.2 12h5"/><g class="brand-core"><path class="brand-lead" fill-rule="evenodd" d="M12 5.2a6.8 6.8 0 1 0 0 13.6a6.8 6.8 0 1 0 0-13.6zM12 7.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6z"/></g><g class="brand-orbit"><circle class="brand-node" cx="19.2" cy="4.8" r="1.4"/></g>';
const BRAND = `<svg class="brand" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">${BRAND_SHAPES}</svg>`;

/**
 * Page de la webview de chat. CSP stricte : `default-src 'none'`, cinq scripts (fichiers de
 * l'extension) autorisés par nonce, feuille de style de l'extension seulement ; ni script inline
 * ni `eval` ni ressource distante. Les données arrivent par `postMessage`, affichées en `textContent`.
 */
export function chatHtml({
  nonce,
  cspSource,
  scriptUri,
  uiUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  spiderUri = scriptUri.replace(/[^/]+$/, "spider.js"),
  locale = "fr",
  palette,
  terminalShortcut = shortcutLabel("openTerminal"),
}: ChatHtmlOptions): string {
  if (!/^[A-Za-z0-9+ ]{1,24}$/.test(terminalShortcut))
    throw new Error("valeur invalide pour terminalShortcut");
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    uiUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
    spiderUri,
  })) {
    // `cspSource` peut contenir des espaces ou `'self'` selon l'hôte : on en retire seulement les caractères dangereux.
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource} data:`,
    `font-src ${cspSource}`,
  ].join("; ");
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title>${PRODUCT_NAME}</title>
</head>
<body data-palette="${paletteOf(palette)}" data-terminal-shortcut="${terminalShortcut}">
<header id="bar"><span id="title">${BRAND}<span class="brand-heading"><span class="brand-name"><span class="brand-ops">Red</span>Widow</span><span id="context-title" class="context-title" hidden></span></span></span><button id="roe" type="button" class="roe" popovertarget="mode-pop" aria-haspopup="menu" aria-expanded="false" data-i18n-title="Mode de supervision : choisir le mode" title="${localized("Mode de supervision : choisir le mode", locale)}" hidden><span class="roe-gauge" aria-hidden="true"><i></i><i></i><i></i></span><span class="roe-text"><span class="roe-kicker" aria-hidden="true"><span data-i18n="MODE">${localized("MODE", locale)}</span></span><span id="roe-label"><span data-i18n="Supervisé">${localized("Supervisé", locale)}</span></span></span><span id="roe-left" class="roe-left" aria-hidden="true"></span></button><span id="sandbox" class="badge" hidden></span><button id="reset" type="button" class="ghost" data-i18n-title="Nouvelle conversation" title="${localized("Nouvelle conversation", locale)}">${icon("plus")}<span class="btn-text"><span data-i18n="Nouvelle">${localized("Nouvelle", locale)}</span><span class="btn-more"><span data-i18n=" conversation">${localized(" conversation", locale)}</span></span></span></button><button id="more-btn" type="button" class="ghost icon-btn" popovertarget="more-pop" aria-haspopup="menu" aria-expanded="false" data-i18n-title="Plus d&#x27;actions" title="${localized("Plus d'actions", locale)}" data-i18n-aria-label="Plus d&#x27;actions" aria-label="${localized("Plus d'actions", locale)}">${icon("more")}</button></header>
<section id="environment-page" aria-labelledby="environment-title" hidden>
<header class="environment-header">
<button id="environment-back" type="button" class="ghost">${icon("chevronRight")}<span data-i18n="Retour au chat">${localized("Retour au chat", locale)}</span></button>
<h1 id="environment-title">${icon("container")}<span data-i18n="Environnement">${localized("Environnement", locale)}</span></h1>
</header>
<div id="environment-summary" hidden>
<span id="environment-text" role="status"></span>
<button id="environment-action" type="button" class="ghost" hidden></button>
</div>
<section id="environment-graph" aria-labelledby="environment-graph-title">
<h2 id="environment-graph-title" data-i18n="Graphe de l’environnement">${localized("Graphe de l’environnement", locale)}</h2>
<p data-i18n="Observations locales depuis l’ouverture du chat">${localized("Observations locales depuis l’ouverture du chat", locale)}</p>
<ol id="environment-graph-nodes" aria-live="polite"></ol>
<p id="environment-graph-empty" data-i18n="Aucune observation pour le moment">${localized("Aucune observation pour le moment", locale)}</p>
</section>
</section>
<aside id="container-warning" class="container-warning" hidden><span data-i18n="Aucun conteneur lié : l'agent n'a pas de shell">${localized("Aucun conteneur lié : l'agent n'a pas de shell", locale)}</span><button id="link-container" class="ghost" type="button">${icon("link")}<span data-i18n="Lier un conteneur">${localized("Lier un conteneur", locale)}</span></button></aside>
<aside id="container-links" aria-live="polite"></aside>
<section id="history" data-i18n-aria-label="Historique des conversations" aria-label="${localized("Historique des conversations", locale)}" hidden><div class="hist-head"><strong><span data-i18n="Historique">${localized("Historique", locale)}</span></strong><button id="history-clear" type="button" class="ghost"><span data-i18n="Tout effacer">${localized("Tout effacer", locale)}</span></button><button id="history-close" type="button" class="ghost icon-btn" data-i18n-title="Fermer l&#x27;historique (Échap)" title="${localized("Fermer l'historique (Échap)", locale)}" data-i18n-aria-label="Fermer l&#x27;historique" aria-label="${localized("Fermer l'historique", locale)}">${icon("close")}</button></div><ul id="history-list"></ul></section>
<main id="log" tabindex="0" role="log" aria-live="polite" aria-keyshortcuts="ArrowUp ArrowDown End" data-i18n-aria-label="Conversation" aria-label="${localized("Conversation", locale)}">
<div id="thinking" role="status" hidden><svg class="brand thinking-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">${BRAND_SHAPES}</svg><span id="thinking-label"><span data-i18n="Réflexion">${localized("Réflexion", locale)}</span></span><span id="thinking-clock" class="thinking-clock" aria-hidden="true"></span><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
</main>
<div id="timeline-status" role="status" hidden></div>
<div id="no-provider" role="status" hidden><span id="no-provider-text"><span data-i18n="Connecte un fournisseur pour utiliser le chat. Le cockpit, les terminaux et la Kill chain restent accessibles sans IA.">${localized("Connecte un fournisseur pour utiliser le chat. Le cockpit, les terminaux et la Kill chain restent accessibles sans IA.", locale)}</span></span><button id="no-provider-add" type="button" class="primary"><span data-i18n="Ajouter un fournisseur">${localized("Ajouter un fournisseur", locale)}</span></button></div>
<div id="readonly" role="status" hidden><span id="readonly-text"></span><button id="readonly-resume" type="button" class="primary"><span data-i18n="Reprendre">${localized("Reprendre", locale)}</span></button><button id="readonly-close" type="button" class="ghost"><span data-i18n="Fermer">${localized("Fermer", locale)}</span></button></div>
<section id="approvals" data-i18n-aria-label="Autorisations demandées" aria-label="${localized("Autorisations demandées", locale)}"></section>
<form id="form">
<div id="composer">
<input id="attachment-input" type="file" multiple hidden disabled data-count="${MAX_ATTACHMENTS}" data-bytes="${MAX_ATTACHMENT_BYTES}" data-total="${MAX_ATTACHMENT_TOTAL_BYTES}">
<ul id="attachment-list" data-i18n-aria-label="Fichiers joints" aria-label="${localized("Fichiers joints", locale)}" hidden></ul>
<div id="selected-resources" class="selected-resources" aria-live="polite" hidden></div>
<p id="attachment-vision-warning" class="hint" role="status" hidden></p>
<p id="attachment-status" class="hint" role="status" hidden></p>
<textarea id="input" rows="1" data-i18n-aria-label="Votre consigne" aria-label="${localized("Votre consigne", locale)}" data-i18n-placeholder="Écrivez un message…" placeholder="${localized("Écrivez un message…", locale)}" data-i18n-title="Entrée pour envoyer, Maj+Entrée pour une nouvelle ligne" title="${localized("Entrée pour envoyer, Maj+Entrée pour une nouvelle ligne", locale)}"></textarea>
<div id="toolbar">
<button id="composer-menu-btn" type="button" data-i18n-title="Ajouter des options" title="${localized("Ajouter des options", locale)}" class="ghost tool-btn" popovertarget="composer-menu" aria-haspopup="dialog" aria-expanded="false" data-i18n-aria-label="Ajouter des options" aria-label="${localized("Ajouter des options", locale)}">${icon("plus")}</button>
<button id="tools-btn" type="button" data-i18n-title="Outils" title="${localized("Outils", locale)}" class="ghost tool-btn input-action" popovertarget="tools-pop" aria-haspopup="dialog" aria-controls="tools-pop" aria-expanded="false">${icon("folder")}<span class="btn-text" data-i18n="Outils">${localized("Outils", locale)}</span></button>
<button id="cfg-btn" type="button" class="ghost tool-btn input-action" popovertarget="cfg-pop" aria-haspopup="dialog" aria-expanded="false" data-i18n-aria-label="Réglages du chat" aria-label="${localized("Réglages du chat", locale)}" data-i18n-title="Réglages du chat" title="${localized("Réglages du chat", locale)}">${icon("sliders", "ico chip-ico")}<span class="cfg-text"><span data-i18n="Réglages du chat">${localized("Réglages du chat", locale)}</span></span>${icon("caret", "caret")}</button>
<button id="history-btn" type="button" class="ghost tool-btn input-action" aria-expanded="false" aria-controls="history" data-i18n-title="Historique des conversations" title="${localized("Historique des conversations", locale)}">${icon("history")}<span class="btn-text"><span data-i18n="Historique">${localized("Historique", locale)}</span></span></button>
<button id="terminal-btn" type="button" data-i18n-title="Terminal" title="${localized("Terminal", locale)}" class="ghost tool-btn input-action">${icon("terminal")}<span class="btn-text" data-i18n="Terminal">${localized("Terminal", locale)}</span></button>
<span class="spacer"></span>
<span id="ctl-group" hidden><button id="model-chip" type="button" class="chip" aria-controls="model-pop" aria-haspopup="listbox" aria-expanded="false" data-i18n-title="Modèle utilisé pour le message suivant" title="${localized("Modèle utilisé pour le message suivant", locale)}">${icon("sparkle", "ico chip-ico")}<span id="model-chip-label" class="chip-label"><span data-i18n="Modèle par défaut">${localized("Modèle par défaut", locale)}</span></span>${icon("caret", "caret")}<span class="sr-only"><span data-i18n=" (choisir le modèle)">${localized(" (choisir le modèle)", locale)}</span></span></button></span>
<button id="send" type="submit" class="primary" data-i18n-title="Envoyer (Entrée)" title="${localized("Envoyer (Entrée)", locale)}" data-i18n-aria-label="Envoyer" aria-label="${localized("Envoyer", locale)}">${icon("send")}</button>
</div>
</div>

</form>
<div id="tools-pop" class="pop composer-menu" popover="auto" role="dialog" aria-label="${localized("Outils", locale)}">
<button id="environment-btn" type="button" class="ghost composer-action" aria-controls="environment-page">${icon("container")}<span data-i18n="Environnement">${localized("Environnement", locale)}</span></button>
<button id="monitor-btn" type="button" class="ghost composer-action" data-i18n-title="Monitor" title="${localized("Monitor", locale)}" data-i18n-aria-label="Monitor" aria-label="${localized("Monitor", locale)}">${icon("pulse")}<span data-i18n="Monitor">${localized("Monitor", locale)}</span></button>
<button id="killchain-btn" type="button" class="ghost composer-action" data-i18n-title="Kill chain" title="${localized("Kill chain", locale)}" data-i18n-aria-label="Kill chain" aria-label="${localized("Kill chain", locale)}">${icon("graph")}<span data-i18n="Kill chain">${localized("Kill chain", locale)}</span></button>
<button id="toile-btn" type="button" class="ghost composer-action" data-i18n-title="Toile" title="${localized("Toile", locale)}" data-i18n-aria-label="Toile" aria-label="${localized("Toile", locale)}">${icon("toile")}<span data-i18n="Toile">${localized("Toile", locale)}</span></button>
<button id="report-btn" type="button" class="ghost composer-action">${icon("book")}<span data-i18n="Rapport">${localized("Rapport", locale)}</span></button>
<button id="cockpit-btn" type="button" class="ghost composer-action">${icon("container")}<span data-i18n="Cockpit">${localized("Cockpit", locale)}</span></button>
</div>
<div id="composer-menu" class="pop composer-menu" popover="auto" data-i18n-aria-label="Outils et contexte" aria-label="${localized("Outils et contexte", locale)}">
<div id="composer-project-context">
<p class="composer-section" data-i18n="Ajouter">${localized("Ajouter", locale)}</p>
<button id="attach-btn" type="button" disabled class="ghost composer-action" data-i18n-title="Joindre des fichiers texte (10 fichiers, 64 Kio chacun)" title="${localized("Joindre des fichiers texte (10 fichiers, 64 Kio chacun)", locale)}" data-i18n-aria-label="Joindre des fichiers texte" aria-label="${localized("Joindre des fichiers texte", locale)}">${icon("clip")}<span data-i18n="Fichiers">${localized("Fichiers", locale)}</span></button>
<button id="mention-btn" type="button" class="ghost composer-action" data-i18n-title="Citer un conteneur" title="${localized("Citer un conteneur", locale)}" data-i18n-aria-label="Citer un conteneur" aria-label="${localized("Citer un conteneur", locale)}" aria-haspopup="listbox" aria-expanded="false" aria-controls="mention-pop">${icon("at")}<span data-i18n="Citer un conteneur">${localized("Citer un conteneur", locale)}</span></button>
<button id="hash-btn" type="button" class="ghost composer-action" data-i18n-title="Citer un terminal" title="${localized("Citer un terminal", locale)}" data-i18n-aria-label="Citer un terminal" aria-label="${localized("Citer un terminal", locale)}" aria-haspopup="listbox" aria-expanded="false" aria-controls="mention-pop">${icon("hash")}<span data-i18n="Citer un terminal">${localized("Citer un terminal", locale)}</span></button>
</div>
<div id="composer-project-tools">
<button id="research-next" type="button" class="chip research-request" aria-pressed="false" disabled>${icon("search", "ico chip-ico")}<span data-i18n="Rechercher pour ce message">${localized("Rechercher pour ce message", locale)}</span></button>
</div>
</div>
<div id="model-pop" class="pop" popover="auto" aria-labelledby="model-pop-title">
<div class="pop-head"><span id="model-pop-title" class="pop-title">${icon("sparkle", "ico pop-title-ico")}<span data-i18n="Modèle">${localized("Modèle", locale)}</span></span><span class="pop-sub"><span data-i18n="Pour le message suivant">${localized("Pour le message suivant", locale)}</span></span></div>
<p id="models-status" class="tip" role="status" aria-live="polite" hidden></p>
<div class="pop-search">${icon("search", "ico pop-search-ico")}<input id="model-filter" type="text" role="combobox" aria-controls="model-list" aria-expanded="true" aria-autocomplete="list" data-i18n-aria-label="Filtrer les modèles" aria-label="${localized("Filtrer les modèles", locale)}" data-i18n-placeholder="Filtrer les modèles…" placeholder="${localized("Filtrer les modèles…", locale)}" spellcheck="false" autocomplete="off"></div>
<input id="model-input" type="text" data-i18n-aria-label="Référence du modèle" aria-label="${localized("Référence du modèle", locale)}" data-i18n-placeholder="identifiant du modèle" placeholder="${localized("identifiant du modèle", locale)}" data-i18n-title="Liste indisponible : saisissez l&#x27;identifiant du modèle" title="${localized("Liste indisponible : saisissez l'identifiant du modèle", locale)}" spellcheck="false" autocomplete="off" hidden>
<div id="model-list" role="listbox" data-i18n-aria-label="Modèles" aria-label="${localized("Modèles", locale)}"></div>
<div class="pop-foot"><button id="models-connect" type="button" class="ghost" hidden><span data-i18n="Configurer la connexion">${localized("Configurer la connexion", locale)}</span></button><button id="models-refresh" type="button" class="ghost" data-i18n-title="Actualiser la liste des modèles" title="${localized("Actualiser la liste des modèles", locale)}">${icon("refresh")}<span id="models-refresh-label"><span data-i18n="Actualiser la liste">${localized("Actualiser la liste", locale)}</span></span></button></div>
</div>
<div id="mention-pop" class="pop" popover="auto" data-i18n-aria-label="Conteneurs" aria-label="${localized("Conteneurs", locale)}"><div id="mention-list" role="listbox" data-i18n-aria-label="Conteneurs" aria-label="${localized("Conteneurs", locale)}"></div><p id="mention-empty" class="tip" hidden><span data-i18n="Aucun conteneur">${localized("Aucun conteneur", locale)}</span></p></div>
<div id="slash-pop" class="pop" popover="auto" data-i18n-aria-label="Commandes" aria-label="${localized("Commandes", locale)}"><div id="slash-list" role="listbox" data-i18n-aria-label="Commandes" aria-label="${localized("Commandes", locale)}"></div></div>
<div id="mode-pop" class="pop" popover="auto" role="menu" aria-labelledby="mode-pop-title">
<p id="mode-pop-title" class="pop-title"><span data-i18n="Mode de supervision">${localized("Mode de supervision", locale)}</span></p>
<button id="mode-supervised" type="button" class="mode-opt" role="menuitemradio" aria-checked="true"><span class="mode-opt-ico">${icon("shield")}</span><span class="mode-opt-text"><span class="mode-opt-name" data-i18n="Supervisé">${localized("Supervisé", locale)}</span><span class="mode-opt-desc" data-i18n="Chaque action sensible attend votre accord.">${localized("Chaque action sensible attend votre accord.", locale)}</span></span></button>
<button id="mode-learning" type="button" class="mode-opt" role="menuitemradio" aria-checked="false" data-i18n-title="Lecture des cours et explications, sans exécution ni écriture." title="${localized("Lecture des cours et explications, sans exécution ni écriture.", locale)}"><span class="mode-opt-ico">${icon("book")}</span><span class="mode-opt-text"><span class="mode-opt-name" data-i18n="Apprentissage">${localized("Apprentissage", locale)}</span><span class="mode-opt-desc" data-i18n="Lecture des cours et explications, sans exécution ni écriture.">${localized("Lecture des cours et explications, sans exécution ni écriture.", locale)}</span></span></button>
<button id="mode-bypass" type="button" class="mode-opt mode-opt-bypass" role="menuitemradio" aria-checked="false" aria-describedby="mode-bypass-warn"><span class="mode-opt-ico">${icon("play")}</span><span class="mode-opt-text"><span class="mode-opt-name" data-i18n="Bypass">${localized("Bypass", locale)}</span><span id="mode-bypass-warn" class="mode-opt-desc"><span class="warn-line"><span data-i18n="Approuve tout pendant la durée choisie, deny compris : chemins sensibles ou hors projet, accès hôte d&#x27;un conteneur, dangers shell, sans rien mémoriser.">${localized("Approuve tout pendant la durée choisie, deny compris : chemins sensibles ou hors projet, accès hôte d'un conteneur, dangers shell, sans rien mémoriser.", locale)}</span></span> <span class="warn-line"><span data-i18n="Vous en devenez responsable.">${localized("Vous en devenez responsable.", locale)}</span></span></span></span></button>
<p id="mode-state" role="status"></p>
<button id="mode-stop" type="button" class="ghost danger" hidden>${icon("close")}<span data-i18n="Arrêter le Bypass">${localized("Arrêter le Bypass", locale)}</span></button>
</div>
<div id="more-pop" class="pop composer-menu" popover="auto" role="menu" data-i18n-aria-label="Plus d&#x27;actions" aria-label="${localized("Plus d'actions", locale)}">
<button id="export-chat-btn" type="button" class="ghost composer-action" role="menuitem">${icon("download")}<span data-i18n="Exporter le fil">${localized("Exporter le fil", locale)}</span></button>
<button id="sessions-btn" type="button" class="ghost composer-action" role="menuitem">${icon("history")}<span data-i18n="Historique des sessions">${localized("Historique des sessions", locale)}</span></button>
</div>
<div id="bypass-pop" class="pop" popover="auto" role="dialog" aria-label="Bypass">
<p data-i18n="Pendant le Bypass, les actions de l’agent ne vous sont plus demandées ; vous en êtes responsable.">${localized("Pendant le Bypass, les actions de l’agent ne vous sont plus demandées ; vous en êtes responsable.", locale)}</p>
<label><span data-i18n="Heures">${localized("Heures", locale)}</span> <input id="bypass-hours" type="number" min="0" max="48" value="2"></label>
<label><span data-i18n="Minutes">${localized("Minutes", locale)}</span> <input id="bypass-minutes" type="number" min="0" max="59" value="0"></label>
<button id="bypass-unlimited" type="button" class="ghost" aria-pressed="false" data-i18n="Illimité">${localized("Illimité", locale)}</button>
<button id="bypass-activate" type="button" class="primary" data-i18n="Activer">${localized("Activer", locale)}</button>
<p id="bypass-error" role="alert" hidden data-i18n="Choisissez une durée de 1 minute à 48 h.">${localized("Choisissez une durée de 1 minute à 48 h.", locale)}</p></div>
<div id="cfg-pop" class="pop" popover="auto" role="dialog" aria-labelledby="cfg-pop-title">
<div class="pop-head"><span id="cfg-pop-title" class="pop-title">${icon("sliders", "ico pop-title-ico")}<span data-i18n="Réglages du chat">${localized("Réglages du chat", locale)}</span></span><span class="pop-sub sr-only"><span data-i18n="S&#x27;applique au message suivant">${localized("S'applique au message suivant", locale)}</span></span></div>
<section class="cfg-col cfg-model" aria-labelledby="cfg-h-reason"><h3 id="cfg-h-reason" class="sr-only"><span data-i18n="Effort et encadrement">${localized("Effort et encadrement", locale)}</span></h3>

<div class="cfg-provider"><label for="provider"><span data-i18n="Fournisseur">${localized("Fournisseur", locale)}</span></label><select id="provider" aria-describedby="provider-help"><option value="claude">Claude</option><option value="openai">OpenAI (ChatGPT / API)</option><option value="opencode">OpenCode</option></select><button id="provider-connect" type="button" class="link"><span data-i18n="Configurer la connexion">${localized("Configurer la connexion", locale)}</span></button></div>
<p id="provider-help" class="tip" tabindex="0" role="button" aria-expanded="false" data-i18n-title="Afficher tout le texte" title="${localized("Afficher tout le texte", locale)}"><span data-i18n="Configurez vos connexions dans Réglages → Fournisseurs, puis choisissez votre fournisseur ici.">${localized("Configurez vos connexions dans Réglages → Fournisseurs, puis choisissez votre fournisseur ici.", locale)}</span></p>
<div class="effort-card">
<div class="effort-head"><div class="effort-now"><output id="effort-label" for="effort"></output></div><div class="effort-row"><button id="effort-auto" type="button" class="ghost icon-btn" data-i18n-title="Revenir à Auto : le modèle garde son effort par défaut" title="${localized("Revenir à Auto : le modèle garde son effort par défaut", locale)}" data-i18n-aria-label="Revenir à Auto" aria-label="${localized("Revenir à Auto", locale)}">${icon("refresh")}</button></div></div>
<label for="effort" class="sr-only"><span data-i18n="Niveau d&#x27;effort">${localized("Niveau d'effort", locale)}</span></label>
<div id="effort-scale"><div class="effort-notches" aria-hidden="true"></div><input id="effort" type="range" min="0" max="4" step="any" value="2" aria-describedby="effort-tip"><span class="effort-knob" aria-hidden="true"></span></div>
</div>
<p id="effort-tip" class="tip"></p><p id="context-gauge" class="context-gauge" data-level="unknown" role="status" title="${localized("Utilisation du contexte inconnue pour ce fournisseur", locale)}">—</p>
<div class="cfg-provider cfg-supervision"><label for="supervision"><span data-i18n="Encadrement">${localized("Encadrement", locale)}</span></label><select id="supervision" aria-describedby="supervision-tip"><option value="light" data-i18n="Léger" data-i18n-title="Léger : moins de relances du moteur." title="${localized("Léger : moins de relances du moteur.", locale)}">${localized("Léger", locale)}</option><option value="standard" data-i18n="Standard" data-i18n-title="Standard : réglage par défaut." title="${localized("Standard : réglage par défaut.", locale)}">${localized("Standard", locale)}</option><option value="strict" data-i18n="Strict" data-i18n-title="Strict : relances dès le premier signal et point de contrôle toutes les 8 actions, conseillé pour les petits modèles." title="${localized("Strict : relances dès le premier signal et point de contrôle toutes les 8 actions, conseillé pour les petits modèles.", locale)}">${localized("Strict", locale)}</option><option value="relentless" data-i18n="Acharné" data-i18n-title="Acharné : relances automatiques, pas de point de contrôle, conseillé pour les longues missions." title="${localized("Acharné : relances automatiques, pas de point de contrôle, conseillé pour les longues missions.", locale)}">${localized("Acharné", locale)}</option></select></div>
<p id="supervision-tip" class="tip"></p></section>
<section id="cfg-tools" class="cfg-col cfg-tools" aria-labelledby="cfg-h-tools"><h3 id="cfg-h-tools" class="sr-only"><span data-i18n="Outils">${localized("Outils", locale)}</span></h3>
<div id="composer-resources"></div>
<button id="composer-settings" type="button" class="ghost composer-action">${icon("sliders")}<span data-i18n="Configurer les outils et fournisseurs">${localized("Configurer les outils et fournisseurs", locale)}</span></button></section>
</div>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${spiderUri}"></script>
<script nonce="${nonce}" src="${uiUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

export interface CockpitHtmlOptions {
  initialCreate?: boolean;
  palette?: unknown;
  locale?: Locale;
  /** Catalogue de traduction local, chargé avant les scripts de rendu. */
  i18nUri?: string;
  iconsUri?: string;
  nonce: string;
  cspSource: string;
  scriptUri: string;
  /** Feuille de la page (`css/cockpit.css`, `css/program.css`…), chargée après la base commune. */
  styleUri: string;
  /** Base commune `css/base.css`, chargée avant la feuille de page ; par défaut à côté de `styleUri`. */
  baseStyleUri?: string;
}

/** Page de la webview cockpit : même CSP que le chat, un seul script `cockpit.js`. */
export function cockpitHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  locale = "fr",
  palette,
  initialCreate = false,
}: CockpitHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Conteneurs">${localized("Conteneurs", locale)}</title>
</head>
<body class="cockpit" data-palette="${paletteOf(palette)}" data-open-create="${initialCreate === true}">
<header id="bar"><span id="title">${icon("container")}<span data-i18n="Conteneurs">${localized("Conteneurs", locale)}</span></span><button id="refresh" type="button" class="ghost" data-i18n-title="Actualiser" title="${localized("Actualiser", locale)}">${icon("refresh")}<span class="btn-text"><span data-i18n="Actualiser">${localized("Actualiser", locale)}</span></span></button></header>
<main id="main" role="main" aria-live="polite"></main>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/** Page « Fiche programme » : CSP stricte, un seul script `program.js`, aucune donnée de la fiche dans le HTML. */
export function programHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  locale = "fr",
  palette,
}: CockpitHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  const title = localized("Fiche programme", locale);
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Fiche programme">${title}</title>
</head>
<body class="cockpit program" data-palette="${paletteOf(palette)}">
<header id="bar"><span id="title"><span data-i18n="Fiche programme">${title}</span></span><button id="refresh" type="button" class="ghost" data-i18n-title="Actualiser" title="${localized("Actualiser", locale)}">${icon("refresh")}<span class="btn-text"><span data-i18n="Actualiser">${localized("Actualiser", locale)}</span></span></button></header>
<main id="main" role="main" aria-live="polite"></main>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/** Page « Engagement » (red team) : CSP stricte, un seul script `engagement.js`, aucune donnée de l'engagement dans le HTML. */
export function engagementHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  locale = "fr",
  palette,
}: CockpitHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  const title = localized("Engagement", locale);
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Engagement">${title}</title>
</head>
<body class="cockpit engagement" data-palette="${paletteOf(palette)}">
<header id="bar"><span id="title"><span data-i18n="Engagement">${title}</span></span><button id="refresh" type="button" class="ghost" data-i18n-title="Actualiser" title="${localized("Actualiser", locale)}">${icon("refresh")}<span class="btn-text"><span data-i18n="Actualiser">${localized("Actualiser", locale)}</span></span></button></header>
<main id="main" role="main" aria-live="polite"></main>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/** Page « Sessions » : grille des chats ouverts. CSP stricte, un seul script `sessions.js`, aucune donnée dans le HTML. */
export function sessionsHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  locale = "fr",
  palette,
}: CockpitHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  const title = localized("Sessions", locale);
  const toggle = (id: string, label: string, pressed: boolean) =>
    `<button id="${id}" type="button" class="ghost" aria-pressed="${pressed}"><span data-i18n="${label}">${localized(label, locale)}</span></button>`;
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Sessions">${title}</title>
</head>
<body class="sessions" data-palette="${paletteOf(palette)}">
<header id="bar"><span id="title">${icon("pulse")}<span data-i18n="Sessions">${title}</span></span><span id="filters" class="seg" role="group" data-i18n-aria-label="Filtre" aria-label="${localized("Filtre", locale)}">${toggle("filter-all", "Toutes", true)}${toggle("filter-awaiting", "En attente de toi", false)}</span><span id="sizes" class="seg" role="group" data-i18n-aria-label="Taille des tuiles" aria-label="${localized("Taille des tuiles", locale)}">${toggle("size-s", "S", false)}${toggle("size-m", "M", true)}${toggle("size-l", "L", false)}</span></header>
<main id="main" role="main" aria-live="polite"></main>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

export interface StudioHtmlOptions extends CockpitHtmlOptions {
  /** Araignée locale, chargée avant les cartes de palettes. */
  spiderUri?: string;
  /**
   * Périmètre de la page : « settings » (par défaut) avec son menu latéral, ou « mission » (Projet,
   * Comptes de test, Audit) sans menu : la navigation est faite par la barre de la Mission.
   */
  scope?: StudioScope;
}

/** Page des réglages : même CSP, scripts locaux dont `studio.js`. */
export function studioHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  spiderUri = scriptUri.replace(/[^/]+$/, "spider.js"),
  locale = "fr",
  palette,
  scope = "settings",
}: StudioHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
    spiderUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  const mission = scope === "mission";
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Réglages">${localized("Réglages", locale)}</title>
</head>
<body class="studio${mission ? " studio-mission" : ""}" data-palette="${paletteOf(palette)}">
<div class="studio-shell">
${mission ? "" : `<nav id="studio-nav" data-i18n-aria-label="Réglages" aria-label="${localized("Réglages", locale)}"></nav>\n`}<main id="studio-main"></main>
</div>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${spiderUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/** Kill chain plein écran : même script que les réglages, sans navigation latérale. */
export function killchainHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  spiderUri = scriptUri.replace(/[^/]+$/, "spider.js"),
  locale = "fr",
  palette,
}: StudioHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
    spiderUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Graphe">${localized("Graphe", locale)}</title>
</head>
<body class="studio killchain-full" data-palette="${paletteOf(palette)}">
<div class="studio-shell">
<main id="studio-main"></main>
</div>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${spiderUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/** Page « Toile » : activité du moteur en direct. Même CSP et mêmes contrôles que la Kill chain, `toile.js` seul comme script de page. */
export function toileHtml({
  nonce,
  cspSource,
  scriptUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  spiderUri = scriptUri.replace(/[^/]+$/, "spider.js"),
  locale = "fr",
  palette,
}: StudioHtmlOptions): string {
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
    spiderUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title data-i18n="Toile">${localized("Toile", locale)}</title>
</head>
<body class="toile" data-palette="${paletteOf(palette)}">
<header id="toile-bar">
<h1 id="toile-title">${icon("toile")}<span data-i18n="Toile">${localized("Toile", locale)}</span></h1>
<span id="toile-context" class="context-title" hidden></span>
<ul id="toile-counts" class="toile-counts" data-i18n-aria-label="Compteurs d'activité" aria-label="${localized("Compteurs d'activité", locale)}"></ul>
</header>
<main id="toile-main" role="main">
<svg id="toile-svg" class="toile-svg" viewBox="-500 -500 1000 1000" role="img" data-i18n-aria-label="Activité de l'agent sur la Toile" aria-label="${localized("Activité de l'agent sur la Toile", locale)}" focusable="false"></svg>
<p id="toile-empty" class="empty" data-i18n="Aucune activité pour ce chat.">${localized("Aucune activité pour ce chat.", locale)}</p>
<ul id="toile-legend" class="toile-legend" data-i18n-aria-label="Types de cible" aria-label="${localized("Types de cible", locale)}"></ul>
<p id="toile-status" class="sr-only" role="status" aria-live="polite"></p>
</main>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${spiderUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

export type ViewerKind = "monitor" | "watch" | "report";

export interface ViewerHtmlOptions extends CockpitHtmlOptions {
  kind: ViewerKind;
  /** URI webview de `media/ui.js` (extraction des commandes), chargé avant `viewer.js`. */
  uiUri: string;
}

/** En-tête de chaque page : nature de la vue, dite en toutes lettres (clé du catalogue). */
const VIEWER_HEADINGS: Record<ViewerKind, string> = {
  monitor: "Monitor — lecture seule, ce n'est pas un shell",
  watch: "Sortie — lecture seule",
  report: "Rapport — brouillon",
};

const escapeAttr = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Pages en lecture seule (Monitor, Sortie, Rapport) : CSP stricte, `viewer.js` seul, aucune donnée
 * dans le HTML. Aucun composer ni contrôle de chat : une barre d'actions (copier, exporter, suivre
 * la fin, filtrer) et une zone de contenu remplie en `textContent`.
 */
export function viewerHtml({
  kind,
  nonce,
  cspSource,
  scriptUri,
  uiUri,
  styleUri,
  baseStyleUri = styleUri.replace(/[^/]+$/, "base.css"),
  iconsUri = scriptUri.replace(/[^/]+$/, "icons.js"),
  i18nUri = scriptUri.replace(/[^/]+$/, "i18n.js"),
  locale = "fr",
  palette,
}: ViewerHtmlOptions): string {
  if (!Object.hasOwn(VIEWER_HEADINGS, kind)) throw new Error("valeur invalide pour kind");
  for (const [name, value] of Object.entries({
    nonce,
    cspSource,
    scriptUri,
    uiUri,
    styleUri,
    baseStyleUri,
    iconsUri,
    i18nUri,
  })) {
    const ok = name === "cspSource" ? !/["<>]/.test(value) && value !== "" : SAFE.test(value);
    if (!ok) throw new Error(`valeur invalide pour ${name}`);
  }
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${cspSource}`,
    `img-src ${cspSource}`,
    `font-src ${cspSource}`,
  ].join("; ");
  const heading = VIEWER_HEADINGS[kind];
  const label = (key: string): string => `data-i18n="${escapeAttr(key)}">${localized(key, locale)}`;
  const attr = (name: string, key: string): string =>
    `data-i18n-${name}="${escapeAttr(key)}" ${name}="${localized(key, locale)}"`;
  const exportTitle =
    kind === "report" ? "Exporter le brouillon Markdown" : "Enregistrer le contenu en texte";
  return `<!doctype html>
<html lang="${locale === "en" ? "en" : "fr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${baseStyleUri}">
<link rel="stylesheet" href="${styleUri}">
<title ${label(heading)}</title>
</head>
<body class="viewer viewer-${kind}" data-kind="${kind}" data-palette="${paletteOf(palette)}">
<header id="bar"><h1 id="title" class="viewer-heading"><span ${label(heading)}</span></h1><span id="viewer-context" class="context-title" hidden></span>${kind === "report" ? "" : `<span id="viewer-clock" class="mon-clock" ${attr("title", "Temps écoulé depuis le début du tour")} aria-hidden="true"></span>`}</header>
<div id="viewer-actions" role="toolbar" ${attr("aria-label", "Actions de la page")}>
<button id="viewer-copy" type="button" class="ghost" ${attr("title", "Copier tout le contenu visible")}>${icon("copy")}<span class="btn-text"><span ${label("Copier")}</span></span></button>
<button id="viewer-export" type="button" class="ghost" ${attr("title", exportTitle)}>${icon("download")}<span class="btn-text"><span ${label("Exporter")}</span></span></button>
<button id="viewer-follow" type="button" class="ghost" aria-pressed="true"${kind === "report" ? " hidden" : ""} ${attr("title", "Désactiver le suivi de la fin pour défiler librement")}>${icon("down")}<span class="btn-text"><span ${label("Suivre la fin")}</span></span></button>
${kind === "monitor" ? `<select id="viewer-family" aria-label="Famille des outils"><option value="all">Tout</option><option value="shell">Shell</option><option value="web">Web</option></select>` : ""}
<input id="viewer-filter" type="search" autocomplete="off" spellcheck="false" ${attr("placeholder", "Filtrer les lignes…")} ${attr("aria-label", "Filtrer les lignes")}>
<span id="viewer-count" class="mon-count"></span>
<span id="viewer-status" class="sr-only" role="status" aria-live="polite"></span>
</div>
${kind === "monitor" ? `<p id="viewer-warning" class="note" role="status" hidden></p>` : ""}
<div id="viewer-layout"><div id="viewer-strip" class="mon-strip" role="group" ${attr("aria-label", "Frise des commandes")} hidden></div><main id="viewer-main" role="main" tabindex="0" ${attr("aria-label", heading)}><div id="viewer-body"></div><p id="viewer-empty" class="empty" hidden></p></main></div>
<script nonce="${nonce}" src="${i18nUri}"></script>
<script nonce="${nonce}" src="${iconsUri}"></script>
<script nonce="${nonce}" src="${uiUri}"></script>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>
`;
}

/**
 * Barre de navigation de la Mission (deux niveaux), rendue par l'hôte et injectée en tête de chaque
 * page montée. Boutons seulement : `mission-nav.js` n'envoie que `{ type: "missionNav", tab, sub }`,
 * que l'hôte valide contre la liste fermée. L'état actif est posé ici (`aria-current`), pas par script.
 */
export function missionNavHtml(target: MissionTarget, locale: Locale = "fr"): string {
  const button = (tab: string, sub: string | undefined, key: string, current: boolean): string =>
    `<li><button type="button" class="${sub === undefined ? "mission-tab" : "mission-sub"}" data-mission-tab="${tab}"${sub === undefined ? "" : ` data-mission-sub="${sub}"`}${current ? ' aria-current="page"' : ""} data-i18n="${escapeAttr(key)}">${localized(key, locale)}</button></li>`;
  const tabs = MISSION_TABS.map((tab) =>
    button(tab, undefined, missionTabKey(tab), tab === target.tab),
  ).join("");
  const subs = missionSubs(target.tab);
  const second =
    subs.length > 1
      ? `\n<ul class="mission-subs" role="list" data-i18n-aria-label="Sous-onglets de la mission" aria-label="${localized("Sous-onglets de la mission", locale)}">${subs
          .map((sub) => button(target.tab, sub, missionSubKey(sub), sub === target.sub))
          .join("")}</ul>`
      : "";
  return `<nav id="mission-nav" class="mission-nav" data-i18n-aria-label="Navigation de la mission" aria-label="${localized("Navigation de la mission", locale)}">
<ul class="mission-tabs" role="list">${tabs}</ul>${second}
</nav>`;
}

export interface MissionNavInjection {
  target: MissionTarget;
  locale?: Locale;
  /** URI webview de `media/mission-nav.js`. */
  navScriptUri: string;
}

/**
 * Pose la barre Mission dans une page déjà rendue : marque `data-mission-tab` sur `<body>`, la barre
 * en tête, puis `mission-nav.js` juste avant le script de la page (le dernier), sous le même nonce.
 * Aucun style ni script inline ; la CSP de la page n'est pas modifiée.
 */
export function injectMissionNav(
  html: string,
  { target, locale = "fr", navScriptUri }: MissionNavInjection,
): string {
  if (!SAFE.test(navScriptUri)) throw new Error("valeur invalide pour navScriptUri");
  const nonce = /script-src 'nonce-([A-Za-z0-9_\-+/=:.%~@]+)'/.exec(html)?.[1];
  if (nonce === undefined) throw new Error("nonce de page introuvable");
  const body = /<body\b([^>]*)>/.exec(html);
  const last = html.lastIndexOf("<script ");
  if (body === null || last < 0) throw new Error("page sans corps ni script");
  const tag = `<body${body[1]} data-mission-tab="${target.tab}">\n${missionNavHtml(target, locale)}`;
  const script = `<script nonce="${nonce}" src="${navScriptUri}"></script>\n`;
  const head = html.slice(0, body.index) + tag + html.slice(body.index + body[0].length, last);
  return head + script + html.slice(last);
}
