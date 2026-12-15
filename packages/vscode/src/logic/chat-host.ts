import { join } from "node:path";
import { defaultConfigDir, readProjects } from "@redwidow/core";
import { formatError, getUiLocale, t } from "@redwidow/messages";
import { parseWebviewMessage, type WebviewMessage } from "./approval.js";
import { attachmentMessage, withAttachments } from "./attachments.js";
import { PRODUCT_NAME } from "./brand.js";
import { type BypassHost, createBypassHost } from "./bypass.js";
import type { ChatView } from "./chat.js";
import { type ChatSelection, capabilitySettings, providerChoices } from "./chat-capabilities.js";
import type { EngineController, EngineControllerOptions } from "./controller.js";
import type { Host } from "./host.js";
import { lastToolOutput, type MentionFile } from "./mentions.js";
import {
  type ChatSession,
  type ChatSessionDeps,
  createChatSession,
  type TokenChoice,
} from "./session.js";
import { type ChatSettings, resolveSettings } from "./settings.js";
import {
  createSharedHistoryIndex,
  createSharedJournalFiles,
  GLOBAL_HISTORY_KEY,
  SHARED_HISTORY_MAX_ENTRIES,
} from "./shared-history.js";
import { withTerminalContext } from "./termlog.js";

/**
 * Gestion du chat indépendante de `vscode` (ADR 0054, lot 2) : mêmes messages, mêmes règles pour
 * l'extension et pour le serveur web. Ce qui dépend de l'hôte (terminaux, projet actif, panneaux,
 * mentions de fichiers…) passe par des méthodes optionnelles de `ChatExtras` ; en leur absence,
 * l'hôte répond « indisponible » sans planter.
 */

// ---- Jeton du compte (secrets d'hôte) -------------------------------------------------------

export const TOKEN_KEY = "redwidow.token";
export const TOKEN_KIND_KEY = "redwidow.tokenKind";
export const OPENAI_TOKEN_KEY = "redwidow.openai.apiKey";
export const OPENAI_AUTH_MODE_KEY = "redwidow.openai.authMode";
export type TokenKind = "subscription" | "api-key";

/** Jeton Claude du coffre de l'hôte : le type choisi décide de la variable transmise au moteur. */
export async function readClaudeToken(host: Host): Promise<TokenChoice | undefined> {
  const value = await host.secrets.get(TOKEN_KEY);
  if (!value) return undefined;
  return (await host.secrets.get(TOKEN_KIND_KEY)) === "api-key"
    ? { auth: { name: "ANTHROPIC_API_KEY", value }, mode: "api-key" }
    : { auth: { name: "CLAUDE_CODE_OAUTH_TOKEN", value }, mode: "subscription" };
}

/** Clé d'API OpenAI du coffre, si le mode « clé d'API » est choisi. */
export async function readOpenAiKey(host: Host): Promise<TokenChoice | undefined> {
  if (host.state.get<string>(OPENAI_AUTH_MODE_KEY) !== "api-key") return undefined;
  const value = await host.secrets.get(OPENAI_TOKEN_KEY);
  return value ? { auth: { name: "OPENAI_API_KEY", value }, mode: "api-key" } : undefined;
}

/**
 * Saisie du jeton Claude par les dialogues d'hôte (saisie masquée). Le jeton va au coffre et ne
 * revient jamais vers une vue. `true` si un jeton a été enregistré.
 */
export async function promptClaudeToken(host: Host, storageNote?: string): Promise<boolean> {
  const kind = await host.dialogs.quickPick(
    [
      {
        label: t("Jeton d'abonnement"),
        description: "claude setup-token",
        value: "subscription" as TokenKind,
      },
      { label: t("Clé API"), description: "ANTHROPIC_API_KEY", value: "api-key" as TokenKind },
    ],
    { title: t`${PRODUCT_NAME} : type de jeton` },
  );
  if (!kind) return false;
  const token = await host.dialogs.inputBox({
    title: t`${PRODUCT_NAME} : jeton`,
    ...(storageNote === undefined ? {} : { prompt: storageNote }),
    password: true,
  });
  if (token === undefined || token.trim() === "") return false;
  await host.secrets.store(TOKEN_KEY, token.trim());
  await host.secrets.store(TOKEN_KIND_KEY, kind.value);
  return true;
}

