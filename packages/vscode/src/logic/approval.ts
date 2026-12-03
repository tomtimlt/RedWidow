import {
  isRememberable,
  isSupervisionLevel,
  type PendingApproval,
  SUBAGENTS_MAX_ITEMS,
  type SupervisionLevel,
  stripControl,
} from "@redwidow/core";
import { formatReason, getUiLocale, type Locale, t } from "@redwidow/messages";
import { type Attachment, parseAttachments } from "./attachments.js";
import {
  type CapabilityToggle,
  isCapabilityId,
  parseCapabilityToggle,
} from "./chat-capabilities.js";
import { isProvider, type Provider } from "./effort.js";
import { MENTION_KINDS, MENTION_MAX_QUERY, type MentionKind } from "./mentions.js";
import { summarizeInput, toolLabel } from "./present.js";

/** Plafond du texte d'entrée d'outil affiché dans une carte (caractères). */
export const MAX_DETAIL_CHARS = 4000;

/** Choix de l'utilisateur sur une carte. Pas de « tout autoriser » : il n'existe pas. */
export type Choice = "once" | "deny" | "always";

/** Carte d'approbation affichée dans la webview : tout le texte est déjà neutralisé. */
export interface ApprovalCard {
  toolUseId: string;
  tool: string;
  /** Nom lisible de l'outil et résumé d'une ligne de l'action (pour la carte). */
  label: string;
  labelByLocale?: Readonly<Record<Locale, string>>;
  summary: string;
  detail: string;
  reason: string;
  reasonByLocale?: Readonly<Record<Locale, string>>;
  /** « Toujours » est proposé seulement si le verdict est mémorisable (prédicat du cœur). */
  canRemember: boolean;
  /** Confirmation native en cours ; aucune autorisation n’est encore accordée. */
  confirming?: boolean;
  /**
   * Identifiant du sous-agent demandeur (ADR 0054), neutralisé. Ne sert qu'à résoudre `agent` : la vue
   * (`ChatState.view`) le remplace par le nom.
   */
  agentId?: string;
  /** Nom du sous-agent demandeur ; `""` s'il est inconnu (affichage générique). Absent : appel de l'agent principal. */
  agent?: string;
}

