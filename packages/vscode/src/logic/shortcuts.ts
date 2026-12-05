/**
 * Raccourcis d'accès rapide (accord « J » : Alt+J sous Windows et Linux, Ctrl+J sous macOS).
 * Table unique, alignée sur `keybindings` du manifeste (un test garde cette égalité) : le lanceur
 * et les infobulles en dérivent leurs libellés au lieu de les coder en dur. Un raccourci par espace
 * (Chat, Mission, Cockpit, Réglages) et le Terminal ; Kill chain et Sessions s'ouvrent depuis la
 * Mission et l'Historique du chat (commandes « / » `/killchain`, `/sessions`).
 */

export type ShortcutId =
  | "launcher"
  | "focusChat"
  | "openChat"
  | "openMission"
  | "openCockpit"
  | "openStudio"
  | "openTerminal";

/** Identifiant → commande du manifeste et touche suivant l'accord (`null` : l'accord seul, doublé). */
export const SHORTCUTS: Readonly<Record<ShortcutId, { command: string; key: string | null }>> = {
  launcher: { command: "redwidow.launcher", key: null },
  focusChat: { command: "redwidow.focusChat", key: "c" },
  openChat: { command: "redwidow.openChat", key: "n" },
  openMission: { command: "redwidow.openMission", key: "m" },
  openCockpit: { command: "redwidow.openCockpit", key: "k" },
  openStudio: { command: "redwidow.openStudio", key: "s" },
  openTerminal: { command: "redwidow.openTerminal", key: "t" },
};

/** Libellé affiché, par exemple « Alt+J C », « Ctrl+J C » ou « Alt+J Alt+J ». */
export function shortcutLabel(id: ShortcutId, platform: string = process.platform): string {
  const modifier = platform === "darwin" ? "Ctrl" : "Alt";
  const entry = SHORTCUTS[id];
  return entry.key === null
    ? `${modifier}+J ${modifier}+J`
    : `${modifier}+J ${entry.key.toUpperCase()}`;
}