export async function clearClaudeToken(host: Host): Promise<void> {
  await host.secrets.delete(TOKEN_KEY);
  await host.secrets.delete(TOKEN_KIND_KEY);
}

// ---- Messages de la vue chat ----------------------------------------------------------------

type SendMessage = Extract<WebviewMessage, { type: "send" }>;
type Reply = (message: unknown) => void;

/** Extrait de terminal joint à une consigne (`#jeton`). */
export interface TerminalSection {
  token: string;
  text: string;
  container?: string;
}

/** Ce que seul un hôte riche (VS Code) sait faire ; chaque méthode absente est « indisponible ». */
export interface ChatExtras {
  openCockpit?(): Promise<void> | void;
  /** Messages `containers` et `terminals` envoyés à `ready` et à `refreshTerminals`. */
  containers?(): Promise<unknown>;
  terminals?(): Promise<unknown>;
  linkMention?(name: string, id: string, reply: Reply, visible: boolean): Promise<void>;
  ignoreLinkMention?(name: string, id: string, reply: Reply): void;
  /** Bascule d'une capacité (écrit les réglages) ; renvoie la nouvelle sélection. */
  toggleCapability?(
    toggle: Extract<WebviewMessage, { type: "setCapability" }>["toggle"],
    current: ChatSelection,
  ): Promise<ChatSelection | null>;
  mentionFiles?(
    query: string,
    s: ChatSession,
  ): Promise<{
    files: MentionFile[];
    killchain: { available: true } | { available: false; why: string };
  }>;
  mentionAttach?(
    message: Extract<WebviewMessage, { type: "mentionAttach" }>,
    s: ChatSession,
    reply: Reply,
  ): Promise<void>;
  /** Contexte propre à l'hôte avant l'envoi (terminaux, projet…). `null` : envoi refusé. */
  prepareSend?(
    message: SendMessage,
    ctx: { id: string; reply: Reply },
  ): Promise<readonly TerminalSection[] | null>;
  /** Avant la reprise d'une conversation : `false` si l'hôte l'a prise en charge ou refusée. */
  beforeResume?(s: ChatSession, id: string): Promise<boolean>;
  watch?(toolUseId: string): void;
  openKillchain?(): void;
  exportChat?(id: string): Promise<void>;
  openMonitor?(): void;
  /** Espace de travail de confiance (défaut : oui). */
  trusted?(): boolean;
  /** Génération du projet actif : un changement invalide un envoi en cours (défaut : 0). */
  generation?(): number;
}

export interface ChatMessageDeps {
  host: Host;
  session(id: string): ChatSession;
  /** Réglages machine validés (liste des fournisseurs). */
  readSettings(): ChatSettings;
  bypass(id: string): Pick<BypassHost, "request" | "snapshot">;
  /** Message `locale` renvoyé à `ready`, s'il y en a un. */
  locale?(): unknown;
  /** Marque ce chat comme actif (barre d'état, Monitor). */
  activate?(id: string): void;
  /** Chat grisé sans fournisseur : ouvre la connexion du compte (aucune donnée venue de la vue). */
  openProviders(id: string): void | Promise<void>;
  /** Erreur affichée à l'utilisateur (déjà formatée). */
  reportError(text: string): void;
  extras?: ChatExtras;
}

/** Texte renvoyé quand une action n'existe pas dans l'hôte courant. */
export const UNAVAILABLE_IN_WEB = "Fonction indisponible dans l'interface web.";

/**
 * Gestionnaire des messages d'une vue de chat. `reply` répond à l'émetteur ; `visible` dit si la vue
 * est visible (le Bypass ne s'active jamais depuis une vue cachée).
 */
