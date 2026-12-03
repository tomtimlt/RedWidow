/**
 * Raccourcis d'accès rapide (accord « J » : Alt+J sous Windows et Linux, Ctrl+J sous macOS).
 * Table unique, alignée sur `keybindings` du manifeste (un test garde cette égalité) : le lanceur
 * et les infobulles en dérivent leurs libellés au lieu de les coder en dur.
 */

export type ShortcutId =
  | "launcher"
  | "focusChat"
  | "openChat"
  | "openTerminal"
  | "openCockpit"
  | "openMonitor"
  | "openKillchain"
  | "openStudio"
  | "openSessions";

/** Identifiant → commande du manifeste et touche suivant l'accord (`null` : l'accord seul, doublé). */
export const SHORTCUTS: Readonly<Record<ShortcutId, { command: string; key: string | null }>> = {
  launcher: { command: "redwidow.launcher", key: null },
  focusChat: { command: "redwidow.focusChat", key: "c" },
  openChat: { command: "redwidow.openChat", key: "n" },
  openTerminal: { command: "redwidow.openTerminal", key: "t" },
  openCockpit: { command: "redwidow.openCockpit", key: "k" },
  openMonitor: { command: "redwidow.openMonitor", key: "m" },
  openKillchain: { command: "redwidow.openKillchain", key: "g" },
  openStudio: { command: "redwidow.openStudio", key: "s" },
  openSessions: { command: "redwidow.openSessions", key: "e" },
};

/** Libellé affiché, par exemple « Alt+J C », « Ctrl+J C » ou « Alt+J Alt+J ». */
export function shortcutLabel(id: ShortcutId, platform: string = process.platform): string {
  const modifier = platform === "darwin" ? "Ctrl" : "Alt";
  const entry = SHORTCUTS[id];
  return entry.key === null
    ? `${modifier}+J ${modifier}+J`
    : `${modifier}+J ${entry.key.toUpperCase()}`;
}
