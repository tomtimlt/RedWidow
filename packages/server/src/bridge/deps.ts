import { type EngineEvent, type ProviderOption, readProjects } from "@redwidow/core";
import type { BypassEngineLink, BypassSend } from "@redwidow/vscode/logic/bypass";
import type { ChatView } from "@redwidow/vscode/logic/chat";
import { capabilitySettings } from "@redwidow/vscode/logic/chat-capabilities";
import type { EngineController, EngineControllerOptions } from "@redwidow/vscode/logic/controller";
import type { Provider } from "@redwidow/vscode/logic/effort";
import type { HistoryProjects } from "@redwidow/vscode/logic/history";
import { createJournalFiles } from "@redwidow/vscode/logic/historyStore";
import type { ChatSessionDeps, TokenChoice } from "@redwidow/vscode/logic/session";
import type { ChatSettings } from "@redwidow/vscode/logic/settings";
import { resolveSettings } from "@redwidow/vscode/logic/settings";
import type { ServerStorage } from "../storage/index.js";
import { isPoolProvider, type PoolProvider } from "./rotation.js";

/** Clé d'état de l'index de l'historique (équivalent serveur du `globalState` de VS Code). */
export const HISTORY_INDEX_KEY = "history.index";
/** Préfixe des préférences des chats dans l'état. */
export const PREFS_PREFIX = "prefs.";
/** Réglages machine (objet `{ clé: valeur }`, mêmes clés que `redwidow.*` dans VS Code). */
export const SETTINGS_KEY = "settings";
/** Catalogue des fournisseurs OpenCode (état serveur) : même clé que la vue studio (`studio.providerCatalog`). */
export const PROVIDER_CATALOG_KEY = "studio.providerCatalog";
/** Plafond de fournisseurs retenus du catalogue. */
const MAX_CATALOG = 200;

/** Clé du coffre pour le jeton d'un fournisseur ; le type (`api-key` | `subscription`) est dans l'état. */
export const tokenSecretKey = (provider: string): string => `provider.${provider}.token`;
export const tokenKindKey = (provider: string): string => `provider.${provider}.kind`;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const PROVIDER_ID = /^[a-z0-9][a-z0-9._-]{0,95}$/;

/** Catalogue relu de l'état : métadonnées publiques seulement (id, nom, connecté), le reste est ignoré. */
export function readProviderCatalog(raw: unknown): ProviderOption[] {
  if (!Array.isArray(raw)) return [];
  const out: ProviderOption[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_CATALOG)) {
    if (!isRecord(item)) continue;
    const { id, name, connected } = item;
    if (
      typeof id !== "string" ||
      !PROVIDER_ID.test(id) ||
      seen.has(id) ||
      typeof name !== "string" ||
      name.trim() === "" ||
      name.length > 200 ||
      typeof connected !== "boolean"
    )
      continue;
    seen.add(id);
    out.push({ id, name, connected });
  }
  return out;
}

/** Réglages de chat lus de l'état serveur (capacités, réglages validés, catalogue des fournisseurs). */
export function readChatSettings(storage: ServerStorage): ChatSettings {
  const raw = storage.state.get(SETTINGS_KEY);
  const get = (key: string): unknown => (isRecord(raw) ? raw[key] : undefined);
  // Défauts de logic/settings.ts ; `resolveSettings` lève `CodedError` sur une valeur invalide.
  return {
    capabilities: capabilitySettings(get),
    ...resolveSettings(get),
    providerCatalog: readProviderCatalog(storage.state.get(PROVIDER_CATALOG_KEY)),
  };
}

export interface BridgeDepsContext {
  storage: ServerStorage;
  /** Identifiant du cadre : sépare les préférences et le mode apprentissage de chaque chat. */
  frame: string;
  /** Dossier de travail de l'agent. */
  cwd: string;
  /** Script du moteur et son premier argument (racine des binaires). */
  enginePath: string;
  engineArgs: string[];
  /** Question posée à l'humain via la coquille ; ne se résout que par sa réponse (ou `false` à l'arrêt). */
  ask(question: { kind: "always" | "delete"; text: string; frame: string }): Promise<boolean>;
  onView(view: ChatView): void;
  onLog?(text: string): void;
  /** Catalogue des fournisseurs OpenCode annoncé par le moteur ; défaut : écrit dans l'état serveur. */
  onProviders?: ChatSessionDeps["onProviders"];
  /** Projets de l'historique (fichier de configuration du cœur) ; absent : aucun projet. */
  configDir?: string;
  /** Instantané du contexte de mission annoncé par le moteur (déjà masqué par le moteur). */
  onMissionContext?: ChatSessionDeps["onMissionContext"];
  /** Comptes de test du projet actif (stockage serveur, ADR 0052) ; absent : aucun compte. */
  getTestAccounts?: ChatSessionDeps["getTestAccounts"];
  /** Enregistre un identifiant de l'agent dans le coffre du serveur ; sa présence annonce la capacité au moteur. */
  onCredential?: ChatSessionDeps["onCredential"];
  onObservedEvent?(event: EngineEvent | null): void;
  /**
   * Réserve de clés (ADR 0052, point 6) : clé active d'un fournisseur ; `undefined` sans réserve utilisable,
   * le comportement habituel s'applique alors. La valeur ne sort que dans l'environnement du moteur.
   */
  poolKey?(provider: PoolProvider): Promise<{ id: string; value: string } | undefined>;
  /** Signale la clé de réserve (identifiant) retenue pour un fournisseur ; `null` : aucune. */
  onPoolKey?(provider: PoolProvider, id: string | null): void;
  bypass?: { attach(send: BypassSend): BypassEngineLink; reset?(): void };
  /** Contrôleur injectable (tests) ; défaut : celui de `logic/session` (moteur forké). */
  createController?(options: EngineControllerOptions): EngineController;
}