export function createChatMessageHandler(deps: ChatMessageDeps) {
  const x = deps.extras ?? {};
  const unavailable = () => void deps.host.dialogs.info(UNAVAILABLE_IN_WEB);

  return async (raw: unknown, id: string, reply: Reply, visible: () => boolean): Promise<void> => {
    const message = parseWebviewMessage(raw);
    if (message === null) return;
    if (message.type === "ready" && deps.locale) reply(deps.locale());
    try {
      deps.activate?.(id);
      // Bypass (ADR 0006) : hôte seul, avant `session`. `enabled: true` refusé si la vue est cachée.
      if (message.type === "setBypass") {
        deps.bypass(id).request(message.enabled, visible(), message.durationMs);
        return;
      }
      if (message.type === "addProvider" || message.type === "openSystem") {
        await deps.openProviders(id);
        return;
      }
      const s = deps.session(id);
      switch (message.type) {
        case "ready":
          reply(deps.bypass(id).snapshot());
          reply({ type: "view", view: s.view(), chatId: id });
          if (x.containers) reply(await x.containers());
          if (x.terminals) reply(await x.terminals());
          return await s.loadModels();
        case "openCockpit":
          return x.openCockpit ? await x.openCockpit() : unavailable();
        case "linkMention":
          return x.linkMention
            ? await x.linkMention(message.name, id, reply, visible())
            : unavailable();
        case "ignoreLinkMention":
          return x.ignoreLinkMention ? x.ignoreLinkMention(message.name, id, reply) : undefined;
        case "selectProvider":
          return await s.selectProvider(message.id);
        case "setCapability": {
          // Bascule activer/désactiver dans le chat : l'hôte écrit l'ajout ou le retrait.
          const current = s.view().capabilities?.selection;
          if (s.view().busy || s.view().readonly || !current) return;
          if (!x.toggleCapability) return unavailable();
          const next = await x.toggleCapability(message.toggle, current);
          return next ? s.setSelection(next) : undefined;
        }
        case "setProvider": {
          const entry = providerChoices(deps.readSettings()).find(
            (p) => p.backend === message.provider,
          );
          if (entry) return await s.selectProvider(entry.id);
          return;
        }
        case "setModel":
          return s.setModel(message.model);
        case "setEffort":
          return s.setEffort(message.effort);
        case "setSupervision":
          return s.setSupervision(message.supervision);
        case "setVariant":
          return s.setVariant(message.variant);
        case "setLearning":
          return s.setLearning(message.enabled);
        case "refreshModels":
          return await s.authChanged();
        case "refreshTerminals":
          return x.terminals ? reply(await x.terminals()) : undefined;
        case "mentionQuery": {
          const found = x.mentionFiles
            ? await x.mentionFiles(message.query, s)
            : { files: [], killchain: { available: false as const, why: "empty" } };
          return reply({
            type: "mentionResults",
            query: message.query,
            files: found.files,
            killchain: found.killchain,
            sortie: lastToolOutput(s.view().items).ok
              ? { available: true }
              : { available: false, why: "empty" },
          });
        }
        case "mentionAttach": {
          if (x.mentionAttach) return await x.mentionAttach(message, s, reply);
          const refuse = (reason: string) =>
            reply({ type: "mentionRefused", requestId: message.requestId, reason });
          if (message.kind !== "sortie") return refuse("path");
          const resolved = lastToolOutput(s.view().items);
          if (!resolved.ok) return refuse(resolved.reason);
          return reply({
            type: "mentionAttached",
            requestId: message.requestId,
            kind: message.kind,
            name: resolved.attachment.name,
            text: resolved.attachment.text,
          });
        }
        case "send": {
          const hasFiles = message.attachments !== undefined;
          const generation = x.generation?.() ?? 0;
          const validContext = () =>
            (!hasFiles && !message.requestId) ||
            ((x.trusted?.() ?? true) &&
              visible() &&
              (!hasFiles || !s.view().busy) &&
              !s.view().stopping &&
              !s.view().readonly &&
              !s.view().noProvider &&
              message.conversation === s.view().conversation &&
              generation === (x.generation?.() ?? 0));
          const result = (accepted: boolean) => {
            if (hasFiles)
              reply({ type: "attachmentResult", requestId: message.requestId, accepted });
            else if (message.requestId)
              reply({ type: "sendResult", requestId: message.requestId, accepted });
          };
          if (!validContext()) {
            result(false);
            return;
          }
          try {
            const sections = x.prepareSend ? await x.prepareSend(message, { id, reply }) : [];
            if (sections === null || !validContext()) {
              result(false);
              return;
            }
            const text = message.text.trim() ? message.text : "Analyse les fichiers joints.";
            const context = withTerminalContext(text, sections);
            const files = message.attachments ?? [];
            const texts = files.filter((file) => "text" in file);
            const images = files.filter((file) => "mimeType" in file);
            const accepted = await s.send(
              hasFiles ? attachmentMessage(message.text, message.attachments ?? []) : message.text,
              texts.length ? withAttachments(context, texts) : context,
              message.research === true,
              images,
            );
            result(accepted);
          } catch (error) {
            result(false);
            throw error;
          }
          return;
        }
        case "stop":
          return s.stop();
        case "reset":
          return s.reset();
        case "approve":
          return await s.approve(message.toolUseId, message.choice);
        case "timelinePage":
          return await s.timelinePage(message.direction);
        case "timelineExchange":
          return await s.timelineExchange(message.direction, message.id, message.source);
        case "historyRefresh":
          return await s.refreshHistoryProjects();
        case "historyOpen":
          return await s.openConversation(message.id);
        case "historyResume":
          if (x.beforeResume && !(await x.beforeResume(s, id))) return;
          return s.resumeConversation();
        case "historyRename":
          return s.renameConversation(message.id, message.title);
        case "historyDelete":
          return await s.deleteConversation(message.id);
        case "historyClear":
          return await s.clearHistory();
        case "watch":
          return x.watch ? x.watch(message.toolUseId) : unavailable();
        case "openKillchain":
          return x.openKillchain ? x.openKillchain() : unavailable();
        case "exportChat":
          return x.exportChat ? await x.exportChat(id) : unavailable();
        case "openMonitor":
          return x.openMonitor ? x.openMonitor() : unavailable();
        case "exportText":
          return;
      }
    } catch (error) {
      deps.reportError(formatError(error, getUiLocale()));
    }
  };
}

