import { isAbsolute } from "node:path";
import {
  type AuditReview,
  auditReviewSchema,
  type EngineEvent,
  type TestAccount,
  testAccountSchema,
} from "@redwidow/core";
import { t } from "@redwidow/messages";
import { isCapabilityId } from "./chat-capabilities.js";
import { type FreeGuideKey, isFreeGuideKey } from "./free-guide.js";
import { isPalette, type Palette } from "./palette.js";
import { isTerminalPrompt, type TerminalPrompt } from "./terminal-prompt.js";

/** Pages des réglages, dans l'ordre de la barre des captures. */
export const STUDIO_PAGES = [
  "project",
  "accounts",
  "containers",
  "killchain",
  "audit",
  "integrations",
  "providers",
  "atlas",
  "system",
  "appearance",
] as const;

export type StudioPage = (typeof STUDIO_PAGES)[number];

/** Rubrique de navigation : réglages propres à l'engagement actif, ou communs à tous les projets. */
export type StudioGroup = "project" | "global";

const GROUPS: Record<StudioPage, StudioGroup> = {
  project: "project",
  accounts: "project",
  containers: "project",
  killchain: "project",
  audit: "project",
  integrations: "project",
  providers: "global",
  system: "global",
  appearance: "global",
  atlas: "global",
};

export function studioGroup(page: StudioPage): StudioGroup {
  return GROUPS[page];
}

const LABELS: Record<StudioPage, string> = {
  project: "Projet",
  accounts: "Comptes de test",
  containers: "Conteneurs",
  atlas: "Atlas",
  killchain: "Kill chain",
  audit: "Audit",
  integrations: "Intégrations",
  providers: "Fournisseurs",
  system: "Système",
  appearance: "Apparence",
};

export function studioLabel(page: StudioPage): string {
  return t(LABELS[page]);
}

export function isStudioPage(value: string): value is StudioPage {
  return (STUDIO_PAGES as readonly string[]).includes(value);
}

export type StudioMessage =
  | { type: "ready" | "rendered" }
  | { type: "saveTestAccount"; projectId: string; account: TestAccount }
  | { type: "deleteTestAccount"; projectId: string; label: string }
  | { type: "exportAudit"; projectId: string }
  | { type: "setAuditEnabled"; projectId: string; enabled: boolean }
  | { type: "reviewAuditTest"; projectId: string; testId: string; claim: AuditReview }
  /** Activation d'un fournisseur dans le chat ; skills, MCP et recherche web se règlent dans le chat. */
  | { type: "setCapability"; kind: "provider"; id: string; enabled: boolean }
  | { type: "configureProvider"; id: string }
  | { type: "openFreeGuideLink"; key: FreeGuideKey }
  /** Coffre à clés (ADR 0056) : jamais de valeur de clé ; la saisie passe par la boîte sécurisée de l'hôte. */
  | { type: "vaultAdd"; provider: string }
  | { type: "vaultImportOpencode" }
  | { type: "vaultRemove"; provider: string; id: string }
  | { type: "vaultRename"; provider: string; id: string; label: string }
  | { type: "vaultMove"; provider: string; id: string; direction: "up" | "down" }
  | { type: "testProviderConnection"; id: string }
  | { type: "configureMcp"; id: string }
  | { type: "openEvidence"; projectId: string; id: string }
  | { type: "setPalette"; palette: Palette }
  | { type: "setTerminalPrompt"; value: TerminalPrompt }
  | { type: "setLocale"; locale: "fr" | "en" }
  | { type: "openReport"; projectId: string }
  | { type: "exportKillchain"; projectId: string }
  | { type: "exportReport"; projectId: string }
  | { type: "exportAttackFlow"; projectId: string }
  | { type: "open"; page: StudioPage }
  | { type: "refresh" }
  | { type: "openCockpit" }
  | { type: "openProgram" }
  | { type: "openEngagement" }
  | { type: "unlink" }
  | { type: "openWorkspace" }
  | { type: "arrangePanels" }
  | { type: "prepareMission" }
  | { type: "refreshProviderCatalog" }
  | { type: "configureBurp" }
  | { type: "testBurp" }
  | { type: "activateProject"; projectId: string }
  | { type: "renameProject"; projectId: string }
  | { type: "deleteProject"; projectId: string }
  /** Export `.rwproj` (ADR 0052, point 7) : le fichier est choisi par le sélecteur natif de l'hôte. */
  | { type: "exportProject"; projectId: string }
  /** Import `.rwproj` (ADR 0053) : conteneur choisi dans le formulaire ; l'archive est choisie par l'hôte. */
  | { type: "importProject"; container: string }
  /**
   * Création (ADR 0053) : un projet n'existe que dans un conteneur. Aucun chemin ne vient de la
   * webview : l'hôte relit le dossier partagé du conteneur par docker.
   */
  | { type: "createProject"; name: string; container: string }
  /**
   * Reprise d'un dossier existant sous le partage du conteneur : le dossier est choisi par l'hôte,
   * un nom vide laisse l'hôte le proposer.
   */
  | { type: "adoptProject"; container: string; name: string }
  /** Déplacement confirmé d'un projet « non associé » sous le partage du conteneur ; destination calculée par l'hôte. */
  | { type: "relocateProject"; projectId: string; container: string }
  /** Résumé du projet affiché : l'hôte revalide le projet actif avant l'écriture. */
  | { type: "saveSummary"; projectId: string; text: string }
  /** La cible est relue et confirmée par l'hôte avant toute suppression. */
  | { type: "deleteFinding"; projectId: string; id: string }
  /** Annotation visuelle d'un lien existant ; aucun état de trouvaille n'est modifié. */
  | { type: "setPathEdge"; projectId: string; from: string; to: string; retained: boolean }
  /** Ouvre le dossier de cours : aucun champ, le chemin vient de l'hôte (`coursRoot()`). */
  | { type: "openCours" }
  /** Progression personnelle du cours embarqué, indépendante du projet actif. */
  | { type: "setCourseProgress"; completed: boolean }
  | { type: "courseSource"; id: string }
  | { type: "courseDocument"; id: string }
  | { type: "courseSection"; section: number }
  | { type: "courseBack" }
  | { type: "coursePickDocument" }
  /** Ouvre la Kill chain en vue plein écran (hôte seul). */
  | { type: "openKillchain" }
  /** Aucun champ : l'hôte déduit le chemin du dossier de la fenêtre et exige une modale humaine. */
  | { type: "trustRepoPolicy" };