/** Texte non fiable destiné à l'affichage : contrôles et bidi retirés (`stripControl` du cœur), plafonné. */
export function cleanText(text: string, max = MAX_DETAIL_CHARS): string {
  const clean = stripControl(text);
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/** Entrée d'un outil sous forme affichable (commande Bash telle quelle, sinon JSON). */
export function describeInput(input: Record<string, unknown>, max = MAX_DETAIL_CHARS): string {
  const text = typeof input.command === "string" ? input.command : JSON.stringify(input);
  return cleanText(text, max);
}

export function toCard(pending: PendingApproval): ApprovalCard {
  const tool = cleanText(pending.tool, 200);
  return {
    toolUseId: pending.toolUseId,
    tool,
    label: toolLabel(tool),
    labelByLocale: { fr: toolLabel(tool, "fr"), en: toolLabel(tool, "en") },
    summary: summarizeInput(pending.input, 200),
    detail: describeInput(pending.input),
    reason: cleanText(formatReason(pending.verdict.reason, getUiLocale()), 1000),
    reasonByLocale: {
      fr: cleanText(formatReason(pending.verdict.reason, "fr"), 1000),
      en: cleanText(formatReason(pending.verdict.reason, "en"), 1000),
    },
    canRemember: pending.verdict.decision === "ask" && isRememberable(pending, pending.verdict),
    ...(pending.agentId !== undefined && { agentId: cleanText(pending.agentId, 200) }),
  };
}

/** Réponse envoyée à la gate, comme la CLI : refuser, une fois, ou « toujours » (la gate reste juge). */
export function answerFor(choice: Choice): {
  decision: "allow" | "deny";
  remember?: "always";
} {
  if (choice === "deny") return { decision: "deny" };
  return choice === "always" ? { decision: "allow", remember: "always" } : { decision: "allow" };
}

/** Texte de la confirmation modale native (hors webview) exigée pour « Toujours ». */
export function alwaysConfirmText(card: ApprovalCard): string {
  return t`Autoriser « ${card.tool} » sans redemander, pour la durée de cette conversation (la persistance sur disque n'est pas encore disponible) ?\n\n${card.detail.slice(0, 300)}`;
}

export const MAX_WEBVIEW_TEXT = 100_000;

export type WebviewMessage =
  | {
      type: "send";
      text: string;
      research?: boolean;
      attachments?: Attachment[];
      requestId?: string;
      conversation?: string;
    }
  | { type: "stop" }
  | { type: "reset" }
  | { type: "ready" }
  /** Chat grisé sans jeton : demande d'ouvrir « définir le jeton ». Aucun champ ; l'hôte seul agit. */
  | { type: "addProvider" }
  | { type: "openSystem" }
  | { type: "openCockpit" }
  | { type: "linkMention" | "ignoreLinkMention"; name: string }
  | { type: "selectProvider"; id: string }
  | { type: "setCapability"; toggle: CapabilityToggle }
  | { type: "setProvider"; provider: Provider }
  /** Valeurs non fiables : l'extension les revalide (liste de modèles, énumération des niveaux). */
  | { type: "setModel"; model: string | null }
  | { type: "setEffort"; effort: string | null }
  | { type: "setVariant"; variant: string | null }
  /** Niveau d'encadrement du chat : énumération stricte, revalidée par la session. */
  | { type: "setSupervision"; supervision: SupervisionLevel }
  | { type: "timelinePage"; direction: "older" | "newer" | "latest" }
  | { type: "timelineExchange"; direction: "older" | "newer"; id: number; source?: string }
  | { type: "historyOpen"; id: string }
  | { type: "historyResume" }
  | { type: "historyRename"; id: string; title: string }
  | { type: "historyDelete"; id: string }
  | { type: "historyClear" }
  | { type: "historyRefresh" }
  | { type: "refreshModels" }
  /** Menu `#` ouvert : l'hôte renvoie la liste des terminaux avec leur dernière commande. */
  | { type: "refreshTerminals" }
  /** Menu `@` : texte recherché (fichiers de l'espace de travail, entrées spéciales). */
  | { type: "mentionQuery"; query: string }
  /** Choix d'une mention à joindre : l'hôte relit et revalide (chemin, plafonds), jamais la webview. */
  | { type: "mentionAttach"; requestId: string; kind: MentionKind; path?: string }
  /** Ouvre la sortie d'un exec en lecture seule. `toolUseId` est celui de la vue, pas une commande. */
  | { type: "watch"; toolUseId: string }
  | { type: "approve"; toolUseId: string; choice: Choice }
  /** Interrupteur du Bypass (ADR 0006) : seul champ, pas de durée (fixée par l'hôte). */
  | { type: "setBypass"; enabled: boolean; durationMs?: number | null }
  /** Mode apprentissage (ADR 0010) de ce chat : seul champ, appliqué au message suivant. */
  | { type: "setLearning"; enabled: boolean }
  /** Mode « Sous-agents » (ADR 0054) de ce chat : seul champ, gelé pendant un tour, appliqué au message suivant. */
  | { type: "setSubagents"; enabled: boolean }
  /**
   * Réponse à la proposition de sous-agents en attente (ADR 0054) : seuls des identifiants, jamais de
   * note (un message tapé pendant la proposition vaut refus, avec ce texte). `[]` : aucun sous-agent.
   * La session revalide l'appartenance des identifiants à la proposition affichée.
   */
  | { type: "answerSubagents"; proposalId: string; selected: string[]; note?: never }
  /** Ouvre la Kill chain en vue plein écran. Aucun champ. */
  | { type: "openKillchain" }
  /** Ouvre le panneau Monitor. Aucun champ : l'hôte seul choisit la colonne. */
  | { type: "openMonitor" }
  | { type: "exportChat" }
  /** Enregistre le contenu visible du Monitor ou d'une Sortie en texte : l'hôte choisit nom et dossier. */
  | { type: "exportText"; text: string };

/** Plafond du texte d'un export de page en lecture seule (le même que `media/viewer.js`). */
export const MAX_EXPORT_TEXT_CHARS = 2_000_000;

/** Valide un message venu de la webview (non fiable) : forme exacte, sinon `null`. */
export function parseWebviewMessage(raw: unknown): WebviewMessage | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  const only = (...allowed: string[]) => Object.keys(m).every((k) => allowed.includes(k));
  switch (m.type) {
    case "send": {
      if (
        typeof m.text !== "string" ||
        m.text.length > MAX_WEBVIEW_TEXT ||
        (m.research !== undefined && typeof m.research !== "boolean")
      )
        return null;
      if (m.attachments === undefined)
        return only("type", "text", "research", "requestId", "conversation") &&
          ((m.requestId === undefined && m.conversation === undefined) ||
            (typeof m.requestId === "string" &&
              /^[a-zA-Z0-9-]{1,80}$/.test(m.requestId) &&
              typeof m.conversation === "string" &&
              /^(?:new:[0-9]{1,12}|[0-9a-f-]{36})$/.test(m.conversation))) &&
          m.text.trim() !== ""
          ? {
              type: "send",
              text: m.text,
              ...(typeof m.requestId === "string" &&
                typeof m.conversation === "string" && {
                  requestId: m.requestId,
                  conversation: m.conversation,
                }),
              ...(typeof m.research === "boolean" && { research: m.research }),
            }
          : null;
      const attachments = parseAttachments(m.attachments);
      return only("type", "text", "research", "attachments", "requestId", "conversation") &&
        attachments !== null &&
        typeof m.requestId === "string" &&
        /^[a-zA-Z0-9-]{1,80}$/.test(m.requestId) &&
        typeof m.conversation === "string" &&
        /^(?:new:[0-9]{1,12}|[0-9a-f-]{36})$/.test(m.conversation)
        ? {
            type: "send",
            text: m.text,
            ...(typeof m.research === "boolean" && { research: m.research }),
            attachments,
            requestId: m.requestId,
            conversation: m.conversation,
          }
        : null;
    }
    case "linkMention":
    case "ignoreLinkMention":
      return only("type", "name") &&
        typeof m.name === "string" &&
        /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(m.name)
        ? { type: m.type, name: m.name }
        : null;
    case "openSystem":
      return only("type") ? { type: "openSystem" } : null;
    case "selectProvider":
      return only("type", "id") && isCapabilityId(m.id)
        ? { type: "selectProvider", id: m.id }
        : null;
    case "setCapability": {
      const { type: _type, ...rest } = m;
      const toggle = parseCapabilityToggle(rest);
      return toggle ? { type: "setCapability", toggle } : null;
    }
    case "setProvider":
      return only("type", "provider") && isProvider(m.provider)
        ? { type: "setProvider", provider: m.provider }
        : null;
    case "setModel":
      return only("type", "model") &&
        (m.model === null || (typeof m.model === "string" && m.model.length <= 200))
        ? { type: "setModel", model: m.model }
        : null;
    case "setEffort":
      return only("type", "effort") &&
        (m.effort === null || (typeof m.effort === "string" && m.effort.length <= 20))
        ? { type: "setEffort", effort: m.effort }
        : null;
    case "setSupervision":
      return only("type", "supervision") && isSupervisionLevel(m.supervision)
        ? { type: "setSupervision", supervision: m.supervision }
        : null;
    case "setVariant":
      return only("type", "variant") &&
        (m.variant === null ||
          (typeof m.variant === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(m.variant)))
        ? { type: "setVariant", variant: m.variant }
        : null;
    case "timelineExchange":
      return only("type", "direction", "id", "source") &&
        (m.direction === "older" || m.direction === "newer") &&
        Number.isSafeInteger(m.id) &&
        (m.id as number) > 0 &&
        (m.source === undefined || (typeof m.source === "string" && m.source.length <= 256))
        ? {
            type: "timelineExchange",
            direction: m.direction,
            id: m.id as number,
            ...(typeof m.source === "string" && { source: m.source }),
          }
        : null;
    case "timelinePage":
      return only("type", "direction") &&
        ["older", "newer", "latest"].includes(m.direction as string)
        ? { type: "timelinePage", direction: m.direction as "older" | "newer" | "latest" }
        : null;
    case "historyOpen":
    case "historyDelete":
      return only("type", "id") && typeof m.id === "string" && m.id.length <= 64
        ? { type: m.type, id: m.id }
        : null;
    case "historyRename":
      return only("type", "id", "title") &&
        typeof m.id === "string" &&
        m.id.length <= 64 &&
        typeof m.title === "string" &&
        m.title.length <= 1000
        ? { type: "historyRename", id: m.id, title: m.title }
        : null;
    case "mentionQuery":
      return only("type", "query") &&
        typeof m.query === "string" &&
        m.query.length <= MENTION_MAX_QUERY
        ? { type: "mentionQuery", query: m.query }
        : null;
    case "mentionAttach": {
      if (
        !only("type", "requestId", "kind", "path") ||
        typeof m.requestId !== "string" ||
        !/^[a-zA-Z0-9-]{1,80}$/.test(m.requestId) ||
        typeof m.kind !== "string" ||
        !(MENTION_KINDS as readonly string[]).includes(m.kind)
      )
        return null;
      const kind = m.kind as MentionKind;
      if (kind === "file")
        return typeof m.path === "string" && m.path !== "" && m.path.length <= 1024
          ? { type: "mentionAttach", requestId: m.requestId, kind, path: m.path }
          : null;
      return m.path === undefined ? { type: "mentionAttach", requestId: m.requestId, kind } : null;
    }
    case "stop":
    case "reset":
    case "refreshModels":
    case "refreshTerminals":
    case "historyResume":
    case "historyClear":
    case "historyRefresh":
    case "addProvider":
    case "ready":
    case "openKillchain":
    case "exportChat":
    case "openMonitor":
    case "openCockpit":
      return only("type") ? { type: m.type } : null;
    case "exportText":
      return only("type", "text") &&
        typeof m.text === "string" &&
        m.text.length > 0 &&
        m.text.length <= MAX_EXPORT_TEXT_CHARS
        ? { type: "exportText", text: m.text }
        : null;
    case "setBypass":
      return only("type", "enabled", "durationMs") &&
        typeof m.enabled === "boolean" &&
        (m.durationMs === undefined ||
          m.durationMs === null ||
          (typeof m.durationMs === "number" &&
            Number.isSafeInteger(m.durationMs) &&
            m.durationMs >= 60_000 &&
            m.durationMs <= 48 * 60 * 60 * 1000))
        ? {
            type: "setBypass",
            enabled: m.enabled,
            ...(m.durationMs === undefined ? {} : { durationMs: m.durationMs as number | null }),
          }
        : null;
    case "setLearning":
      return only("type", "enabled") && typeof m.enabled === "boolean"
        ? { type: "setLearning", enabled: m.enabled }
        : null;
    case "setSubagents":
      return only("type", "enabled") && typeof m.enabled === "boolean"
        ? { type: "setSubagents", enabled: m.enabled }
        : null;
    case "answerSubagents": {
      const shortId = (value: unknown): value is string =>
        typeof value === "string" && value.length >= 1 && value.length <= 200;
      return only("type", "proposalId", "selected") &&
        shortId(m.proposalId) &&
        Array.isArray(m.selected) &&
        m.selected.length <= SUBAGENTS_MAX_ITEMS &&
        m.selected.every(shortId) &&
        new Set(m.selected).size === m.selected.length
        ? { type: "answerSubagents", proposalId: m.proposalId, selected: [...m.selected] }
        : null;
    }
    case "watch":
      return only("type", "toolUseId") &&
        typeof m.toolUseId === "string" &&
        m.toolUseId.length > 0 &&
        m.toolUseId.length <= 200
        ? { type: "watch", toolUseId: m.toolUseId }
        : null;
    case "approve":
      return only("type", "toolUseId", "choice") &&
        typeof m.toolUseId === "string" &&
        m.toolUseId !== "" &&
        (m.choice === "once" || m.choice === "deny" || m.choice === "always")
        ? { type: "approve", toolUseId: m.toolUseId, choice: m.choice }
        : null;
    default:
      return null;
  }
}