// ---- Chat complet sur un hôte sans VS Code --------------------------------------------------

/** Identifiant du chat unique d'un hôte web. */
export const HOST_CHAT_ID = "sidebar";

export interface HostChatOptions {
  host: Host;
  /** Dossier de travail du moteur (espace de travail de l'hôte). */
  cwd: string;
  enginePath: string;
  engineArgs: string[];
  /** Dossier des données de l'hôte : les journaux du chat vont dans `<dataDir>/runs`. */
  dataDir: string;
  /** Sortie d'erreur du moteur, déjà masquée. */
  onLog?(text: string): void;
  /** Substitution du contrôleur du moteur (tests). */
  createController?(options: EngineControllerOptions): EngineController;
}

/** Réglages machine validés de l'hôte (même lecture pour le chat et pour les sessions de task). */
export function hostChatSettings(host: Host): ChatSettings {
  const get = (key: string) => host.settings.get(key);
  return { capabilities: capabilitySettings(get), providerCatalog: [], ...resolveSettings(get) };
}

/** Ce que chaque session d'un hôte sans VS Code choisit elle-même : tout le reste est commun. */
export type HostSessionDeps = Omit<
  ChatSessionDeps,
  "readSettings" | "getToken" | "requireProvider" | "confirmAlways" | "readHistoryProjects"
> &
  Partial<Pick<ChatSessionDeps, "confirmAlways" | "readHistoryProjects">>;

/**
 * Fabrique d'une session d'agent d'un hôte sans barre latérale : mêmes réglages machine, même coffre
 * de jetons (Claude seul, sans moteur OpenCode embarqué), fournisseur exigé. Le chat web et les tasks
 * (ADR 0058) l'utilisent chacun pour sa propre session : rien n'est partagé entre deux sessions que
 * ce que l'appelant leur donne (Bypass, stockage, historique, dossier des journaux).
 */
