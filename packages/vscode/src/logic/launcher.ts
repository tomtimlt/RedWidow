import type { ShortcutId } from "./shortcuts.js";

/**
 * Lanceur (Alt+J Alt+J, barre d'état) : toutes les actions de RedWidow groupées par espace. Table fermée :
 * chaque entrée lance une commande déclarée au manifeste, sans argument. Les libellés sont des clés du
 * catalogue (texte français, icône codicon en tête) ; le raccourci affiché vient de `shortcuts.ts`.
 */
export interface LauncherEntry {
  /** Libellé du catalogue, précédé d'une icône `$(nom)`. */
  label: string;
  /** Commande du manifeste. */
  command: string;
  /** Raccourci affiché en description. */
  shortcut?: ShortcutId;
}

export interface LauncherGroup {
  /** Titre du séparateur (clé du catalogue). */
  space: string;
  entries: readonly LauncherEntry[];
}

export const LAUNCHER_GROUPS: readonly LauncherGroup[] = [
  {
    space: "Chat",
    entries: [
      { label: "$(comment) Chat principal", command: "redwidow.focusChat", shortcut: "focusChat" },
      {
        label: "$(comment-discussion) Conversation libre (sans outils)",
        command: "redwidow.openChat",
        shortcut: "openChat",
      },
      { label: "$(history) Toutes les sessions", command: "redwidow.openSessions" },
    ],
  },
  {
    space: "Mission",
    entries: [
      { label: "$(target) Mission", command: "redwidow.openMission", shortcut: "openMission" },
      { label: "$(notebook) Fiche programme", command: "redwidow.openProgram" },
      { label: "$(shield) Engagement", command: "redwidow.openEngagement" },
      { label: "$(type-hierarchy) Kill chain", command: "redwidow.openKillchain" },
      { label: "$(graph) Toile", command: "redwidow.openToile" },
      { label: "$(list-flat) Toile : liste des commandes", command: "redwidow.openMonitor" },
      { label: "$(archive) Preuves et audit", command: "redwidow.openAudit" },
      { label: "$(file-text) Rapport de mission", command: "redwidow.previewReport" },
      { label: "$(rocket) Préparer la mission", command: "redwidow.prepareMission" },
      { label: "$(folder-opened) Ouvrir l'espace de travail", command: "redwidow.openWorkspace" },
      { label: "$(account) Choisir le profil", command: "redwidow.chooseProfile" },
      { label: "$(info) Contexte de la mission", command: "redwidow.missionContext" },
      { label: "$(list-unordered) Lister les preuves", command: "redwidow.listProjectEvidence" },
      {
        label: "$(device-camera) Capturer une preuve depuis l'éditeur",
        command: "redwidow.captureEditorEvidence",
      },
      {
        label: "$(terminal) Capturer une preuve depuis le terminal",
        command: "redwidow.captureTerminalEvidence",
      },
      { label: "$(export) Exporter le rapport", command: "redwidow.exportReport" },
      { label: "$(export) Exporter l'audit", command: "redwidow.exportAudit" },
      { label: "$(export) Exporter la kill chain", command: "redwidow.exportKillchain" },
      { label: "$(export) Exporter le flux d'attaque", command: "redwidow.exportAttackFlow" },
    ],
  },
  {
    space: "Cockpit",
    entries: [
      { label: "$(dashboard) Cockpit", command: "redwidow.openCockpit", shortcut: "openCockpit" },
      { label: "$(terminal) Terminal", command: "redwidow.openTerminal", shortcut: "openTerminal" },
    ],
  },
  {
    space: "Réglages",
    entries: [
      {
        label: "$(settings-gear) Réglages",
        command: "redwidow.openStudio",
        shortcut: "openStudio",
      },
      { label: "$(key) Fournisseurs", command: "redwidow.configureProvider" },
      { label: "$(plug) Intégrations", command: "redwidow.configureIntegrations" },
      { label: "$(symbol-color) Apparence", command: "redwidow.choosePalette" },
    ],
  },
];
