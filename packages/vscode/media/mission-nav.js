// Barre de navigation de la Mission (deux niveaux), posée en tête de chaque page montée par l'hôte.
// Elle n'envoie qu'un identifiant d'onglet (et de sous-onglet) : l'hôte le valide contre une liste
// fermée, démonte la page courante et monte la suivante. Aucun chemin, aucune commande, aucun HTML.
// Chargée juste avant le script de la page : `acquireVsCodeApi()` ne peut être appelé qu'une fois par
// webview, l'instance est donc partagée (`RedWidowMissionApi`) avec la page qui suit.
(() => {
  const vscode = acquireVsCodeApi();
  globalThis.RedWidowMissionApi = vscode;
  const nav = document.getElementById("mission-nav");
  if (!nav) return;
  nav.addEventListener("click", (event) => {
    const target = event.target;
    const button = target instanceof Element ? target.closest("button[data-mission-tab]") : null;
    if (!button || !nav.contains(button)) return;
    // L'onglet déjà affiché n'a rien à recharger.
    if (button.getAttribute("aria-current") === "page") return;
    const tab = button.getAttribute("data-mission-tab");
    const sub = button.getAttribute("data-mission-sub");
    if (!tab) return;
    vscode.postMessage(sub ? { type: "missionNav", tab, sub } : { type: "missionNav", tab });
  });
})();
