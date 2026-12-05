/**
 * Commandes « / » du chat : registre fermé. La webview n'envoie qu'un identifiant ; l'hôte le cherche ici
 * et exécute la commande cible, sans argument ni texte libre.
 */

/** Sections du Cockpit qu'une commande « / » peut viser (liste fermée). */
export type CockpitSection = "environment";

export interface SlashCommand {
  /** Identifiant en minuscules sans accent ; la saisie est `/<id>`. */
  id: string;
  /** Description affichée dans l'autocomplétion (clé de catalogue, texte français). */
  description: string;
  /**
   * Commande VS Code cible (déclarée au manifeste), ou `null` : action interne de l'hôte
   * (`/clear` vide la conversation).
   */
  command: string | null;
  /** Nécessite un projet ouvert : sans dossier, l'hôte propose d'ouvrir un dossier (comme les portes du chat). */
  needsProject?: boolean;
  /**
   * Ouvre le Cockpit sur cette section (la commande cible reste `redwidow.openCockpit`, sans
   * argument) ; l'hôte lit la section dans cette table, jamais dans le message de la webview.
   */
  cockpitSection?: CockpitSection;
}

export const SLASH_COMMANDS = [
  { id: "clear", description: "Nouvelle conversation", command: null },
  {
    id: "nouveau",
    description: "Conversation libre dans un onglet (sans outils)",
    command: "redwidow.openChat",
  },
  { id: "sessions", description: "Grille des sessions", command: "redwidow.openSessions" },
  {
    id: "mission",
    description: "Mission : vue d'ensemble",
    command: "redwidow.openMission",
    needsProject: true,
  },
  {
    id: "programme",
    description: "Fiche programme",
    command: "redwidow.openProgram",
    needsProject: true,
  },
  {
    id: "engagement",
    description: "Fiche d'engagement",
    command: "redwidow.openEngagement",
    needsProject: true,
  },
  {
    id: "killchain",
    description: "Kill chain du projet",
    command: "redwidow.openKillchain",
    needsProject: true,
  },
  {
    id: "toile",
    description: "Live : activité en direct",
    command: "redwidow.openToile",
    needsProject: true,
  },
  {
    id: "monitor",
    description: "Monitor des commandes",
    command: "redwidow.openMonitor",
    needsProject: true,
  },
  {
    id: "rapport",
    description: "Rapport de mission",
    command: "redwidow.previewReport",
    needsProject: true,
  },
  {
    id: "audit",
    description: "Preuves et audit",
    command: "redwidow.openAudit",
    needsProject: true,
  },
  {
    id: "preuves",
    description: "Lister les preuves du projet",
    command: "redwidow.listProjectEvidence",
    needsProject: true,
  },
  {
    id: "preuve",
    description: "Capturer une preuve depuis l'éditeur",
    command: "redwidow.captureEditorEvidence",
    needsProject: true,
  },
  {
    id: "contexte",
    description: "Contexte de la mission",
    command: "redwidow.missionContext",
    needsProject: true,
  },
  { id: "cockpit", description: "Cockpit", command: "redwidow.openCockpit", needsProject: true },
  {
    id: "terminal",
    description: "Ouvrir un terminal",
    command: "redwidow.openTerminal",
    needsProject: true,
  },
  // L'ancienne page Environnement du chat est la section Environnement du Cockpit (lot 13).
  {
    id: "environnement",
    description: "Environnement du projet",
    command: "redwidow.openCockpit",
    needsProject: true,
    cockpitSection: "environment",
  },
  { id: "reglages", description: "Réglages", command: "redwidow.openStudio" },
  { id: "exporter", description: "Exporter le fil", command: "redwidow.exportChat" },
  { id: "outils", description: "Configurer les outils", command: "redwidow.configureIntegrations" },
  { id: "aide", description: "Lanceur de toutes les actions", command: "redwidow.launcher" },
] as const satisfies readonly SlashCommand[];

export type SlashId = (typeof SLASH_COMMANDS)[number]["id"];

/** Ce que la webview reçoit : libellés seulement, jamais la commande cible. */
export interface SlashEntry {
  id: SlashId;
  label: string;
  description: string;
}

export function slashRegistry(): SlashEntry[] {
  return SLASH_COMMANDS.map(({ id, description }) => ({ id, label: `/${id}`, description }));
}

export function isSlashId(value: unknown): value is SlashId {
  return typeof value === "string" && SLASH_COMMANDS.some((entry) => entry.id === value);
}

/** Entrée du registre pour un identifiant connu ; `null` pour tout autre (le message est alors ignoré). */
export function findSlash(id: unknown): SlashCommand | null {
  return isSlashId(id) ? (SLASH_COMMANDS.find((entry) => entry.id === id) ?? null) : null;
}