/** Même règle que le cœur pour un nom de projet : non vide, borné, sans NUL ni retour à la ligne. */
function isProjectName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= 80 && !/[\0\r\n]/.test(name);
}

/** Nom de conteneur venu de la webview : seulement une clé de recherche, l'hôte relit tout le reste. */
function isContainerName(value: unknown): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= 256 && !/\p{Cc}/u.test(value)
  );
}

/** Conteneurs proposés à la création : seulement ceux dont le montage /workspace est un chemin absolu. */
export function creationContainers(
  containers: readonly {
    name: string;
    short: string;
    state: "running" | "stopped";
    workspace?: string;
  }[],
): { name: string; short: string; state: "running" | "stopped"; mount: string }[] {
  return containers.flatMap(({ name, short, state, workspace }) =>
    workspace !== undefined && isAbsolute(workspace)
      ? [{ name, short, state, mount: workspace }]
      : [],
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Longueur maximale d'un libellé de clé du coffre. */
export const MAX_KEY_LABEL = 40;

/** Libellé de clé venu de la webview : rogné, borné, sans caractère de contrôle ; `null` si refusé. */
function keyLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length <= MAX_KEY_LABEL && !/\p{Cc}/u.test(label) ? label : null;
}

/** Identifiant de projet accepté par les messages de la webview. */
export const isStudioProjectId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

/** Valide un message de la webview réglages. */
export function parseStudioMessage(raw: unknown): StudioMessage | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  const keys = Object.keys(m);
  if (m.type === "setTerminalPrompt" && keys.length === 2 && isTerminalPrompt(m.value))
    return { type: m.type, value: m.value };
  const auditProject = isStudioProjectId(m.projectId);
  if (m.type === "saveTestAccount" && keys.length === 3 && auditProject) {
    const account = testAccountSchema.safeParse(m.account);
    return account.success
      ? { type: m.type, projectId: m.projectId as string, account: account.data }
      : null;
  }
  if (
    m.type === "deleteTestAccount" &&
    keys.length === 3 &&
    auditProject &&
    typeof m.label === "string" &&
    /^[A-Z][A-Z0-9_]{0,15}$/.test(m.label)
  )
    return { type: m.type, projectId: m.projectId as string, label: m.label };
  if (m.type === "exportAudit" && keys.length === 2 && auditProject)
    return { type: m.type, projectId: m.projectId as string };
  if (
    m.type === "setAuditEnabled" &&
    keys.length === 3 &&
    auditProject &&
    typeof m.enabled === "boolean"
  )
    return { type: m.type, projectId: m.projectId as string, enabled: m.enabled };
  if (
    m.type === "reviewAuditTest" &&
    keys.length === 4 &&
    auditProject &&
    typeof m.testId === "string" &&
    m.testId.length <= 450 &&
    m.testId.length > 0 &&
    !/[\p{Cc}]/u.test(m.testId)
  ) {
    const claim = auditReviewSchema.safeParse(m.claim);
    if (claim.success)
      return {
        type: m.type,
        projectId: m.projectId as string,
        testId: m.testId,
        claim: claim.data,
      };
  }

  if (
    m.type === "setCapability" &&
    keys.length === 4 &&
    keys.every((k) => ["type", "kind", "id", "enabled"].includes(k)) &&
    m.kind === "provider" &&
    isCapabilityId(m.id) &&
    typeof m.enabled === "boolean"
  )
    return {
      type: m.type,
      kind: "provider",
      id: m.id,
      enabled: m.enabled,
    };
  if (
    (m.type === "configureProvider" ||
      m.type === "testProviderConnection" ||
      m.type === "configureMcp") &&
    keys.length === 2 &&
    isCapabilityId(m.id)
  )
    return { type: m.type, id: m.id };
  if (
    m.type === "openFreeGuideLink" &&
    keys.length === 2 &&
    keys.every((key) => key === "type" || key === "key") &&
    isFreeGuideKey(m.key)
  )
    return { type: "openFreeGuideLink", key: m.key };
  if (
    (m.type === "vaultAdd" ||
      m.type === "vaultRemove" ||
      m.type === "vaultRename" ||
      m.type === "vaultMove") &&
    isCapabilityId(m.provider)
  ) {
    const allowed =
      m.type === "vaultAdd"
        ? ["type", "provider"]
        : m.type === "vaultRemove"
          ? ["type", "provider", "id"]
          : m.type === "vaultRename"
            ? ["type", "provider", "id", "label"]
            : ["type", "provider", "id", "direction"];
    // Liste fermée de champs : un champ `value` ou `key` est refusé.
    if (keys.length !== allowed.length || !keys.every((k) => allowed.includes(k))) return null;
    if (m.type === "vaultAdd") return { type: m.type, provider: m.provider };
    if (typeof m.id !== "string" || !UUID.test(m.id)) return null;
    if (m.type === "vaultRemove") return { type: m.type, provider: m.provider, id: m.id };
    if (m.type === "vaultMove")
      return m.direction === "up" || m.direction === "down"
        ? { type: m.type, provider: m.provider, id: m.id, direction: m.direction }
        : null;
    const label = keyLabel(m.label);
    return label === null ? null : { type: m.type, provider: m.provider, id: m.id, label };
  }
  // Import explicite de la clé OpenCode Zen : aucun champ, la valeur ne transite jamais par la webview.
  if (m.type === "vaultImportOpencode" && keys.length === 1) return { type: "vaultImportOpencode" };
  if (
    m.type === "setLocale" &&
    keys.length === 2 &&
    keys.every((key) => key === "type" || key === "locale") &&
    (m.locale === "fr" || m.locale === "en")
  )
    return { type: "setLocale", locale: m.locale };
  if (
    (m.type === "refreshProviderCatalog" ||
      m.type === "openWorkspace" ||
      m.type === "arrangePanels" ||
      m.type === "prepareMission") &&
    keys.length === 1
  )
    return { type: m.type };
  if (
    m.type === "setPalette" &&
    keys.length === 2 &&
    keys.every((key) => key === "type" || key === "palette") &&
    isPalette(m.palette)
  )
    return { type: "setPalette", palette: m.palette };
  if (
    (m.type === "exportReport" ||
      m.type === "exportAttackFlow" ||
      m.type === "exportKillchain" ||
      m.type === "openReport") &&
    keys.length === 2 &&
    keys.every((key) => key === "type" || key === "projectId") &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId)
  )
    return { type: m.type, projectId: m.projectId };
  if (
    m.type === "setPathEdge" &&
    keys.length === 5 &&
    keys.every((key) => ["type", "projectId", "from", "to", "retained"].includes(key)) &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId) &&
    [m.from, m.to].every(
      (id) =>
        typeof id === "string" && id.trim().length > 0 && id.length <= 200 && !/\p{Cc}/u.test(id),
    ) &&
    m.from !== m.to &&
    typeof m.retained === "boolean"
  )
    return {
      type: "setPathEdge",
      projectId: m.projectId,
      from: m.from as string,
      to: m.to as string,
      retained: m.retained,
    };
  if (m.type === "openCockpit" && keys.length === 1) return { type: "openCockpit" };
  if (m.type === "openProgram" && keys.length === 1) return { type: "openProgram" };
  if (m.type === "openEngagement" && keys.length === 1) return { type: "openEngagement" };
  if ((m.type === "refresh" || m.type === "ready" || m.type === "rendered") && keys.length === 1)
    return { type: m.type };
  if ((m.type === "configureBurp" || m.type === "testBurp") && keys.length === 1)
    return { type: m.type };
  if (m.type === "importProject" && keys.length === 2 && isContainerName(m.container))
    return { type: "importProject", container: m.container };
  if (
    m.type === "relocateProject" &&
    keys.length === 3 &&
    keys.every((key) => ["type", "projectId", "container"].includes(key)) &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId) &&
    isContainerName(m.container)
  )
    return { type: "relocateProject", projectId: m.projectId, container: m.container };
  if (m.type === "unlink" && keys.length === 1) return { type: "unlink" };
  if (m.type === "openCours" && keys.length === 1) return { type: "openCours" };
  if (m.type === "setCourseProgress" && keys.length === 2 && typeof m.completed === "boolean")
    return { type: "setCourseProgress", completed: m.completed };
  if (
    (m.type === "courseSource" || m.type === "courseDocument") &&
    keys.length === 2 &&
    typeof m.id === "string" &&
    /^[a-f0-9]{64}$/.test(m.id)
  )
    return { type: m.type, id: m.id };
  if (
    m.type === "courseSection" &&
    keys.length === 2 &&
    typeof m.section === "number" &&
    Number.isSafeInteger(m.section) &&
    m.section >= 0 &&
    m.section < 200
  )
    return { type: "courseSection", section: m.section };
  if (m.type === "courseBack" && keys.length === 1) return { type: "courseBack" };
  if (m.type === "coursePickDocument" && keys.length === 1) return { type: "coursePickDocument" };
  if (m.type === "openKillchain" && keys.length === 1) return { type: "openKillchain" };
  if (m.type === "trustRepoPolicy" && keys.length === 1) return { type: "trustRepoPolicy" };
  if (
    (m.type === "activateProject" ||
      m.type === "renameProject" ||
      m.type === "deleteProject" ||
      m.type === "exportProject") &&
    keys.every((key) => key === "type" || key === "projectId") &&
    keys.length === 2 &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId)
  ) {
    return { type: m.type, projectId: m.projectId };
  }
  if (
    m.type === "createProject" &&
    keys.length === 3 &&
    keys.every((key) => ["type", "name", "container"].includes(key)) &&
    typeof m.name === "string" &&
    isProjectName(m.name) &&
    isContainerName(m.container)
  )
    return { type: "createProject", name: m.name.trim(), container: m.container };
  // Nom absent ou vide : l'hôte propose alors le nom de base du dossier choisi.
  if (
    m.type === "adoptProject" &&
    (keys.length === 2 || keys.length === 3) &&
    keys.every((key) => ["type", "container", "name"].includes(key)) &&
    isContainerName(m.container) &&
    (m.name === undefined ||
      (typeof m.name === "string" && (m.name.trim() === "" || isProjectName(m.name))))
  )
    return {
      type: "adoptProject",
      container: m.container,
      name: typeof m.name === "string" ? m.name.trim() : "",
    };
  if (
    (m.type === "deleteFinding" || m.type === "openEvidence") &&
    keys.length === 3 &&
    keys.every((key) => key === "type" || key === "projectId" || key === "id") &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId) &&
    typeof m.id === "string" &&
    m.id.trim().length > 0 &&
    m.id.length <= 200 &&
    !/\p{Cc}/u.test(m.id)
  ) {
    return { type: m.type, projectId: m.projectId, id: m.id };
  }
  if (
    m.type === "saveSummary" &&
    keys.length === 3 &&
    typeof m.projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(m.projectId) &&
    typeof m.text === "string" &&
    Buffer.byteLength(m.text, "utf8") <= 8192
  ) {
    return { type: "saveSummary", projectId: m.projectId, text: m.text };
  }
  if (
    m.type === "open" &&
    keys.length === 2 &&
    keys.includes("page") &&
    typeof m.page === "string" &&
    isStudioPage(m.page)
  ) {
    return { type: "open", page: m.page };
  }
  return null;
}

export interface ObservedMission {
  runId: string;
  objective: string;
  results: {
    reference: string;
    isError: boolean;
    truncated: boolean;
    bytes: number;
    output: string;
    aperçuTronqué: boolean;
  }[];
}
/** Snapshot borné, alimenté seulement par les événements déjà masqués du moteur courant. */
export function observeMission(
  previous: ObservedMission | undefined,
  event: EngineEvent | null,
): ObservedMission | undefined {
  if (event === null) return undefined;
  if (event.kind === "run.started")
    return { runId: event.runId, objective: event.prompt.slice(0, 8192), results: [] };
  if (!previous || previous.runId !== event.runId) return previous;
  if (event.kind === "user.message") return { ...previous, objective: event.text.slice(0, 8192) };
  if (event.kind !== "tool.result") return previous;
  return {
    ...previous,
    results: [
      ...previous.results,
      {
        reference: event.toolUseId,
        isError: event.isError,
        truncated: event.truncated,
        bytes: event.bytes,
        output: event.output.slice(0, 2048),
        aperçuTronqué: event.output.length > 2048,
      },
    ].slice(-12),
  };
}
