import { isAbsolute } from "node:path";
import {
  type AuthMode,
  type BurpConfig,
  BYPASS_MAX_MS,
  type BypassState,
  type Decision,
  type Effort,
  type EngineEvent,
  type ErrorInfo,
  type IntegrationConfig,
  isBurpConfig,
  isSupervisionLevel,
  MAX_VAULT_KEYS,
  type ModelOption,
  type PendingApproval,
  type PromptImage,
  type ProviderOption,
  parseIntegrations,
  parsePromptImages,
  REASON_CODES,
  type Reason,
  type RememberScope,
  reason,
  type SupervisionLevel,
  type TestAccount,
  testAccountsSchema,
  VAULT_PROVIDER_ID,
  validateEvent,
  vaultEnvName,
} from "@redwidow/core";
import { type ConversationContext, isConversationContext } from "./conversation-context.js";
import { isProvider, type Provider, parseEffort } from "./effort.js";
import { isModelId, parseModelOptions, parseProviderOptions } from "./models.js";
import { type OpencodeProviders, parseOpencodeProviders } from "./opencode-providers.js";

/**
 * Protocole IPC entre l'extension (parent) et le moteur (processus enfant), ADR 0004.
 * Chaque côté valide tout ce qu'il reçoit : un message inconnu, mal formé ou d'une autre
 * version est rejeté (jamais exécuté). Les champs sont exacts : aucune clé supplémentaire
 * n'est acceptée, ce qui ferme aussi la voie à un secret glissé dans un message.
 * Aucun message ne porte de jeton : il n'existe que dans l'environnement de l'enfant.
 */
export const PROTOCOL_VERSION = 1;

/** Plafond d'un texte de consigne (caractères). */
export const MAX_PROMPT_CHARS = 1_000_000;

export interface StartParams {
  testAccounts?: TestAccount[];
  webSearch?: boolean;
  opencodeProviders?: OpencodeProviders;
  integrations?: IntegrationConfig[];
  profile?: string;
  burp?: BurpConfig;
  cwd: string;
  provider?: Provider;
  model?: string;
  effort?: Effort;
  variant?: string;
  /** Niveau d'encadrement du chat ; absent : `standard`. */
  supervision?: SupervisionLevel;
  conversationContext?: ConversationContext;
  maxTurns?: number;
  auth?: AuthMode;
  resume?: string;
  maxBudgetUsd?: number;
  systemPrompt?: string;
  /** Mode apprentissage (ADR 0010) : politique dédiée, outils de cours seuls. Absent : comportement habituel. */
  mode?: "learning";
  /** Dossier absolu des journaux (stockage de l'extension, hors du dépôt). */
  journalDir?: string;
  /** Rôle du run dans une campagne multi-agents (ADR 0054) ; absent : aucun outil ni consigne de campagne. */
  multiAgent?: MultiAgentParams;
  /**
   * Clé du coffre choisie par l'hôte (ADR 0056) : fournisseur, NOM de la variable et rang seulement.
   * Jamais la valeur (elle n'est que dans l'environnement de l'enfant), jamais l'empreinte attendue
   * (l'hôte la compare à celle que le moteur annonce). Absent : clé unique ou abonnement (`legacy`).
   */
  vault?: VaultParams;
}

/** Clé du coffre dans un message `start`. */
export interface VaultParams {
  provider: string;
  name: string;
  rank: number;
}

/** Paramètres de lancement d'un run de campagne : `intent` pour un worker seulement. */
export interface MultiAgentParams {
  role: "planner" | "worker";
  intent?: { id: string; title: string; rationale: string; target?: string };
  /** Identifiant de run imposé par l'hôte (nom du journal) ; sinon tiré par le moteur. */
  runId?: string;
}

/** Opérations de campagne demandées par un moteur à l'hôte (ADR 0054, point 5). */
export const CAMPAIGN_OPS = ["openIntents", "status", "closeIntent"] as const;
export type CampaignOp = (typeof CAMPAIGN_OPS)[number];