/**
 * Construit les dépendances d'une session de chat à partir du stockage du serveur (ADR 0052, point 5).
 * Remplace ce que `extension.ts` tire de VS Code. Aucun secret n'est journalisé ni copié hors du coffre.
 */
export function buildChatDeps(ctx: BridgeDepsContext): ChatSessionDeps {
  const { state, secrets, paths } = ctx.storage;

  const readSettings = (): ChatSettings => readChatSettings(ctx.storage);

  const getToken = async (provider: Provider = "claude"): Promise<TokenChoice | undefined> => {
    if (isPoolProvider(provider) && ctx.poolKey) {
      const pooled = await ctx.poolKey(provider);
      ctx.onPoolKey?.(provider, pooled?.id ?? null);
      if (pooled) {
        const { value } = pooled;
        if (provider === "opencode")
          return { auth: { name: "OPENCODE_API_KEY", value }, mode: "auto" };
        return provider === "openai"
          ? { auth: { name: "OPENAI_API_KEY", value }, mode: "api-key" }
          : { auth: { name: "ANTHROPIC_API_KEY", value }, mode: "api-key" };
      }
    }
    // OpenCode utilise son authentification propre (dossiers XDG de l'hôte) : aucun jeton à fournir.
    if (provider === "opencode") return { mode: "auto" };
    const value = await secrets.get(tokenSecretKey(provider));
    if (!value) return undefined;
    const kind = state.get(tokenKindKey(provider));
    if (provider === "openai")
      // Stub : l'abonnement ChatGPT passe par l'hôte VS Code (navigateur local), indisponible ici.
      return kind === "api-key"
        ? { auth: { name: "OPENAI_API_KEY", value }, mode: "api-key" }
        : undefined;
    return kind === "api-key"
      ? { auth: { name: "ANTHROPIC_API_KEY", value }, mode: "api-key" }
      : { auth: { name: "CLAUDE_CODE_OAUTH_TOKEN", value }, mode: "subscription" };
  };

  return {
    cwd: ctx.cwd,
    enginePath: ctx.enginePath,
    engineArgs: ctx.engineArgs,
    readSettings,
    getToken,
    // Sans jeton, le chat est grisé : aucune authentification implicite du binaire sur un serveur.
    requireProvider: true,
    confirmAlways: (text) => ctx.ask({ kind: "always", text, frame: ctx.frame }),
    onView: ctx.onView,
    ...(ctx.onLog && { onLog: ctx.onLog }),
    onProviders:
      ctx.onProviders ??
      ((providers) => {
        const catalog = readProviderCatalog(providers);
        if (catalog.length > 0) state.set(PROVIDER_CATALOG_KEY, catalog);
      }),
    ...(ctx.configDir !== undefined && {
      readHistoryProjects: async (): Promise<HistoryProjects> => {
        const file = await readProjects(ctx.configDir as string).catch(() => null);
        return file ?? { activeId: null, projects: [] };
      },
    }),
    ...(ctx.onMissionContext && { onMissionContext: ctx.onMissionContext }),
    ...(ctx.getTestAccounts && { getTestAccounts: ctx.getTestAccounts }),
    ...(ctx.onCredential && { onCredential: ctx.onCredential }),
    ...(ctx.onObservedEvent && { onObservedEvent: ctx.onObservedEvent }),
    ...(ctx.createController && { createController: ctx.createController }),
    ...(ctx.bypass && { bypass: ctx.bypass }),
    prefsKey: `chat.${ctx.frame}`,
    learningKey: `learning.${ctx.frame}`,
    // Préférences et cache des modèles : `prefs.<clé>` dans l'état persistant.
    store: {
      get: (key) => state.get(`${PREFS_PREFIX}${key}`),
      set: (key, value) => state.set(`${PREFS_PREFIX}${key}`, value),
    },
    history: {
      key: HISTORY_INDEX_KEY,
      owner: ctx.frame,
      // Index commun à tous les cadres : la clé de session est ignorée, une seule clé d'état sert.
      index: {
        get: () => state.get(HISTORY_INDEX_KEY),
        set: (_key, value) => state.set(HISTORY_INDEX_KEY, value),
        // Synchrone : lecture puis écriture sans intercalage, donc sans écrasement entre cadres.
        update: (_key, change) =>
          state.set(HISTORY_INDEX_KEY, change(state.get(HISTORY_INDEX_KEY))),
        subscribe: (listener) => state.subscribe(HISTORY_INDEX_KEY, () => listener()),
      },
      files: createJournalFiles(paths.runs),
      confirmDelete: (text) => ctx.ask({ kind: "delete", text, frame: ctx.frame }),
    },
    // Reste en stub, faute d'équivalent serveur :
    // - `sdkVersion` : absent, donc cache des modèles keyé « unknown » (invalidé au changement d'hôte) ;
    // - abonnement ChatGPT (`getToken` d'OpenAI) : passe par un navigateur local de l'hôte VS Code.
    // (`getTestAccounts` est fourni par le hub ; `readHistoryProjects` et `onMissionContext` le sont ici.)
  };
}
