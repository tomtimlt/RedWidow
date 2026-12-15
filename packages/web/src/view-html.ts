import { chatHtml, cockpitHtml, makeNonce } from "@redwidow/vscode/logic/html";

export interface RenderedView {
  html: string;
  nonce: string;
}

const CSP_META = /<meta http-equiv="Content-Security-Policy"[^>]*>\n?/;

/**
 * CSP réelle de la page, en en-tête HTTP : scripts par nonce seulement, WebSocket vers l'origine.
 * L'en-tête remplace la balise `<meta>` de l'extension (qui ne permet pas `connect-src`).
 */
export const viewCsp = (nonce: string): string =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    // Les vues ne se cadrent que dans la coquille de la même origine (ADR 0056).
    "frame-ancestors 'self'",
  ].join("; ");

/** Insère le script de compatibilité avant les scripts de la vue et retire la `<meta>` CSP. */
function adapt(html: string, nonce: string, view: string): string {
  if (!CSP_META.test(html)) throw new Error("Balise CSP introuvable dans le HTML de la vue.");
  const marker = `<script nonce="${nonce}" src=`;
  const at = html.indexOf(marker);
  if (at < 0) throw new Error("Aucun script de vue à précéder.");
  const shim = `<script nonce="${nonce}" src="/static/vscode-shim.js" data-view="${view}"></script>\n`;
  return html
    .replace(CSP_META, "")
    .replace(
      '<meta charset="utf-8">',
      '<meta charset="utf-8">\n<link rel="stylesheet" href="/static/theme.css">',
    )
    .replace(marker, () => shim + marker);
}

/** Page du chat : même HTML que l'extension, avec des URI `/media/...` et un nonce frais. */
export function renderChat(): RenderedView {
  const nonce = makeNonce();
  const html = chatHtml({
    nonce,
    cspSource: "'self'",
    scriptUri: "/media/chat.js",
    uiUri: "/media/ui.js",
    styleUri: "/media/css/chat.css",
    i18nUri: "/media/i18n.js",
  });
  // Classe propre à la coquille web : masque logo et nom, déjà affichés par le menu (theme.css).
  const embedded = html.replace("<body ", '<body class="rw-web-chat" ');
  return { html: adapt(embedded, nonce, "chat"), nonce };
}

/** Page du cockpit : même HTML et même `cockpit.js` que l'extension (ADR 0054). */
export function renderCockpit(): RenderedView {
  const nonce = makeNonce();
  const html = cockpitHtml({
    nonce,
    cspSource: "'self'",
    scriptUri: "/media/cockpit.js",
    styleUri: "/media/css/cockpit.css",
    i18nUri: "/media/i18n.js",
    iconsUri: "/media/icons.js",
  });
  return { html: adapt(html, nonce, "cockpit"), nonce };
}