/** Résumé de fin de run (déjà masqué côté moteur). */
export interface EndedSummary {
  status: "success" | "error";
  turns: number;
  costUsd: number;
  result: string | null;
  /** Tokens d'entrée et de sortie du run, s'ils sont connus (ADR 0054, plafond de campagne). */
  inputTokens?: number;
  outputTokens?: number;
  sessionId?: string;
}

/** Parent → moteur. */
export type ToEngine =
  | ({ v: 1; type: "start" } & StartParams)
  /** Sondage (moteur éphémère, aucune consigne) : demande la liste des modèles puis le moteur sort. */
  | {
      v: 1;
      type: "models";
      cwd: string;
      auth?: AuthMode;
      provider?: Provider;
      opencodeProviders?: OpencodeProviders;
    }
  | { v: 1; type: "prompt"; text: string; research?: boolean; images?: PromptImage[] }
  | { v: 1; type: "answer"; toolUseId: string; decision: Decision; remember?: RememberScope }
  | { v: 1; type: "abort" }
  | { v: 1; type: "dispose" }
  /**
   * État du Bypass (ADR 0006, décision 6) : instants absolus, `seq` strictement croissant par moteur.
   * `null` = inactif. Le moteur n'en garde qu'un miroir en lecture.
   */
  | { v: 1; type: "bypass"; seq: number; state: BypassState | null }
  /** Réponse de l'hôte à une requête `campaign` du moteur : `value` si `ok`, sinon `reason`. */
  | {
      v: 1;
      type: "campaignResult";
      id: string;
      ok: boolean;
      value?: unknown;
      reason?: ErrorInfo;
    };

/** Moteur → parent. */
export type FromEngine =
  | { v: 1; type: "ready" }
  | { v: 1; type: "started"; runId: string; policySource: string | null; warning?: Reason }
  | { v: 1; type: "models"; models: ModelOption[]; providers?: ProviderOption[] }
  | { v: 1; type: "event"; event: EngineEvent }
  | { v: 1; type: "missionContext"; runId: string; text: string }
  | { v: 1; type: "approval"; approval: PendingApproval }
  | { v: 1; type: "ended"; summary: EndedSummary }
  | { v: 1; type: "error"; reason: ErrorInfo }
  /**
   * Dossier du projet absent du partage du conteneur (ADR 0052, point 5) : le tour est refusé avant
   * toute action d'agent. Message structuré pour l'hôte ; l'erreur texte part séparément (`error`).
   */
  | {
      v: 1;
      type: "mountIssue";
      code: "project.workspaceNotMounted";
      container: string;
      mounted: string;
      projectId: string;
      projectName: string;
    }
  /** Accusé du miroir : `state` est l'état réellement retenu (`null` si inactif ou refusé). */
  | { v: 1; type: "bypassAck"; seq: number; state: BypassState | null }
  /** Requête de campagne (ADR 0054) : l'hôte, seul coordinateur, répond par `campaignResult`. */
  | { v: 1; type: "campaign"; id: string; op: CampaignOp; args: Record<string, unknown> };

export type Parsed<T> = { ok: true; message: T } | { ok: false; reason: Reason };

type Obj = Record<string, unknown>;

const bad = (field: string, why = "invalid"): Parsed<never> => ({
  ok: false,
  reason: reason("ipc.invalidMessage", { field, reason: why }),
});

const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Clés autorisées par type de message : toute autre clé rejette le message. */
function onlyKeys(obj: Obj, allowed: readonly string[]): string | null {
  return Object.keys(obj).find((k) => !allowed.includes(k)) ?? null;
}

