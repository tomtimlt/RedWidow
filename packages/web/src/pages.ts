import {
  AVAILABLE_VIEWS,
  DEFAULT_VIEW,
  isAvailableView,
  MENU_GROUPS,
  VIEW_LABELS,
  type ViewName,
} from "./views.js";

export const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

const page = (title: string, body: string): string => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/static/theme.css">
<title>${escapeHtml(title)} · RedWidow</title>
</head>
<body class="rw-page">
${body}
</body>
</html>
`;

const flash = (message: string | undefined): string =>
  message ? `<p class="rw-error" role="alert">${escapeHtml(message)}</p>` : "";

export const setupPage = (message?: string): string =>
  page(
    "Configuration",
    `<main class="rw-card">
<h1>Configuration initiale</h1>
<p>Collez le jeton de configuration affiché dans les journaux du serveur (« Setup token »), puis choisissez un mot de passe d'au moins 12 caractères.</p>
${flash(message)}
<form method="post" action="/setup" autocomplete="off">
<label>Jeton de configuration<input name="token" type="password" required autocomplete="off" spellcheck="false"></label>
<label>Mot de passe<input name="password" type="password" required minlength="12" autocomplete="new-password"></label>
<label>Confirmation<input name="confirm" type="password" required minlength="12" autocomplete="new-password"></label>
<button type="submit">Créer le compte</button>
</form>
</main>`,
  );

export const loginPage = (message?: string): string =>
  page(
    "Connexion",
    `<main class="rw-card">
<h1>Connexion</h1>
${flash(message)}
<form method="post" action="/login">
<label>Mot de passe<input name="password" type="password" required autocomplete="current-password" autofocus></label>
<button type="submit">Se connecter</button>
</form>
</main>`,
  );

const menuItem = (view: ViewName): string =>
  `<li><a href="#${view}" data-view="${view}">${escapeHtml(VIEW_LABELS[view])}</a></li>`;

/** Groupes du menu limités aux vues disponibles ; un groupe sans entrée disparaît (titre compris). */
export const visibleMenuGroups = (): { label: string; views: ViewName[] }[] =>
  MENU_GROUPS.map((g) => ({ label: g.label, views: g.views.filter(isAvailableView) })).filter(
    (g) => g.views.length > 0,
  );

/**
 * Coquille : menu latéral et zone de contenu où `/static/shell.js` charge les vues dans des cadres.
 * Le script reçoit son nonce ; la liste des vues disponibles est portée par `data-views` (pas de script en ligne).
 */
export const shellPage = (nonce: string): string => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/static/theme.css">
<title>RedWidow</title>
</head>
<body class="rw-shell">
<a class="rw-skip" href="#rw-content">Aller au contenu</a>
<div id="rw-shell" class="rw-layout" data-views="${AVAILABLE_VIEWS.join(" ")}" data-default="${DEFAULT_VIEW}">
<header class="rw-topbar">
<button type="button" id="rw-menu-toggle" aria-expanded="false" aria-controls="rw-nav">Menu</button>
<span class="rw-brand">RedWidow</span>
</header>
<nav id="rw-nav" class="rw-nav" aria-label="Vues">
<p class="rw-brand">RedWidow</p>
${visibleMenuGroups()
  .map((g) => `<h2>${escapeHtml(g.label)}</h2>\n<ul>\n${g.views.map(menuItem).join("\n")}\n</ul>`)
  .join("\n")}
<form method="post" action="/logout"><button type="submit">Se déconnecter</button></form>
</nav>
<main id="rw-content" class="rw-content" tabindex="-1"></main>
</div>
<script nonce="${nonce}" src="/static/shell.js"></script>
</body>
</html>
`;

export const unavailablePage = (view: string): string =>
  page(
    "Vue indisponible",
    `<main class="rw-card">
<h1>Vue indisponible</h1>
<p>La vue « ${escapeHtml(view)} » n'est pas encore disponible dans l'interface web.</p>
<p><a href="/">Retour au menu</a></p>
</main>`,
  );

export const notFoundPage = (): string =>
  page(
    "Introuvable",
    `<main class="rw-card"><h1>Introuvable</h1><p><a href="/">Retour à l'accueil</a></p></main>`,
  );
