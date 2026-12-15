import { VIEW_LABELS, VIEWS } from "./views.js";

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

/** Coquille minimale : menu provisoire vers les vues (la disposition définitive relève du cadrage produit). */
export const shellPage = (): string =>
  page(
    "Accueil",
    `<nav class="rw-menu" aria-label="Vues">
<ul>
${VIEWS.map((v) => `<li><a href="/view/${v}">${escapeHtml(VIEW_LABELS[v])}</a></li>`).join("\n")}
</ul>
<form method="post" action="/logout"><button type="submit">Se déconnecter</button></form>
</nav>
<main class="rw-card">
<h1>RedWidow</h1>
<p>Choisissez une vue dans le menu.</p>
</main>`,
  );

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
