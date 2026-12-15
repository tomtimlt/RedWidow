/**
 * Noms des outils d'agent des tasks (ADR 0058). Fichier sans dépendance : la politique et la gate
 * l'importent sans tirer le magasin de tasks.
 */
export const TASK_SERVER_NAME = "task";
export const TASK_TOOL_PREFIX = `mcp__${TASK_SERVER_NAME}__`;
/** Lancer une task depuis le chat : toujours demandé, jamais mémorisable (politique et gate). */
export const TASK_CREATE_TOOL = `${TASK_TOOL_PREFIX}create`;
/** Alimenter le graphe d'exploration de SA task : autorisés par la politique par défaut. */
export const TASK_GRAPH_ADD_TOOL = `${TASK_TOOL_PREFIX}graph_add`;
export const TASK_GRAPH_UPDATE_TOOL = `${TASK_TOOL_PREFIX}graph_update`;