/** Contrôle commun : objet, version, type connu. Renvoie l'objet et son type, ou le rejet. */
function envelope(raw: unknown, types: readonly string[]): Parsed<{ obj: Obj; type: string }> {
  if (!isObj(raw)) return bad("message", "notObject");
  if (raw.v !== PROTOCOL_VERSION) {
    return {
      ok: false,
      reason: reason("ipc.unsupportedVersion", {
        version: isFiniteNumber(raw.v) ? raw.v : -1,
        known: PROTOCOL_VERSION,
      }),
    };
  }
  if (!isString(raw.type) || !types.includes(raw.type)) return bad("type", "unknown");
  return { ok: true, message: { obj: raw, type: raw.type } };
}

const START_KEYS = [
  "v",
  "type",
  "cwd",
  "model",
  "provider",
  "opencodeProviders",
  "effort",
  "variant",
  "supervision",
  "conversationContext",
  "maxTurns",
  "auth",
  "resume",
  "maxBudgetUsd",
  "systemPrompt",
  "mode",
  "journalDir",
  "burp",
  "integrations",
  "profile",
  "webSearch",
  "testAccounts",
  "multiAgent",
  "vault",
] as const;

/** Valide `vault` : fournisseur, nom de variable cohérent avec lui, rang de 1 à 10. */
function validVault(value: unknown): boolean {
  if (!isObj(value) || onlyKeys(value, ["provider", "name", "rank"]) !== null) return false;
  if (!isString(value.provider) || !VAULT_PROVIDER_ID.test(value.provider)) return false;
  if (typeof value.rank !== "number" || !Number.isInteger(value.rank)) return false;
  if (value.rank < 1 || value.rank > MAX_VAULT_KEYS) return false;
  try {
    return value.name === vaultEnvName(value.provider);
  } catch {
    return false;
  }
}

/** Valide un état du Bypass : `null`, ou bornes entières de 1 minute à `BYPASS_MAX_MS`, ou sans échéance. */
function validBypassState(value: unknown): boolean {
  if (value === null) return true;
  if (!isObj(value) || onlyKeys(value, ["since", "expiresAt"]) !== null) return false;
  const { since, expiresAt } = value;
  if (typeof since !== "number" || (expiresAt !== null && typeof expiresAt !== "number"))
    return false;
  if (!Number.isSafeInteger(since) || (expiresAt !== null && !Number.isSafeInteger(expiresAt)))
    return false;
  return expiresAt === null || (expiresAt - since >= 60_000 && expiresAt - since <= BYPASS_MAX_MS);
}

/** Numéro de séquence : entier sûr strictement positif. */
const validSeq = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

const MULTI_AGENT_RUN_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** Valide `multiAgent` : le worker porte son intention, le planificateur n'en a pas. */
function validMultiAgent(value: unknown): boolean {
  if (!isObj(value) || onlyKeys(value, ["role", "intent", "runId"]) !== null) return false;
  if (value.runId !== undefined && !(isString(value.runId) && MULTI_AGENT_RUN_ID.test(value.runId)))
    return false;
  if (value.role === "planner") return value.intent === undefined;
  if (value.role !== "worker") return false;
  const intent = value.intent;
  return (
    isObj(intent) &&
    onlyKeys(intent, ["id", "title", "rationale", "target"]) === null &&
    isString(intent.id) &&
    intent.id !== "" &&
    intent.id.length <= 100 &&
    isString(intent.title) &&
    intent.title.length <= 1000 &&
    isString(intent.rationale) &&
    intent.rationale.length <= 8000 &&
    (intent.target === undefined || (isString(intent.target) && intent.target.length <= 253))
  );
}

/** Taille JSON d'une charge de campagne, plafonnée (échec fermé si non sérialisable). */
const MAX_CAMPAIGN_JSON = 1_000_000;
function jsonWithin(value: unknown): boolean {
  try {
    return (JSON.stringify(value) ?? "").length <= MAX_CAMPAIGN_JSON;
  } catch {
    return false;
  }
}

