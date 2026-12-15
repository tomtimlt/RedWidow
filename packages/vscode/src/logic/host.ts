/**
 * Contrat d'hôte (ADR 0054) : tout ce que les écrans et les gestionnaires attendent de leur
 * environnement (VS Code ou serveur web). Déclaration seule, sans import de `vscode` : chaque
 * hôte en fournit une implémentation.
 *
 * Les opérations qui étaient synchrones côté VS Code (dialogues natifs) sont asynchrones ici,
 * car l'hôte web les traite par aller-retour avec le navigateur.
 */

/** Secrets (clés d'API, jetons) : jamais envoyés à une vue. */
export interface HostSecrets {
  get(key: string): Promise<string | undefined>;
  store(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** État persistant clé/valeur (JSON). `undefined` supprime la clé. */
export interface HostState {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Promise<void>;
}

/** Réglages `redwidow.*` ; les clés sont données sans le préfixe (« supervision », pas « redwidow.supervision »). */
export interface HostSettings {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Promise<void>;
}

export interface HostPickItem {
  label: string;
  description?: string;
  detail?: string;
}

export interface HostQuickPickOptions {
  title?: string;
  placeHolder?: string;
}

export interface HostInputOptions {
  title?: string;
  prompt?: string;
  placeHolder?: string;
  value?: string;
  /** Masque la saisie (secret). */
  password?: boolean;
}

export interface HostConfirmOptions {
  /** Détail affiché sous le message. */
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface HostPathOptions {
  title?: string;
  canSelectFiles?: boolean;
  canSelectFolders?: boolean;
  /** Chemin proposé au départ. */
  defaultPath?: string;
}

/** Dialogues : `undefined` (ou `false` pour `confirm`) signifie annulation, refus ou délai dépassé. */
export interface HostDialogs {
  /** Renvoie l'élément choisi (l'un de `items`, même référence). */
  quickPick<T extends HostPickItem>(
    items: readonly T[],
    options?: HostQuickPickOptions,
  ): Promise<T | undefined>;
  inputBox(options?: HostInputOptions): Promise<string | undefined>;
  /** Confirmation modale. */
  confirm(message: string, options?: HostConfirmOptions): Promise<boolean>;
  /** Message d'information ; renvoie le bouton choisi parmi `actions`, s'il y en a. */
  info(message: string, ...actions: string[]): Promise<string | undefined>;
  warning(message: string, ...actions: string[]): Promise<string | undefined>;
  /** Choix d'un fichier ou d'un dossier **sur la machine qui exécute le moteur**. */
  pickPath(options?: HostPathOptions): Promise<string | undefined>;
}

export interface Host {
  readonly secrets: HostSecrets;
  readonly state: HostState;
  readonly settings: HostSettings;
  readonly dialogs: HostDialogs;
  /** Ouvre une adresse http(s) ou mailto dans le navigateur de l'utilisateur. `false` si impossible. */
  openExternal(url: string): Promise<boolean>;
  /** Dossier de l'espace de travail (chemin absolu), s'il y en a un. */
  workspaceFolder(): string | undefined;
  /** Envoie un message à une vue ; `false` si aucune instance de la vue n'est ouverte. */
  postToView(view: string, message: unknown): boolean;
}
