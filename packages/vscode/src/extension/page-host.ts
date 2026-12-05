import type * as vscode from "vscode";

/**
 * Gestionnaire de page attachable (refonte ergonomique, lots 8 et 9). Une page (Programme,
 * Engagement, Kill chain, Toile, Monitor, Rapport, Réglages) garde son HTML, son script et son
 * protocole ; ce contrat les sépare du panneau d'éditeur qui les affiche, pour qu'un même panneau
 * puisse monter une page puis une autre (panneau Mission, lot 10).
 */
export interface PageHost {
  /** Pose le contenu de la page dans la webview du panneau hôte. */
  render(webview: vscode.Webview): void;
  /** Traite un message brut de la webview : la validation (liste fermée) reste dans la page. */
  onMessage(raw: unknown): void | Promise<void>;
  /** Envoie la vue courante : sur `ready` et `refresh` de la page, ou quand un panneau la remonte. */
  onReady(): void | Promise<void>;
  /** Libère l'état propre à la page (minuteries, suppressions en cours, drapeaux de prêt). */
  dispose(): void;
}

/** Ce qu'il faut d'un panneau pour y monter une page (sous-ensemble de `WebviewPanel`). */
export type PageSurface = Pick<vscode.WebviewPanel, "webview" | "onDidDispose">;

export interface PageMount {
  readonly host: PageHost;
  /** Démonte la page : plus aucun message n'arrive au gestionnaire, puis `dispose()`. Idempotent. */
  detach(): void;
}

/**
 * Monte `host` dans `surface` : rendu, abonnement aux messages, démontage à la fermeture du panneau.
 * Après `detach()`, un message tardif de l'ancienne page est ignoré.
 */
export function attachPage(surface: PageSurface, host: PageHost): PageMount {
  let attached = true;
  host.render(surface.webview);
  const listener = surface.webview.onDidReceiveMessage((raw: unknown) => {
    if (!attached) return;
    return host.onMessage(raw);
  });
  const closing = surface.onDidDispose(() => detach());
  const detach = () => {
    if (!attached) return;
    attached = false;
    listener.dispose();
    closing.dispose();
    host.dispose();
  };
  return { host, detach };
}