/** Valide un message reçu par le moteur. */
export function parseToEngine(raw: unknown): Parsed<ToEngine> {
  const env = envelope(raw, [
    "start",
    "models",
    "prompt",
    "answer",
    "abort",
    "dispose",
    "bypass",
    "campaignResult",
  ]);
  if (!env.ok) return env;
  const { obj, type } = env.message;
  const extra = (keys: readonly string[]) => onlyKeys(obj, keys);
  let unexpected: string | null;
  if (obj.provider !== undefined && !isProvider(obj.provider)) return bad("provider");
  if (
    obj.opencodeProviders !== undefined &&
    (obj.provider !== "opencode" || !parseOpencodeProviders(obj.opencodeProviders))
  )
    return bad("opencodeProviders");
  switch (type) {
    case "start": {
      if (
        obj.testAccounts !== undefined &&
        (!testAccountsSchema.safeParse(obj.testAccounts).success || obj.mode === "learning")
      )
        return bad("testAccounts");
      if (obj.webSearch !== undefined && typeof obj.webSearch !== "boolean")
        return bad("webSearch");
      if (
        obj.multiAgent !== undefined &&
        (!validMultiAgent(obj.multiAgent) || obj.mode === "learning")
      )
        return bad("multiAgent");
      if (obj.vault !== undefined && !validVault(obj.vault)) return bad("vault");
      unexpected = extra(START_KEYS);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!isString(obj.cwd) || obj.cwd === "" || !isAbsolute(obj.cwd)) return bad("cwd");
      for (const key of ["resume", "systemPrompt"] as const) {
        if (obj[key] !== undefined && !isString(obj[key])) return bad(key);
      }
      // Mode : valeur exacte "learning" ; la consigne système ne vient alors jamais de l'UI.
      if (obj.mode !== undefined) {
        if (obj.mode !== "learning" || obj.systemPrompt !== undefined) return bad("mode");
      }
      if (
        obj.integrations !== undefined &&
        (!parseIntegrations(obj.integrations) || obj.mode === "learning")
      )
        return bad("integrations");
      if (
        obj.profile !== undefined &&
        (typeof obj.profile !== "string" ||
          !["mentor", "bug-bounty", "out-of-box", "red-team", "htb"].includes(obj.profile))
      )
        return bad("profile");
      if (obj.burp !== undefined && (!isBurpConfig(obj.burp) || obj.mode === "learning"))
        return bad("burp");
      if (obj.journalDir !== undefined) {
        if (
          !isString(obj.journalDir) ||
          !isAbsolute(obj.journalDir) ||
          obj.journalDir.length > 1024
        )
          return bad("journalDir");
      }
      if (obj.model !== undefined && !isModelId(obj.model)) return bad("model");
      if (obj.effort !== undefined && parseEffort(obj.effort) === null) return bad("effort");
      if (obj.supervision !== undefined && !isSupervisionLevel(obj.supervision))
        return bad("supervision");
      if (
        obj.variant !== undefined &&
        (typeof obj.variant !== "string" ||
          !/^[A-Za-z0-9_.-]{1,64}$/.test(obj.variant) ||
          obj.effort !== undefined ||
          obj.provider === "claude" ||
          obj.provider === undefined)
      )
        return bad("variant");
      if (
        obj.conversationContext !== undefined &&
        (!isConversationContext(obj.conversationContext) || obj.resume !== undefined)
      )
        return bad("conversationContext");
      if (
        obj.maxTurns !== undefined &&
        !(isFiniteNumber(obj.maxTurns) && Number.isInteger(obj.maxTurns) && obj.maxTurns > 0)
      ) {
        return bad("maxTurns");
      }
      if (obj.maxBudgetUsd !== undefined) {
        if (!isFiniteNumber(obj.maxBudgetUsd) || obj.maxBudgetUsd <= 0) return bad("maxBudgetUsd");
      }
      if (
        obj.auth !== undefined &&
        !["auto", "subscription", "api-key"].includes(String(obj.auth))
      ) {
        return bad("auth");
      }
      return { ok: true, message: obj as ToEngine };
    }
    case "models":
      unexpected = extra(["v", "type", "cwd", "auth", "provider", "opencodeProviders"]);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!isString(obj.cwd) || obj.cwd === "" || !isAbsolute(obj.cwd)) return bad("cwd");
      if (
        obj.auth !== undefined &&
        !["auto", "subscription", "api-key"].includes(String(obj.auth))
      ) {
        return bad("auth");
      }
      return { ok: true, message: obj as ToEngine };
    case "prompt":
      unexpected = extra(["v", "type", "text", "research", "images"]);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!isString(obj.text) || obj.text === "" || obj.text.length > MAX_PROMPT_CHARS) {
        return bad("text");
      }
      if (obj.research !== undefined && typeof obj.research !== "boolean") return bad("research");
      if (obj.images !== undefined && parsePromptImages(obj.images) === null) return bad("images");
      return { ok: true, message: obj as ToEngine };
    case "answer":
      unexpected = extra(["v", "type", "toolUseId", "decision", "remember"]);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!isString(obj.toolUseId) || obj.toolUseId === "") return bad("toolUseId");
      if (obj.decision !== "allow" && obj.decision !== "deny") return bad("decision");
      if (
        obj.remember !== undefined &&
        !["once", "session", "always"].includes(String(obj.remember))
      ) {
        return bad("remember");
      }
      return { ok: true, message: obj as ToEngine };
    case "bypass":
      unexpected = extra(["v", "type", "seq", "state"]);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!validSeq(obj.seq)) return bad("seq");
      if (!validBypassState(obj.state)) return bad("state");
      return { ok: true, message: obj as ToEngine };
    case "campaignResult":
      unexpected = extra(["v", "type", "id", "ok", "value", "reason"]);
      if (unexpected) return bad(unexpected, "unexpected");
      if (!isString(obj.id) || obj.id === "" || obj.id.length > 100) return bad("id");
      if (typeof obj.ok !== "boolean") return bad("ok");
      if (obj.ok) {
        if (obj.reason !== undefined || obj.value === undefined || !jsonWithin(obj.value))
          return bad("value");
      } else if (obj.value !== undefined || !validReason(obj.reason)) return bad("reason");
      return { ok: true, message: obj as ToEngine };
    default:
      unexpected = extra(["v", "type"]);
      if (unexpected) return bad(unexpected, "unexpected");
      return { ok: true, message: obj as ToEngine };
  }
}

