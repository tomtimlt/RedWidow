/**
 * Suggestions d'accueil du chat : ce qui est utile maintenant, d'après l'état du poste.
 * Fonction pure, sans texte d'affichage : l'hôte envoie des codes, la webview les traduit.
 */

/** Actions que l'accueil peut demander. Liste fermée : l'hôte valide tout identifiant reçu. */
export const WELCOME_ACTIONS = [
  "configure-provider",
  "create-project",
  "fill-program",
  "resume-session",
] as const;
export type WelcomeAction = (typeof WELCOME_ACTIONS)[number];

/** Textes de prompt proposables (la webview les place dans la saisie, sans les envoyer). */
export const WELCOME_PROMPTS = ["explore-container", "killchain-next"] as const;
export type WelcomePrompt = (typeof WELCOME_PROMPTS)[number];

export type WelcomeSuggestion =
  | { kind: "action"; action: WelcomeAction }
  /** `name` : nom court du conteneur, seulement pour `explore-container`. */
  | { kind: "prompt"; code: WelcomePrompt; name?: string };

export interface WelcomeState {
  /** Au moins un fournisseur utilisable. */
  hasProvider: boolean;
  /** Un projet est actif pour cette fenêtre. */
  hasProject: boolean;
  /** Fiche programme absente (aucun brouillon) ; sans objet sans projet. */
  programEmpty: boolean;
  /** Noms courts des conteneurs liés au projet et en marche. */
  runningContainers: readonly string[];
  /** Une conversation précédente peut être rouverte. */
  hasLastSession: boolean;
}

/** Nombre maximal de suggestions affichées. */
export const WELCOME_MAX = 4;

/** Nom court de conteneur accepté (même motif que le menu `@`). */
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/**
 * Au plus {@link WELCOME_MAX} suggestions, par priorité : configurer un fournisseur, créer un projet,
 * remplir la fiche programme, explorer un conteneur en marche, puis reprendre la dernière session
 * et les prochaines étapes de la Kill chain.
 */
export function welcomeSuggestions(state: WelcomeState): WelcomeSuggestion[] {
  const out: WelcomeSuggestion[] = [];
  if (!state.hasProvider) out.push({ kind: "action", action: "configure-provider" });
  if (!state.hasProject) out.push({ kind: "action", action: "create-project" });
  else if (state.programEmpty) out.push({ kind: "action", action: "fill-program" });
  const container = state.runningContainers.find((name) => CONTAINER_NAME.test(name));
  if (container !== undefined)
    out.push({ kind: "prompt", code: "explore-container", name: container });
  if (state.hasLastSession) out.push({ kind: "action", action: "resume-session" });
  if (state.hasProject) out.push({ kind: "prompt", code: "killchain-next" });
  return out.slice(0, WELCOME_MAX);
}

/** Identifiant d'action venu de la webview : connu ou `null`. */
export function parseWelcomeAction(value: unknown): WelcomeAction | null {
  return typeof value === "string" && (WELCOME_ACTIONS as readonly string[]).includes(value)
    ? (value as WelcomeAction)
    : null;
}