export function createHostSession(host: Host, deps: HostSessionDeps): ChatSession {
  return createChatSession({
    readSettings: () => hostChatSettings(host),
    getToken: async (provider = "claude") =>
      provider === "claude" ? readClaudeToken(host) : undefined,
    requireProvider: true,
    readHistoryProjects: async () =>
      (await readProjects(defaultConfigDir())) ?? { activeId: null, projects: [] },
    confirmAlways: (text) => host.dialogs.confirm(text, { confirmLabel: t("Toujours autoriser") }),
    ...deps,
  });
}

/**
 * Chat d'un hôte sans barre latérale ni panneaux (serveur web) : une seule session, créée au premier
 * message, qui pousse ses vues par `host.postToView("chat", …)`. Le Bypass vit en mémoire avec elle
 * et disparaît à `dispose`. Les fonctions propres à VS Code répondent « indisponible ».
 */
export function createHostChat(options: HostChatOptions) {
  const { host } = options;
  let session: ChatSession | undefined;
  let bypass: ReturnType<typeof createBypassHost> | undefined;
  const readSettings = (): ChatSettings => hostChatSettings(host);
  const getBypass = () => {
    bypass ??= createBypassHost({
      clock: {
        now: () => Date.now(),
        schedule: (fn, delayMs) => setTimeout(fn, delayMs),
        cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      },
      onChange: (push) => void host.postToView("chat", push),
    });
    return bypass;
  };
  const getSession = (): ChatSession => {
    if (session) return session;
    const cwd = options.cwd;
    const { index } = createSharedHistoryIndex({
      get: (key) => host.state.get(key),
      set: (key, value) => host.state.update(key, value),
      keys: () => [],
    });
    session = createHostSession(host, {
      cwd,
      enginePath: options.enginePath,
      engineArgs: options.engineArgs,
      bypass: getBypass(),
      prefsKey: `redwidow.prefs.chat.${HOST_CHAT_ID}`,
      learningKey: `redwidow.learning.${HOST_CHAT_ID}`,
      store: {
        get: (key) => host.state.get(key),
        set: (key, value) => host.state.update(key, value),
      },
      history: {
        key: GLOBAL_HISTORY_KEY,
        owner: HOST_CHAT_ID,
        maxEntries: SHARED_HISTORY_MAX_ENTRIES,
        index,
        files: createSharedJournalFiles(join(options.dataDir, "runs"), []),
        confirmDelete: (text) => host.dialogs.confirm(text, { confirmLabel: t("Supprimer") }),
      },
      onView: (view: ChatView) =>
        void host.postToView("chat", { type: "view", view, chatId: HOST_CHAT_ID }),
      ...(options.onLog === undefined ? {} : { onLog: options.onLog }),
      ...(options.createController === undefined
        ? {}
        : { createController: options.createController }),
    });
    return session;
  };
  const handler = createChatMessageHandler({
    host,
    session: getSession,
    readSettings,
    bypass: getBypass,
    locale: () => ({ type: "locale", locale: getUiLocale() }),
    // Connexion du compte : saisie masquée par les dialogues d'hôte, jeton chiffré dans le coffre.
    openProviders: async () => {
      if (
        await promptClaudeToken(
          host,
          t("Le jeton est chiffré dans le coffre du serveur et ne revient jamais au navigateur."),
        )
      )
        await getSession().authChanged();
    },
    reportError: (text) => void host.dialogs.warning(text),
  });
  return {
    /** Traite un message déjà validé ou brut (revalidé ici) ; `reply` répond à l'émetteur. */
    handle: (raw: unknown, reply: Reply): Promise<void> =>
      handler(raw, HOST_CHAT_ID, reply, () => true),
    hasSession: () => session !== undefined,
    /** Un tour est en cours : le projet actif ne doit pas changer. */
    busy: (): boolean => session?.view().busy === true,
    /** Arrête le moteur et éteint le Bypass (jamais conservé). */
    dispose(): void {
      session?.dispose();
      session = undefined;
      bypass?.dispose();
      bypass = undefined;
    },
  };
}