/** Valide un motif (code connu, paramètres chaîne/nombre, cause imbriquée bornée). */
function validReason(value: unknown, depth = 0): boolean {
  if (!isObj(value) || depth > 4) return false;
  if (onlyKeys(value, ["code", "params", "cause", "message"]) !== null) return false;
  if (!isString(value.code) || !(REASON_CODES as readonly string[]).includes(value.code)) {
    return false;
  }
  if (value.params !== undefined) {
    if (!isObj(value.params)) return false;
    if (!Object.values(value.params).every((p) => isString(p) || isFiniteNumber(p))) return false;
  }
  // Le message brut n'existe que pour `error.unknown`.
  if (value.message !== undefined && (!isString(value.message) || value.code !== "error.unknown")) {
    return false;
  }
  return value.cause === undefined || validReason(value.cause, depth + 1);
}

function validApproval(value: unknown): boolean {
  if (!isObj(value)) return false;
  if (onlyKeys(value, ["toolUseId", "tool", "input", "verdict"]) !== null) return false;
  if (!isString(value.toolUseId) || !isString(value.tool) || !isObj(value.input)) return false;
  const verdict = value.verdict;
  if (!isObj(verdict) || onlyKeys(verdict, ["decision", "reason", "rule"]) !== null) return false;
  return (
    ["allow", "ask", "deny"].includes(String(verdict.decision)) &&
    validReason(verdict.reason) &&
    (verdict.rule === null || Number.isInteger(verdict.rule))
  );
}

function validSummary(value: unknown): boolean {
  if (!isObj(value)) return false;
  if (
    onlyKeys(value, [
      "status",
      "turns",
      "costUsd",
      "result",
      "inputTokens",
      "outputTokens",
      "sessionId",
    ]) !== null
  )
    return false;
  return (
    (value.status === "success" || value.status === "error") &&
    isFiniteNumber(value.turns) &&
    isFiniteNumber(value.costUsd) &&
    (value.result === null || isString(value.result)) &&
    (value.inputTokens === undefined || isFiniteNumber(value.inputTokens)) &&
    (value.outputTokens === undefined || isFiniteNumber(value.outputTokens)) &&
    (value.sessionId === undefined || isString(value.sessionId))
  );
}

/** Valide un message reçu par l'extension. */
export function parseFromEngine(raw: unknown): Parsed<FromEngine> {
  const env = envelope(raw, [
    "ready",
    "started",
    "models",
    "event",
    "missionContext",
    "approval",
    "ended",
    "error",
    "mountIssue",
    "bypassAck",
    "campaign",
  ]);
  if (!env.ok) return env;
  const { obj, type } = env.message;
  const unexpected = onlyKeys(
    obj,
    {
      ready: ["v", "type"],
      started: ["v", "type", "runId", "policySource", "warning"],
      models: ["v", "type", "models", "providers"],
      event: ["v", "type", "event"],
      missionContext: ["v", "type", "runId", "text"],
      approval: ["v", "type", "approval"],
      ended: ["v", "type", "summary"],
      error: ["v", "type", "reason"],
      mountIssue: ["v", "type", "code", "container", "mounted", "projectId", "projectName"],
      bypassAck: ["v", "type", "seq", "state"],
      campaign: ["v", "type", "id", "op", "args"],
    }[type] as string[],
  );
  if (unexpected) return bad(unexpected, "unexpected");
  const ok = { ok: true, message: obj as FromEngine } as const;
  switch (type) {
    case "mountIssue":
      return obj.code === "project.workspaceNotMounted" &&
        [obj.container, obj.mounted, obj.projectId, obj.projectName].every(
          (value) => isString(value) && value.length <= 4096,
        )
        ? ok
        : bad("mountIssue");
    case "missionContext":
      if (
        !isString(obj.runId) ||
        obj.runId.length > 200 ||
        !isString(obj.text) ||
        obj.text.length > 24000
      )
        return bad("missionContext");
      try {
        const snapshot: unknown = JSON.parse(obj.text);
        return isObj(snapshot) &&
          snapshot.version === 1 &&
          snapshot.runId === obj.runId &&
          isString(snapshot.prompt) &&
          snapshot.prompt.length <= 4000 &&
          Array.isArray(snapshot.observations) &&
          snapshot.observations.length <= 128
          ? ok
          : bad("missionContext");
      } catch {
        return bad("missionContext");
      }
    case "started":
      if (!isString(obj.runId)) return bad("runId");
      if (obj.policySource !== null && !isString(obj.policySource)) return bad("policySource");
      if (obj.warning !== undefined && !validReason(obj.warning)) return bad("warning");
      return ok;
    case "models":
      return parseModelOptions(obj.models) &&
        (obj.providers === undefined || parseProviderOptions(obj.providers))
        ? ok
        : bad("models");
    case "event": {
      const invalid = validateEvent(obj.event);
      return invalid ? bad("event", invalid.code) : ok;
    }
    case "approval":
      return validApproval(obj.approval) ? ok : bad("approval");
    case "ended":
      return validSummary(obj.summary) ? ok : bad("summary");
    case "error":
      return validReason(obj.reason) ? ok : bad("reason");
    case "bypassAck":
      if (!validSeq(obj.seq)) return bad("seq");
      return validBypassState(obj.state) ? ok : bad("state");
    case "campaign":
      if (!isString(obj.id) || obj.id === "" || obj.id.length > 100) return bad("id");
      if (!(CAMPAIGN_OPS as readonly string[]).includes(String(obj.op))) return bad("op");
      return isObj(obj.args) && jsonWithin(obj.args) ? ok : bad("args");
    default:
      return ok;
  }
}
