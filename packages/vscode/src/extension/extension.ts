import { fork } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import {
  type ActivityState,
  AuditStore,
  type AuditView,
  activeProject,
  agentProfileLabel,
  appendFinding,
  applyActivity,
  attachEvidence,
  buildAttackFlow,
  burpToolSpecs,
  CodedError,
  coursRoot,
  createDockerClient,
  createEvidence,
  createRecorder,
  createRedactor,
  defaultConfigDir,
  type EngineEvent,
  type EvidenceSource,
  emptyActivity,
  ensureRedWidowKaliImage,
  type Finding,
  listEvidence,
  lookupContainer,
  MCP_CATALOG,
  opencodeAuthFile,
  parseIntegrations,
  parseMentions,
  prepareContainerProjectWorkspace,
  prepareKaliContainer,
  promptForTargets,
  pullDockerImage,
  REDWIDOW_KALI_IMAGE,
  readFindings,
  readProjects,
  resolveBinary,
  shortContainerName,
  type TestAccount,
  testAccountsSchema,
} from "@redwidow/core";
import { formatError, formatReason, getUiLocale, setUiLocale, t } from "@redwidow/messages";
import * as vscode from "vscode";
import { createBurpBackend } from "../engine/burp-client.js";
import { createIntegrationBackend } from "../engine/integration-client.js";
import { cleanText, parseWebviewMessage } from "../logic/approval.js";
import { createApprovalWatch } from "../logic/approval-watch.js";
import { attachmentMessage, withAttachments } from "../logic/attachments.js";
import { AuditCapture, newAuditCaptureId } from "../logic/audit-capture.js";
import { exportAuditBundle } from "../logic/audit-export.js";
import { reviewAuditTest } from "../logic/audit-review.js";
import { PRODUCT_NAME, productTitleSuffix } from "../logic/brand.js";
import { type BypassPush, createBypassHost, formatRemaining } from "../logic/bypass.js";
import { type ChatView, monitorChatView } from "../logic/chat.js";
import {
  applyCapabilityToggle,
  type CapabilityToggle,
  type ChatSelection,
  capabilitySettings,
  providerChoices,
} from "../logic/chat-capabilities.js";
import { exportChat } from "../logic/chat-export.js";
import { writeChatExports } from "../logic/chat-export-files.js";
import {
  type CockpitMountIssue,
  containerMentions,
  controlListedContainer,
  engagementLine,
  linkContainer,
  linkedProjectStatus,
  linkedTerminalChoices,
  listCockpitImages,
  loadCockpitView,
  parseCockpitMessage,
  planEditorShell,
  prepareTerminal,
  programLine,
  setPrimary,
} from "../logic/cockpit.js";
import { listedContainerIdentity, removeListedContainer } from "../logic/container-remove.js";
import {
  createInReservedFolder,
  ensureContainersRoot,
  listFolderNames,
  planContainer,
} from "../logic/container-root.js";
import { notifyWaitingHuman } from "../logic/continuation-notification.js";
import { createEngineController } from "../logic/controller.js";
import { awaitCreatedContainer } from "../logic/created-container-link.js";
import { prepareEditorShellWorkspace } from "../logic/editor-shell-workspace.js";
import type { Provider } from "../logic/effort.js";
import {
  createEngagementControls,
  ENGAGEMENT_IMPORT_MAX_BYTES,
  type EngagementPageView,
  engagementCitationUrl,
  parseEngagementMessage,
} from "../logic/engagement-controls.js";
import { evidenceEditorReference, evidenceTerminalAllowed } from "../logic/evidence-capture.js";
import { type ExegolCreateOptions, prepareExegolCreate } from "../logic/exegol-create.js";
import { deleteSelectedFinding } from "../logic/finding-delete.js";
import { FREE_GUIDE_LINKS } from "../logic/free-guide.js";
import { isRunId, parseIndex } from "../logic/history.js";
import {
  chatHtml,
  cockpitHtml,
  engagementHtml,
  injectMissionNav,
  killchainHtml,
  makeNonce,
  programHtml,
  sessionsHtml,
  studioHtml,
  toileHtml,
  type ViewerKind,
  viewerHtml,
} from "../logic/html.js";
import { matchesFingerprint } from "../logic/integrity.js";
import { killchainImage } from "../logic/killchain-image.js";
import { setSelectedPathEdge } from "../logic/killchain-path.js";
import { legacyStorageRoots } from "../logic/legacy-extension.js";
import { saveMachinePreference } from "../logic/machine-preference.js";
import {
  killchainSummary,
  lastToolOutput,
  listMentionFiles,
  MENTION_MAX_CANDIDATES,
  type MentionFile,
  mentionGlob,
  resolveMentionFile,
} from "../logic/mentions.js";
import {
  type MissionTarget,
  missionTabLabel,
  missionTarget,
  missionTargetForStudioPage,
  parseMissionNav,
  sameMissionTarget,
  studioPageForMissionTarget,
} from "../logic/mission.js";
import { prepareMissionFolder } from "../logic/mission-folder.js";
import { missionReport, missionReportPreview } from "../logic/mission-report.js";
import { missionSnapshot } from "../logic/mission-snapshot.js";
import { ModelProbeError } from "../logic/model-load-error.js";
import { parseProviderOptions } from "../logic/models.js";
import { parseOpencodeProviders } from "../logic/opencode-providers.js";
import { PALETTES, type Palette, paletteOf } from "../logic/palette.js";
import { consumePendingOpen, resumeFromOtherProject } from "../logic/pending-open.js";
import {
  citationUrl,
  createProgramControls,
  PROGRAM_IMPORT_MAX_BYTES,
  type ProgramView,
  parseProgramMessage,
  programDraftSettings,
  startProgramDraft,
} from "../logic/program-controls.js";
import { exportProjectArchive, importProjectArchive } from "../logic/project-archive.js";
import {
  linkWithProjectWorkspace,
  recoverWorkspaceLink,
  unlinkedContainerMentions,
} from "../logic/project-container-link.js";
import {
  activateSelectedProject,
  applyProjectPlan,
  manageSelectedProject,
  type ProjectCreationChoice,
  planProjectCreation,
  readProjectChoices,
  unassociatedProjectIds,
} from "../logic/project-controls.js";
import { projectEnvironmentStatus } from "../logic/project-environment.js";
import { integrationMap, projectIntegrations } from "../logic/project-integrations.js";
import { relocateProject } from "../logic/project-relocate.js";
import { readProjectSummary, saveProjectSummary } from "../logic/project-summary.js";
import { openActiveProjectWorkspace, projectForWorkspace } from "../logic/project-workspace.js";
import { openAiSubscriptionReady } from "../logic/provider-auth.js";
import { probeProviderConnection } from "../logic/provider-connection.js";
import { repoPolicyState, trustRepoPolicy } from "../logic/repo-policy.js";
import { type ChatSession, createChatSession, type TokenChoice } from "../logic/session.js";
import {
  buildSessionGrid,
  parseSessionsMessage,
  type SessionGridChat,
} from "../logic/session-grid.js";
import { machineValue, parseConfiguredIntegrations, resolveSettings } from "../logic/settings.js";
import {
  createSharedHistoryIndex,
  createSharedJournalFiles,
  GLOBAL_HISTORY_KEY,
  importLegacyExtensionHistory,
  SHARED_HISTORY_MAX_ENTRIES,
} from "../logic/shared-history.js";
import { shortcutLabel } from "../logic/shortcuts.js";
import { type CockpitSection, findSlash, slashRegistry } from "../logic/slash.js";
import { readSources } from "../logic/sources.js";
import {
  creationContainers,
  defaultStudioPage,
  EVIDENCE_ACTIONS,
  isStudioPageInScope,
  normalizeStudioPage,
  type ObservedMission,
  observeMission,
  parseStudioMessage,
  type StudioMessage,
  type StudioPage,
  type StudioScope,
} from "../logic/studio.js";
import { createStudioDockerCache } from "../logic/studio-docker-cache.js";
import { terminalPromptOf, terminalShell } from "../logic/terminal-prompt.js";
import {
  capturedShell,
  classifyMessageHashes,
  containerLogPath,
  lastCommand,
  mentionToken,
  parseHashes,
  readableTerminal,
  removeLogCommand,
  shellToken,
  tailCommand,
  withTerminalContext,
} from "../logic/termlog.js";
import { parseToileMessage, type ToileView, toileView } from "../logic/toile.js";
import { welcomeSuggestions } from "../logic/welcome.js";
import { parseWindows, WINDOW_CAP, type WindowEntry } from "../logic/windows.js";
import { attachPage, type PageHost, type PageMount } from "./page-host.js";

const TOKEN_KEY = "redwidow.token";
const TOKEN_KIND_KEY = "redwidow.tokenKind";
const OPENAI_TOKEN_KEY = "redwidow.openai.apiKey";
const OPENAI_AUTH_MODE_KEY = "redwidow.openai.authMode";
const WINDOWS_KEY = "redwidow.windows";
// Version du SDK embarquée par le paquetage (clé du cache des modèles) ; absente en développement.
declare const __SDK_VERSION__: string | undefined;
declare const __OPENCODE_SHA256__: string | undefined;
declare const __OPENCODE_VERSION__: string | undefined;
type TokenKind = "subscription" | "api-key";
let shutdownAudit: (() => Promise<void>) | undefined;

/** Couche fine : seule autorisée à importer `vscode` (test de frontière). Toute la logique est dans `src/logic`. */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const readMachineSetting = (key: string): unknown => {
    const info = vscode.workspace.getConfiguration("redwidow").inspect(key);
    return (
      context.globalState.get(`redwidow.pendingSetting.${key}`) ??
      info?.globalValue ??
      info?.defaultValue
    );
  };
  const writeMachineSetting = async (key: string, value: unknown): Promise<void> => {
    const config = vscode.workspace.getConfiguration("redwidow");
    await saveMachinePreference(value, {
      registered: config.inspect(key) !== undefined,
      update: (next) => config.update(key, next, vscode.ConfigurationTarget.Global),
      fallback: (next) => context.globalState.update(`redwidow.pendingSetting.${key}`, next),
    });
  };
  const currentLocale = () => (readMachineSetting("language") === "fr" ? "fr" : "en");
  const currentTerminalPrompt = () => terminalPromptOf(readMachineSetting("terminalPrompt"));
  setUiLocale(currentLocale());
  let runtimeProviders =
    parseProviderOptions(context.globalState.get("redwidow.providerCatalog")) ?? [];
  let providerCatalogStatus: "idle" | "loading" | "ready" | "unavailable" = "idle";
  let providerCatalogError: string | undefined;
  let catalogRequest: Promise<void> | undefined;
  const out = vscode.window.createOutputChannel(PRODUCT_NAME, { log: true });
  context.subscriptions.push(out);

  // Défense en profondeur : `capabilities.untrustedWorkspaces` empêche déjà l'activation.
  if (!vscode.workspace.isTrusted) return;
  if (!context.globalState.get("redwidow.providerMenu69")) {
    const enabled = readMachineSetting("chat.providers");
    if (
      Array.isArray(enabled) &&
      enabled.length === 3 &&
      ["claude", "openai", "google"].every((id) => enabled.includes(id))
    )
      await writeMachineSetting("chat.providers", [...enabled, "opencode"]);
    await context.globalState.update("redwidow.providerMenu69", true);
  }

  let integrationProjectId: string | null = null;
  const auditStore = new AuditStore(defaultConfigDir());
  let auditTimer: ReturnType<typeof setTimeout> | undefined;
  let auditStopped = false;
  let refreshAudit = async () => {};
  const scheduleAudit = () => {
    if (auditStopped || auditTimer !== undefined) return;
    auditTimer = setTimeout(() => {
      auditTimer = undefined;
      void refreshAudit().catch(auditFailed);
    }, 2000);
  };
  let lastAuditError = "";
  let showAuditFailure = () => {};
  const auditFailed = (error: unknown) => {
    const message = createRedactor()(formatError(error, getUiLocale()));
    if (message !== lastAuditError) {
      lastAuditError = message;
      out.appendLine(`Audit : ${message}`);
      void vscode.window.showWarningMessage(
        t("La collecte Audit est incomplète. Ouvrez Audit pour consulter son état."),
      );
    }
    showAuditFailure();
    scheduleAudit();
  };
  const auditCapture = new AuditCapture(auditStore, scheduleAudit, auditFailed);
  const projectWorkspaceHost = {
    folders: () => vscode.workspace.workspaceFolders?.map((entry) => entry.uri.fsPath) ?? [],
    hasUnsavedDocuments: () =>
      vscode.workspace.textDocuments.some((document) => document.isDirty) ||
      vscode.window.tabGroups.all.some((group) => group.tabs.some((tab) => tab.isDirty)),
    attempted: () => context.globalState.get<string>("redwidow.workspaceOpenAttempt"),
    rememberAttempt: (path: string | undefined) =>
      context.globalState.update("redwidow.workspaceOpenAttempt", path),
    openFolder: async (path: string, newWindow: boolean) => {
      await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(path), {
        forceNewWindow: newWindow,
        forceReuseWindow: !newWindow,
      });
    },
  };
  const availableFolders = () => vscode.workspace.workspaceFolders ?? [];
  const savedFolder = context.workspaceState.get<string>("redwidow.windowFolder");
  const initialFolders = availableFolders();
  let folder =
    initialFolders.length === 1
      ? initialFolders[0]
      : initialFolders.find((candidate) => candidate.uri.toString() === savedFolder);
  let pickingFolder: Promise<boolean> | undefined;
  const chooseWindowFolder = () => {
    if (pickingFolder) return pickingFolder;
    pickingFolder = (async () => {
      const picked = await vscode.window.showWorkspaceFolderPick({
        placeHolder: t("Choisir le dossier du chat RedWidow"),
      });
      if (
        !picked ||
        !availableFolders().some((candidate) => candidate.uri.toString() === picked.uri.toString())
      )
        return false;
      await context.workspaceState.update("redwidow.windowFolder", picked.uri.toString());
      folder = picked;
      return true;
    })().finally(() => {
      pickingFolder = undefined;
    });
    return pickingFolder;
  };
  const windowProject = (file: Awaited<ReturnType<typeof readProjects>>) =>
    projectForWorkspace(file, folder?.uri.fsPath);
  const readWindowProjectChoices = async () => {
    const choices = await readProjectChoices(defaultConfigDir());
    const activeId = projectForWorkspace(choices, folder?.uri.fsPath)?.id ?? null;
    return { ...choices, activeId };
  };
  const projectWorkspaceReady = async () => {
    if (
      folder &&
      availableFolders().some((candidate) => candidate.uri.toString() === folder?.uri.toString())
    ) {
      integrationProjectId = windowProject(await readProjects(defaultConfigDir()))?.id ?? null;
      return true;
    }
    void vscode.window.showWarningMessage(t("Ouvrez un dossier pour utiliser cette action."));
    return false;
  };
  /** Le chat principal garde l’identifiant historique de la barre latérale (ADR 0008). */
  const CHAT_CAP = 4;
  const SIDEBAR_CHAT = "sidebar";
  const CHAT_ID = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
  interface Slot {
    number: number;
    session?: ChatSession;
    panel?: vscode.WebviewPanel;
  }
  const slots = new Map<string, Slot>();
  let nextChatNumber = 2;
  // ADR 0049 : l'historique est commun à tous les projets (état et stockage globaux) ; l'ancien index de
  // la fenêtre (`workspaceState`) et ses journaux (`storageUri/runs`) sont migrés puis lus en repli.
  const sharedHistory = createSharedHistoryIndex(
    {
      get: (key) => context.globalState.get(key),
      set: (key, value) => context.globalState.update(key, value),
      keys: () => context.globalState.keys(),
    },
    (error) => out.appendLine(formatError(error, getUiLocale())),
    {
      get: (key) => context.workspaceState.get(key),
      set: (key, value) => context.workspaceState.update(key, value),
      keys: () => context.workspaceState.keys(),
    },
  );
  const sharedJournalFiles = createSharedJournalFiles(
    join(context.globalStorageUri.fsPath, "runs"),
    sharedHistory.legacyChats,
    context.storageUri ? join(context.storageUri.fsPath, "runs") : undefined,
  );
  // La reprise d'un autre identifiant de stockage est déclenchée explicitement depuis l'hôte.
  const previousExtensionId = process.env.REDWIDOW_PREVIOUS_EXTENSION_ID;
  if (
    previousExtensionId &&
    /^[a-z0-9-]+\.[a-z0-9-]+$/.test(previousExtensionId) &&
    previousExtensionId !== context.extension.id.toLowerCase()
  ) {
    void importLegacyExtensionHistory({
      host: {
        get: (key) => context.globalState.get(key),
        set: (key, value) => context.globalState.update(key, value),
        keys: () => context.globalState.keys(),
      },
      index: sharedHistory.index,
      files: sharedJournalFiles,
      roots: {
        ...legacyStorageRoots(context.globalStorageUri.fsPath, context.storageUri?.fsPath),
        extensionId: previousExtensionId,
      },
      onError: (error) => out.appendLine(formatError(error, getUiLocale())),
    });
  }
  const currentConversations = () =>
    [...slots.values()].flatMap(
      (slot) =>
        slot.session
          ?.view()
          .history.filter((row) => row.current)
          .map((row) => row.id) ?? [],
    );

  const observedRuns = new Map<string, ObservedMission>();
  const injectedContexts = new Map<string, { runId: string; text: string }>();
  const observe = (id: string, event: EngineEvent | null) => {
    auditCapture.event(integrationProjectId, event);
    if (event === null) activities.delete(id);
    else
      activities.set(
        id,
        applyActivity(activities.get(id) ?? emptyActivity(), event, process.platform),
      );
    if (event === null) toileViews.delete(id);
    if (id === activeId) scheduleToile();
    const next = observeMission(observedRuns.get(id), event);
    if (next) observedRuns.set(id, next);
    else observedRuns.delete(id);
    if (event === null || event.kind === "run.started") injectedContexts.delete(id);
  };
  const documents = new Map<string, string>();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider("redwidow-observed", {
      provideTextDocumentContent: (uri) =>
        documents.get(uri.toString()) ?? t("Document indisponible."),
    }),
  );
  const showObserved = async (title: string, text: string) => {
    const uri = vscode.Uri.from({
      scheme: "redwidow-observed",
      path: `/${title}-${randomBytes(6).toString("hex")}.txt`,
    });
    documents.set(uri.toString(), createRedactor()(text));
    if (documents.size > 32) {
      const oldest = documents.keys().next().value;
      if (oldest !== undefined) documents.delete(oldest);
    }
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), {
      preview: true,
    });
  };
  /** Terminaux d'éditeur ouverts par cet hôte, par nom Docker réel. */
  interface TrackedShell {
    term: vscode.Terminal;
    token: string | null;
    /** Nom court affiché. Deux shells du même conteneur partagent ce libellé. */
    label: string;
    /** Nom Docker réel du conteneur qui porte le shell. */
    container: string;
    /** Journal de la session, DANS le conteneur (`termlog.ts`). `null` : pas de capture. */
    logPath: string | null;
    auditId: string;
    projectId: string | null;
  }
  const editorShells = new Map<string, TrackedShell[]>();
  let cockpitListOk = false;
  /** Shells mémorisés non encore réconciliés avec une liste cockpit réussie. */
  let pendingTerminalRestore: string[] = [];
  const post = (message: unknown) =>
    void slots.get(SIDEBAR_CHAT)?.panel?.webview.postMessage(message);
  /** Vue latérale du chat, pour son badge d'approbations et sa visibilité. */
  let sidebarView: vscode.TreeView<vscode.TreeItem> | undefined;
  let activeId = SIDEBAR_CHAT;
  let monitorPanel: vscode.WebviewPanel | undefined;
  const watches: { panel: vscode.WebviewPanel; chatId: string; toolUseId: string }[] = [];
  let cockpitPanel: vscode.WebviewPanel | undefined;
  let programPanel: vscode.WebviewPanel | undefined;
  let engagementPanel: vscode.WebviewPanel | undefined;
  let sessionsPanel: vscode.WebviewPanel | undefined;
  let studioPanel: vscode.WebviewPanel | undefined;
  let reportPanel: vscode.WebviewPanel | undefined;
  let killchainPanel: vscode.WebviewPanel | undefined;
  let toilePanel: vscode.WebviewPanel | undefined;
  /** Panneau Mission (lot 10) : un seul onglet d'éditeur, dont l'hôte change la page montée. */
  let missionPanel: vscode.WebviewPanel | undefined;
  const missionState: {
    /** Page affichée (ou en cours d'affichage) dans le panneau Mission. */
    target: MissionTarget;
    /** Rang de la dernière navigation : une navigation plus ancienne qui finit tard est abandonnée. */
    token: number;
    mounted: { mount: PageMount; release: () => void } | undefined;
  } = { target: missionTarget("overview"), token: 0, mounted: undefined };
  /**
   * Page Réglages montée dans un panneau (lot 11) : les Réglages eux-mêmes (`settings`) ou la Mission
   * (`mission` : Projet, Comptes de test, Preuves et audit). Chacune garde sa page et son état de prêt.
   */
  interface StudioHost {
    panel: vscode.WebviewPanel;
    scope: StudioScope;
    page: StudioPage;
    ready: boolean;
  }
  const studioHosts = new Set<StudioHost>();
  let killchainReady = false;
  let toileReady = false;
  let cockpitReady = false;
  let cockpitFocusPending = false;
  /** Section du Cockpit demandée avant que la page soit prête (liste fermée, une seule pour l'instant). */
  let cockpitSectionPending: CockpitSection | undefined;
  /** Incohérence de partage signalée par le moteur (un seul à la fois) ; effacée par un changement de projet, un déplacement ou « Masquer ». */
  let mountIssue: CockpitMountIssue | undefined;
  const withMountIssue = <V extends object>(view: V): V =>
    mountIssue === undefined ? view : { ...view, mountIssue };
  const panelTimes = new WeakMap<
    vscode.WebviewPanel,
    { start: number; sent: boolean; rendered: boolean }
  >();
  const panelMark = (panel: vscode.WebviewPanel, name: string, step: string) => {
    const times = panelTimes.get(panel);
    if (times) out.debug(`${name} ${step} : ${Date.now() - times.start} ms`);
  };
  const firstViewMark = (panel: vscode.WebviewPanel, name: string) => {
    const times = panelTimes.get(panel);
    if (times && !times.sent) {
      times.sent = true;
      panelMark(panel, name, "première vue envoyée");
    }
  };
  const firstRenderMark = (panel: vscode.WebviewPanel, name: string) => {
    const times = panelTimes.get(panel);
    if (times && !times.rendered) {
      times.rendered = true;
      panelMark(panel, name, "premier rendu");
    }
  };
  let killchainRevision = 0;
  let killchainPayload = "";
  /** Activité du moteur par chat (ADR 0054), tenue panneau ouvert ou non ; vue précédente par chat pour la stabilité des emplacements. */
  const activities = new Map<string, ActivityState>();
  const toileViews = new Map<string, ToileView>();
  let toilePayload = "";
  /** Vue modifiée pendant que le panneau était caché : envoyée à sa réapparition. */
  let toileDirty = false;
  let toileTimer: ReturnType<typeof setTimeout> | undefined;
  let findingProjectGeneration = 0;
  const findingDeletions = new Map<
    vscode.WebviewPanel,
    {
      abort: AbortController;
      projectId: string;
      id: string;
    }
  >();
  const cancelFindingDeletions = () => {
    findingProjectGeneration++;
    scheduleAudit();
    observedRuns.clear();
    activities.clear();
    toileViews.clear();
    reportPanel?.dispose();
    for (const pending of findingDeletions.values()) pending.abort.abort();
  };
  let findingsTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleFindingsRefresh = () => {
    if (killchainPanel === undefined || findingsTimer !== undefined) return;
    findingsTimer = setTimeout(() => {
      findingsTimer = undefined;
      void pushKillchain();
    }, 150);
  };
  context.subscriptions.push({
    dispose: () => {
      cancelFindingDeletions();
      if (findingsTimer !== undefined) clearTimeout(findingsTimer);
      if (toileTimer !== undefined) clearTimeout(toileTimer);
      killchainRevision++;
    },
  });
  const localeMessage = () => ({ type: "locale", locale: getUiLocale() });
  let refreshLocaleTitles = () => {};
  let refreshReportLocale = () => {};
  let capabilityWrite: Promise<void> = Promise.resolve();
  /** Bascule d'une capacité depuis le chat : écrit l'ajout ou le retrait dans `chat.*`, puis la sélection. */
  const toggleCapability = (
    toggle: CapabilityToggle,
    selection: ChatSelection,
  ): Promise<ChatSelection | null> => {
    const run = capabilityWrite.then(async () => {
      try {
        const outcome = applyCapabilityToggle(readSettings().capabilities, selection, toggle);
        if (!outcome) return null;
        for (const w of outcome.writes) await writeMachineSetting(w.key, w.value);
        return outcome.selection;
      } catch (error) {
        void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
        return null;
      }
    });
    capabilityWrite = run.then(() => undefined);
    return run;
  };
  let refreshBypassLocale = () => {};
  const broadcastLocale = () => {
    setUiLocale(currentLocale());
    const message = localeMessage();
    post(message);
    for (const slot of slots.values()) void slot.panel?.webview.postMessage(message);
    for (const panel of [
      monitorPanel,
      cockpitPanel,
      programPanel,
      engagementPanel,
      sessionsPanel,
      studioPanel,
      killchainPanel,
      toilePanel,
      reportPanel,
      missionPanel,
    ])
      void panel?.webview.postMessage(message);
    for (const watch of watches) void watch.panel.webview.postMessage(message);
    refreshLocaleTitles();
    refreshReportLocale();
    scheduleAudit();
  };
  const currentPalette = () =>
    paletteOf(vscode.workspace.getConfiguration("redwidow").get("palette"));
  const updatePalette = async (value: Palette) => {
    const config = vscode.workspace.getConfiguration("redwidow");
    const target =
      config.inspect("palette")?.workspaceValue !== undefined
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
    await config.update("palette", value, target);
  };
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("redwidow.language")) broadcastLocale();
      if (event.affectsConfiguration("redwidow.terminalPrompt"))
        void studioPanel?.webview.postMessage({
          type: "terminalPrompt",
          value: currentTerminalPrompt(),
        });
      if (!event.affectsConfiguration("redwidow.palette")) return;
      const message = { type: "palette", value: currentPalette() };
      post(message);
      for (const slot of slots.values()) void slot.panel?.webview.postMessage(message);
      for (const panel of [
        monitorPanel,
        cockpitPanel,
        programPanel,
        engagementPanel,
        sessionsPanel,
        studioPanel,
        killchainPanel,
        toilePanel,
        reportPanel,
        missionPanel,
      ])
        void panel?.webview.postMessage(message);
      for (const watch of watches) void watch.panel.webview.postMessage(message);
    }),
  );
  let restoring = false;
  const kaliPreparations = new Map<string, Promise<void>>();
  const prepareIfKali = async (name: string): Promise<void> => {
    const existing = kaliPreparations.get(name);
    if (existing !== undefined) return existing;
    const job = (async () => {
      const recorder = createRecorder();
      const rows = await createDockerClient({ recorder }).listLabelPrefix();
      if (rows.find((row) => row.name === name)?.family !== "kali") return;
      recorder.subscribe((event) => out.appendLine(JSON.stringify(event)));
      const messages = {
        checking: "Vérification du serveur Kali…",
        installing: "Installation du serveur Kali et de ses dépendances…",
        starting: "Démarrage et vérification du serveur Kali…",
        ready: "Serveur Kali prêt.",
      };
      try {
        await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: t`Préparation de ${name}` },
          async (progress) =>
            prepareKaliContainer(name, {
              recorder,
              onStage: (stage) => progress.report({ message: t(messages[stage]) }),
            }),
        );
      } catch (error) {
        out.show(true);
        throw error;
      }
    })();
    kaliPreparations.set(name, job);
    try {
      await job;
    } finally {
      kaliPreparations.delete(name);
    }
  };

  const openCodeBinary = async () => {
    const binary = join(
      context.extensionPath,
      "bin",
      process.platform === "win32" ? "opencode.exe" : "opencode",
    );
    const expected = typeof __OPENCODE_SHA256__ === "string" ? __OPENCODE_SHA256__ : "";
    if (!(await matchesFingerprint(binary, expected)))
      throw new CodedError("extension.binaryMismatch");
    return binary;
  };
  const getToken = async (provider: Provider = "claude"): Promise<TokenChoice | undefined> => {
    if (provider !== "claude") {
      try {
        await openCodeBinary();
      } catch {
        return undefined;
      }
      if (provider === "opencode") return { mode: "auto" };
      const kind = context.globalState.get<string>(OPENAI_AUTH_MODE_KEY);
      if (kind === "subscription")
        return (await openAiSubscriptionReady()) ? { mode: "subscription" } : undefined;
      if (kind === "api-key") {
        const value = await context.secrets.get(OPENAI_TOKEN_KEY);
        return value ? { auth: { name: "OPENAI_API_KEY", value }, mode: "api-key" } : undefined;
      }
      return undefined;
    }
    const value = await context.secrets.get(TOKEN_KEY);
    if (!value) return undefined;
    return (await context.secrets.get(TOKEN_KIND_KEY)) === "api-key"
      ? { auth: { name: "ANTHROPIC_API_KEY", value }, mode: "api-key" }
      : { auth: { name: "CLAUDE_CODE_OAUTH_TOKEN", value }, mode: "subscription" };
  };

  // Réglages sensibles : valeur utilisateur/machine ou défaut, jamais celle de l'espace de travail.
  const readSettings = () => {
    const config = vscode.workspace.getConfiguration("redwidow");
    return {
      capabilities: capabilitySettings(readMachineSetting),
      providerCatalog: runtimeProviders,
      ...resolveSettings((key) =>
        key === "integrations"
          ? projectIntegrations(
              machineValue(config.inspect("integrationsByProject")) ?? {},
              integrationProjectId,
            )
          : machineValue(config.inspect(key)),
      ),
    };
  };

  const acceptProviders = (providers: typeof runtimeProviders) => {
    runtimeProviders = providers;
    void context.globalState.update("redwidow.providerCatalog", providers);
  };
  const loadProviderCatalog = (force = false): Promise<void> => {
    if (catalogRequest) return catalogRequest;
    if (!force && providerCatalogStatus !== "idle") return Promise.resolve();
    providerCatalogStatus = "loading";
    providerCatalogError = undefined;
    catalogRequest = (async () => {
      const probe = createEngineController({
        enginePath: join(context.extensionPath, "run-engine.mjs"),
        args: [context.extensionPath],
        handlers: { onProviders: acceptProviders, onLog: (text) => out.append(text) },
      });
      try {
        await probe.models({
          cwd: folder?.uri.fsPath ?? context.extensionPath,
          provider: "opencode",
          auth: "auto",
          opencodeProviders: readSettings().opencodeProviders ?? {},
          timeoutMs: 45000,
        });
        providerCatalogStatus = "ready";
      } catch (error) {
        providerCatalogStatus = "unavailable";
        providerCatalogError = cleanText(formatError(error, getUiLocale()), 1000);
      } finally {
        probe.kill();
        catalogRequest = undefined;
        for (const slot of slots.values())
          if (slot.session) slot.session.setSelection(slot.session.view().capabilities?.selection);
        void pushStudio();
      }
    })();
    return catalogRequest;
  };
  const seats = (reserveSidebar: boolean) => {
    let n = reserveSidebar || slots.get(SIDEBAR_CHAT)?.session ? 1 : 0;
    for (const [id, slot] of slots) if (id !== SIDEBAR_CHAT && slot.session) n++;
    return n;
  };
  const chatName = (id: string) => {
    const number = slots.get(id)?.number;
    return number !== undefined && number > 1 ? `Chat ${number}` : "Chat";
  };
  const accountKey = (projectId: string) =>
    `redwidow.testAccounts.${createHash("sha256").update(projectId).digest("hex")}`;
  const readTestAccounts = async (projectId: string): Promise<TestAccount[]> => {
    const raw = await context.secrets.get(accountKey(projectId));
    if (!raw) return [];
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new CodedError("account.invalid");
    }
    const parsed = testAccountsSchema.safeParse(value);
    if (!parsed.success) throw new CodedError("account.invalid");
    return parsed.data;
  };
  const activeTestAccounts = async (): Promise<TestAccount[]> => {
    const file = await readProjects(defaultConfigDir());
    const project = windowProject(file);
    return project ? readTestAccounts(project.id) : [];
  };
  const releaseChat = (id: string, slot: Slot) => {
    slot.session?.dispose();
    approvalWatch.drop(id);
    bypassHosts.get(id)?.dispose();
    bypassHosts.delete(id);
    slots.delete(id);
    activities.delete(id);
    toileViews.delete(id);
  };
  const chatForConversation = (conversation: string) =>
    [...slots.entries()].find(([, slot]) => {
      const view = slot.session?.view();
      return view?.conversation === conversation && !view.readonly;
    });
  const getSession = (id = SIDEBAR_CHAT, purpose?: "programDraft"): ChatSession => {
    const existing = slots.get(id)?.session;
    if (existing) return existing;
    if (!CHAT_ID.test(id)) throw new Error(t("Identifiant de chat refusé."));
    if (seats(id !== SIDEBAR_CHAT) >= CHAT_CAP) {
      // Les conversations terminées restent accessibles dans l'historique après libération du siège.
      const idle = [...slots.entries()].find(([key, slot]) => {
        const view = slot.session?.view();
        return (
          key !== SIDEBAR_CHAT &&
          !slot.panel &&
          view?.conversationOnly &&
          !view.busy &&
          !view.stopping
        );
      });
      if (idle) releaseChat(idle[0], idle[1]);
      if (seats(id !== SIDEBAR_CHAT) >= CHAT_CAP) throw new Error(t("Quatre chats au maximum."));
    }
    const sessionFolder = folder?.uri.fsPath;
    const conversationOnly = sessionFolder === undefined || (id !== SIDEBAR_CHAT && !purpose);
    const historyKey = GLOBAL_HISTORY_KEY;
    // Préférences et mode apprentissage propres à chaque chat.
    const learningKey = `redwidow.learning.${id}`;
    const session = createChatSession({
      cwd: conversationOnly ? context.extensionPath : sessionFolder,
      conversationOnly,
      ...(folder && { workspaceLabel: folder.name }),
      enginePath: join(context.extensionPath, "run-engine.mjs"),
      engineArgs: [context.extensionPath],
      readSettings:
        purpose === "programDraft" ? () => programDraftSettings(readSettings()) : readSettings,
      onProviders: acceptProviders,
      onMountIssue: (issue) => showMountIssue(issue),
      ...(!conversationOnly && { bypass: getBypass(id) }),
      prefsKey: `redwidow.prefs.chat.${id}`,
      getToken,
      getTestAccounts: activeTestAccounts,
      // Sans jeton, le chat est grisé et propose d'en ajouter un.
      requireProvider: true,
      learningKey,
      store: {
        get: (key: string) =>
          key.startsWith("redwidow.prefs.chat.") || key.startsWith("redwidow.learning.")
            ? (context.workspaceState.get(key) ?? context.globalState.get(key))
            : context.globalState.get(key),
        set: (key: string, value: unknown) =>
          key.startsWith("redwidow.prefs.chat.") || key.startsWith("redwidow.learning.")
            ? context.workspaceState.update(key, value)
            : context.globalState.update(key, value),
      },
      readHistoryProjects: async () => {
        const file = await readProjects(defaultConfigDir());
        return {
          activeId: projectForWorkspace(file, sessionFolder)?.id ?? null,
          projects: file?.projects ?? [],
        };
      },
      // Index commun ; les anciens journaux des chats restent lisibles à leur emplacement d’origine.
      history: {
        key: historyKey,
        owner: id,
        maxEntries: SHARED_HISTORY_MAX_ENTRIES,
        index: sharedHistory.index,
        files: sharedJournalFiles,
        protectedIds: currentConversations,
        canRemove: (ids) =>
          ![...slots.values()].some((slot) => {
            const view = slot.session?.view();
            return view?.busy && view.history.some((row) => row.current && ids.includes(row.id));
          }),
        confirmDelete: async (text) => {
          const action = t("Supprimer");
          return (await vscode.window.showWarningMessage(text, { modal: true }, action)) === action;
        },
      },
      ...(typeof __SDK_VERSION__ === "string" && {
        sdkVersion: `${__SDK_VERSION__}/${typeof __OPENCODE_VERSION__ === "string" ? __OPENCODE_VERSION__ : "unknown"}/catalog-v4`,
      }),
      confirmAlways: async (text) => {
        const action = t("Toujours autoriser");
        return (await vscode.window.showWarningMessage(text, { modal: true }, action)) === action;
      },
      onView: (view) => {
        const message = { type: "view", view, chatId: id };
        const slot = slots.get(id);
        if (id === SIDEBAR_CHAT) post(message);
        else void slot?.panel?.webview.postMessage(message);
        if (id === activeId) pushMonitor(view);
        for (const watch of watches) {
          if (watch.chatId === id)
            void watch.panel.webview.postMessage({
              ...message,
              view: monitorChatView(view, watch.toolUseId),
            });
        }
        updateModelStatus();
        approvalWatch.sync(
          id,
          view.approvals.map((card) => card.toolUseId),
        );
        scheduleSessions();
        scheduleFindingsRefresh();
      },
      onObservedEvent: (event) => {
        observe(id, event);
        void notifyWaitingHuman(
          event,
          (message, action) => vscode.window.showInformationMessage(message, action),
          () => revealChat(id),
        );
      },
      onMissionContext: (snapshot) => {
        if (observedRuns.get(id)?.runId === snapshot.runId) injectedContexts.set(id, snapshot);
      },
      onLog: (text) => out.append(text),
    });
    const slot = slots.get(id) ?? { number: id === SIDEBAR_CHAT ? 1 : nextChatNumber++ };
    slot.session = session;
    slots.set(id, slot);
    if (id === SIDEBAR_CHAT) void openPendingConversation(session);
    return session;
  };

  /**
   * Après un changement de projet demandé depuis l'historique (ADR 0049) : rouvre la conversation mémorisée en
   * lecture seule si son projet est bien celui de cette fenêtre. Jamais de reprise automatique.
   */
  const openPendingConversation = async (session: ChatSession) => {
    try {
      if (!folder) return;
      const file = await readProjects(defaultConfigDir());
      await consumePendingOpen(
        context.globalState,
        windowProject(file)?.id ?? null,
        async (conversationId) => {
          await session.refreshHistoryProjects();
          await session.openConversation(conversationId);
        },
      );
    } catch (error) {
      out.appendLine(formatError(error, getUiLocale()));
    }
  };

  /** La CLI Exegol reste interactive pour sa licence, le VPN et le shell. */
  const startContainerTerminal = async (options: ExegolCreateOptions, signal: AbortSignal) => {
    const launch = await prepareExegolCreate(options);
    signal.throwIfAborted();
    const term = vscode.window.createTerminal({
      name: t`${PRODUCT_NAME} : création ${options.name}`,
      shellPath: launch.shellPath,
      shellArgs: [...launch.shellArgs],
    });
    term.show();
    return term;
  };

  const openTitlesFor = (container: string): string[] =>
    (editorShells.get(container) ?? []).map((shell) => shell.term.name);

  const findTrackedShell = (title: string): TrackedShell | undefined => {
    for (const terms of editorShells.values()) {
      const found = terms.find((shell) => shell.term.name === title);
      if (found) return found;
    }
    return undefined;
  };

  const findShellByToken = (token: string): TrackedShell | undefined => {
    for (const terms of editorShells.values()) {
      const found = terms.find((shell) => shell.token === token);
      if (found) return found;
    }
    return undefined;
  };

  const terminalsMessage = async () => {
    const items: { token: string; label: string; hint: string }[] = [];
    const project = windowProject(await readProjects(defaultConfigDir()).catch(() => null));
    if (!project) return { type: "terminals" as const, items };
    for (const shells of editorShells.values()) {
      let session = 0;
      for (const shell of shells) {
        if (shell.token === null || shell.projectId !== project.id) continue;
        session += 1;
        const raw = await readLogTail(shell);
        const hint = raw === null ? "" : lastCommand(readableTerminal(raw));
        items.push({
          token: shell.token,
          label: shell.label,
          hint: hint || `session ${session}`,
        });
      }
    }
    return { type: "terminals" as const, items };
  };

  const broadcastTerminals = async () => {
    const message = await terminalsMessage();
    post(message);
    for (const [id, slot] of slots) {
      if (id !== SIDEBAR_CHAT) void slot.panel?.webview.postMessage(message);
    }
  };

  /** Client Docker des journaux de shell : appels courts, rien n'est journalisé. */
  const shellDocker = () =>
    createDockerClient({ recorder: createRecorder(), binary: "docker", timeoutMs: 8_000 });

  /**
   * Fin du journal `script` d'un shell, lue dans son conteneur (`docker exec … tail`). Marche quel
   * que soit l'hôte (Windows compris). `null` : pas de capture, fichier absent ou conteneur arrêté.
   */
  const readLogTail = async (shell: TrackedShell): Promise<string | null> => {
    if (shell.logPath === null) return null;
    try {
      const lines = await shellDocker().execWorkspace(shell.container, tailCommand(shell.logPath));
      return lines.join("\n");
    } catch {
      return null;
    }
  };

  const closingAudit = new Set<Promise<void>>();
  const dropTrackedShell = (term: vscode.Terminal) => {
    for (const [name, list] of editorShells) {
      const gone = list.find((shell) => shell.term === term);
      if (!gone) continue;
      const next = list.filter((shell) => shell.term !== term);
      if (next.length === 0) editorShells.delete(name);
      else editorShells.set(name, next);
      // La copie durable précède la suppression du journal temporaire du conteneur.
      const closing = auditCapture
        .shell(gone, () => readLogTail(gone), true)
        .then(async (saved) => {
          if (saved && gone.logPath !== null)
            await shellDocker()
              .execWorkspace(gone.container, removeLogCommand(gone.logPath))
              .catch(() => {});
        });
      closingAudit.add(closing);
      void closing.finally(() => closingAudit.delete(closing));
      void saveWindows();
      broadcastTerminals();
      return;
    }
  };

  /**
   * Shell interactif dans l'éditeur (`prepareTerminal`, transient). Ne suit que les terminaux
   * créés ici pour le nom réel résolu.
   */
  const openEditorShell = async (token: string): Promise<"skip" | "ok"> => {
    let view: Awaited<ReturnType<typeof loadCockpitView>>;
    try {
      view = await loadCockpitView();
      cockpitListOk = true;
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      return "skip";
    }
    const real = lookupContainer(token, view.containers);
    const plan = planEditorShell(token, view.containers, real ? openTitlesFor(real) : []);
    if (plan.action === "skip") return "skip";
    if (plan.action === "reveal") {
      const shell = findTrackedShell(plan.title);
      if (shell) shell.term.show();
      return "ok";
    }
    try {
      const label = shortContainerName(plan.name);
      const used = new Set(
        (editorShells.get(plan.name) ?? []).map((shell) => shell.token).filter((t) => t !== null),
      );
      let token = mentionToken(plan.name, plan.title, label);
      if (token === null || used.has(token)) {
        token = null;
        for (let index = 1; index <= 4; index++) {
          const next = shellToken(label, index);
          if (next !== null && !used.has(next)) {
            token = next;
            break;
          }
        }
      }
      // Session journalisée dans le conteneur : indépendant de l'hôte (Windows, macOS, Linux).
      const logPath =
        token === null ? null : containerLogPath(token, randomBytes(4).toString("hex"));
      const projectFile = await readProjects(defaultConfigDir());
      const auditProject = windowProject(projectFile);
      const workdir = await prepareEditorShellWorkspace(
        auditProject?.containers.includes(plan.name)
          ? () => prepareContainerProjectWorkspace(auditProject, plan.name, shellDocker())
          : null,
        (error) =>
          void vscode.window.showWarningMessage(
            t`Partage du projet non vérifié : terminal ouvert dans /workspace. ${formatError(error, getUiLocale())}`,
          ),
      );
      const { shellPath, shellArgs } = await prepareTerminal(
        plan.name,
        undefined,
        logPath === null
          ? terminalShell(currentTerminalPrompt())
          : capturedShell(logPath, currentTerminalPrompt()),
        undefined,
        workdir,
      );
      const projectId = auditProject?.containers.includes(plan.name) ? auditProject.id : null;
      const term = vscode.window.createTerminal({
        name: plan.title,
        shellPath,
        shellArgs: [...shellArgs],
        location: vscode.TerminalLocation.Editor,
        isTransient: true,
      });
      const list = editorShells.get(plan.name) ?? [];
      list.push({
        term,
        token,
        label,
        container: plan.name,
        logPath,
        auditId: newAuditCaptureId(),
        projectId,
      });
      scheduleAudit();
      editorShells.set(plan.name, list);
      term.show();
      void saveWindows();
      broadcastTerminals();
      return "ok";
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      return "skip";
    }
  };

  const mentionFolders = () => (folder ? [folder.uri.fsPath] : []);
  /** Notes Kill Chain du projet actif, pour `@killchain` ; sans projet ou sans note : indisponible. */
  const mentionFindings = async (): Promise<
    | { ok: true; findings: Finding[] }
    | { ok: false; why: "no-project" | "empty"; result: { ok: false; reason: "empty" } }
  > => {
    try {
      const file = await readProjects(defaultConfigDir());
      const active = windowProject(file);
      if (active === null)
        return { ok: false, why: "no-project", result: { ok: false, reason: "empty" } };
      const findings = await readFindings(defaultConfigDir(), active.id);
      return findings.length > 0
        ? { ok: true, findings }
        : { ok: false, why: "empty", result: { ok: false, reason: "empty" } };
    } catch {
      return { ok: false, why: "empty", result: { ok: false, reason: "empty" } };
    }
  };

  const linkForProject = async (
    name: string,
    expectedProjectId?: string,
    verifyContainer?: () => Promise<void>,
  ): Promise<Awaited<ReturnType<typeof linkContainer>>> => {
    if (projectChanging) throw new CodedError("project.absent");
    projectChanging = true;
    try {
      expectedProjectId ??= (await readProjects(defaultConfigDir()))?.activeId ?? undefined;
      return await linkWithProjectWorkspace(name, {
        ...(expectedProjectId && { expectedProjectId }),
        read: () => readProjects(defaultConfigDir()),
        prepare: (project, container) =>
          prepareContainerProjectWorkspace(project, container, shellDocker()),
        prepareRuntime: prepareIfKali,
        link: async (container, projectId) => {
          await verifyContainer?.();
          return linkContainer(container, { expectedProjectId: projectId });
        },
      });
    } catch (error) {
      return await recoverWorkspaceLink(error, verifyContainer !== undefined, async () => {
        const create = t("Créer un conteneur pour ce projet");
        const choose = t("Choisir un autre conteneur");
        const choice = await vscode.window.showWarningMessage(
          formatError(error, getUiLocale()),
          { modal: true, detail: t("Créer un conteneur pour ce projet est recommandé.") },
          create,
          choose,
        );
        if (choice === create) openCockpit(true);
        else if (choice === choose) {
          const view = await loadCockpitView();
          const options = view.containers.filter((row) => row.name !== name && row.canLink);
          const picked = await vscode.window.showQuickPick(
            options.map((row) => ({
              label: row.short,
              description: row.workspace ?? "",
              name: row.name,
            })),
            { title: choose },
          );
          if (picked) {
            // Le prochain parcours doit prendre le verrou et refaire tous les contrôles.
            projectChanging = false;
            return await linkForProject(picked.name, expectedProjectId);
          }
        }
        throw error;
      });
    } finally {
      projectChanging = false;
    }
  };
  /** Conteneurs liés au projet et en marche, au dernier calcul : nourrit les suggestions d'accueil. */
  let runningContainerNames: string[] = [];
  // Chaque proposition est attachée au projet lu à l’envoi, jamais à la seule requête de la webview.
  const proposedLinks = new Map<string, { projectId: string; names: Set<string> }>();
  /** Noms courts pour le menu `@`. Échec de lecture : liste vide (le menu n'invente rien). */
  const containersMessage = async (
    rows?: readonly { name: string; state: "running" | "stopped" }[],
  ) => {
    const empty = { type: "containers" as const, items: [], linkedCount: 0 };
    runningContainerNames = [];
    try {
      const file = await readProjects(defaultConfigDir());
      const project = windowProject(file);
      if (!file || !project || project.containers.length === 0)
        return { ...empty, environment: projectEnvironmentStatus(project) };
      const view =
        rows === undefined
          ? await loadCockpitView({ readProj: async () => ({ ...file, activeId: project.id }) })
          : undefined;
      const linked = (rows ?? view?.containers ?? []).filter((row) =>
        project.containers.includes(row.name),
      );
      const items = containerMentions(linked);
      runningContainerNames = items.filter((c) => c.state === "running").map((c) => c.name);
      return {
        type: "containers" as const,
        items,
        linkedCount: linked.length,
        ...(view && { environment: projectEnvironmentStatus(project, view) }),
      };
    } catch {
      return { ...empty, ...(!rows && { environment: "unknown" as const }) };
    }
  };
  /** Suggestions d'accueil : des codes seulement, calculés par l'hôte d'après l'état du poste. */
  const welcomeMessage = async (view: ChatView) => {
    const configDir = defaultConfigDir();
    const project = windowProject(await readProjects(configDir).catch(() => null));
    return {
      type: "welcome" as const,
      suggestions: welcomeSuggestions({
        hasProvider: !view.noProvider,
        hasProject: !!project,
        programEmpty: project ? programLine(configDir, project.id).state === "none" : false,
        runningContainers: project ? runningContainerNames : [],
        hasLastSession: view.history.some((row) => !row.current),
      }),
    };
  };
  /** Rafraîchit l'état de l'environnement du chat (bandeau « aucun conteneur lié ») ; la page d'observations est dans le Cockpit. */
  const replyEnvironment = async (reply: (message: unknown) => void) => {
    reply(await containersMessage());
  };
  const broadcastContainers = (
    containers: readonly { name: string; state: "running" | "stopped" }[],
  ) => {
    void containersMessage(containers).then((message) => {
      post(message);
      for (const [id, slot] of slots) {
        if (id !== SIDEBAR_CHAT) void slot.panel?.webview.postMessage(message);
      }
    });
  };

  /**
   * Messages d'une webview de chat (barre latérale ou panneau). `reply` répond à cet émetteur.
   */
  const handleChatMessage = async (
    raw: unknown,
    id: string,
    reply: (message: unknown) => void,
    visible: () => boolean,
  ) => {
    const message = parseWebviewMessage(raw);
    if (message === null) return;
    if (message.type === "ready") {
      reply(localeMessage());
      reply({ type: "slashRegistry", commands: slashRegistry() });
    }
    try {
      const conversationOnly = !folder || slots.get(id)?.session?.view().conversationOnly === true;
      setActive(id);
      if (conversationOnly) {
        switch (message.type) {
          case "mentionQuery":
            reply({
              type: "mentionResults",
              query: message.query,
              files: [],
              killchain: { available: false, why: "no-project" },
              sortie: { available: false, why: "empty" },
            });
            return;
          case "openTerminal":
          case "mentionAttach":
          case "linkMention":
          case "openCockpit":
          case "openKillchain":
          case "openToile":
          case "openReport":
            if (message.type === "mentionAttach")
              reply({ type: "mentionRefused", requestId: message.requestId, reason: "path" });
            if (visible()) await vscode.commands.executeCommand("vscode.openFolder");
            return;
          case "slash":
            // Sans dossier, une commande de projet propose d'ouvrir un dossier ; les autres s'exécutent.
            if (findSlash(message.id)?.needsProject) {
              if (visible()) await vscode.commands.executeCommand("vscode.openFolder");
              return;
            }
            break;
          case "setBypass":
          case "setLearning":
          case "setCapability":
          case "refreshTerminals":
          case "refreshEnvironment":
            return;
        }
      }
      // Bypass (ADR 0006) : hôte seul, avant `getSession`. `enabled: true` refusé si la vue est cachée.
      if (message.type === "setBypass") {
        getBypass(id).request(message.enabled, visible(), message.durationMs);
        return;
      }
      // Chat grisé sans fournisseur : ouvre la saisie du jeton (hôte seul, aucune donnée venue de la webview).
      if (message.type === "addProvider" || message.type === "openSystem") {
        openStudio("providers");
        return;
      }
      const s = getSession(id);
      switch (message.type) {
        case "ready":
          if (!conversationOnly) reply(getBypass(id).snapshot());
          reply({ type: "view", view: s.view(), chatId: id });
          if (!conversationOnly) {
            await replyEnvironment(reply);
            reply(await terminalsMessage());
          }
          await s.refreshHistoryProjects();
          await s.loadModels();
          return reply(await welcomeMessage(s.view()));
        case "openCockpit":
          openCockpit();
          return;
        case "linkMention": {
          if (!visible() || projectChanging) return;
          const proposal = proposedLinks.get(id);
          const file = await readProjects(defaultConfigDir());
          if (!proposal?.names.has(message.name) || file?.activeId !== proposal.projectId) return;
          const payload = await linkForProject(message.name, proposal.projectId);
          proposal.names.delete(message.name);
          reply({ type: "containerLinks", items: [...proposal.names].map((name) => ({ name })) });
          broadcastContainers(payload.containers);
          await vscode.commands.executeCommand("redwidow.prepareMission");
          return;
        }
        case "ignoreLinkMention": {
          proposedLinks.get(id)?.names.delete(message.name);
          reply({
            type: "containerLinks",
            items: [...(proposedLinks.get(id)?.names ?? [])].map((name) => ({ name })),
          });
          return;
        }
        case "selectProvider":
          return await s.selectProvider(message.id);
        case "setCapability": {
          // Bascule activer/désactiver dans le chat : l'hôte écrit l'ajout ou le retrait dans `chat.*`.
          const current = s.view().capabilities?.selection;
          if (s.view().busy || s.view().readonly || !current) return;
          const next = await toggleCapability(message.toggle, current);
          return next ? s.setSelection(next) : undefined;
        }
        case "setProvider": {
          const entry = providerChoices(readSettings()).find((p) => p.backend === message.provider);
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
          return reply(await terminalsMessage());
        case "refreshEnvironment":
          if (visible()) {
            await replyEnvironment(reply);
            reply(await welcomeMessage(s.view()));
          }
          return;
        case "mentionQuery": {
          const folders = mentionFolders();
          const files: MentionFile[] = [];
          if (vscode.workspace.isTrusted && folders.length > 0) {
            const found: string[] = [];
            for (const folder of folders) {
              const uris = await vscode.workspace.findFiles(
                new vscode.RelativePattern(folder, mentionGlob(message.query)),
                "**/{node_modules,.git}/**",
                MENTION_MAX_CANDIDATES,
              );
              found.push(...uris.map((uri) => uri.fsPath));
            }
            // Chemin sensible ou hors espace de travail : absent de la liste (checkPathAccess).
            files.push(...listMentionFiles(found, folders));
          }
          const findings = await mentionFindings();
          return reply({
            type: "mentionResults",
            query: message.query,
            files,
            killchain: findings.ok ? { available: true } : { available: false, why: findings.why },
            sortie: lastToolOutput(s.view().items).ok
              ? { available: true }
              : { available: false, why: "empty" },
          });
        }
        case "mentionAttach": {
          const refuse = (reason: string) =>
            reply({ type: "mentionRefused", requestId: message.requestId, reason });
          if (!vscode.workspace.isTrusted) return refuse("path");
          const resolved =
            message.kind === "file"
              ? await resolveMentionFile(message.path ?? "", mentionFolders())
              : message.kind === "sortie"
                ? lastToolOutput(s.view().items)
                : await (async () => {
                    const findings = await mentionFindings();
                    return findings.ok ? killchainSummary(findings.findings) : findings.result;
                  })();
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
          const generation = findingProjectGeneration;
          const validContext = () =>
            (!hasFiles && !message.requestId) ||
            (vscode.workspace.isTrusted &&
              visible() &&
              (!hasFiles || !s.view().busy) &&
              !s.view().stopping &&
              !s.view().readonly &&
              !s.view().noProvider &&
              message.conversation === s.view().conversation &&
              generation === findingProjectGeneration);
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
            if (conversationOnly) {
              if (hasFiles || message.research) {
                result(false);
                if (visible()) await vscode.commands.executeCommand("vscode.openFolder");
                return;
              }
              result(await s.send(message.text));
              return;
            }
            if (!(await projectWorkspaceReady())) {
              result(false);
              return;
            }
            if (projectChanging) {
              void vscode.window.showWarningMessage(
                t("Changement de projet en cours, réessayez ensuite."),
              );
              result(false);
              return;
            }
            const projectFile = await readProjects(defaultConfigDir());
            const project = windowProject(projectFile);
            proposedLinks.delete(id);
            reply({ type: "containerLinks", items: [] });
            if (project && parseMentions(promptForTargets(message.text)).length > 0) {
              const rows = await shellDocker()
                .listLabelPrefix()
                .catch(() => []);
              const names = unlinkedContainerMentions(message.text, rows, project.containers);
              proposedLinks.set(id, { projectId: project.id, names: new Set(names) });
              reply({
                type: "containerLinks",
                items: names.map((name) => ({
                  name,
                  message: formatReason({
                    code: "exegol.containerDenied",
                    params: { name, unlinked: 1 },
                  }),
                })),
              });
            }
            const hashes = parseHashes(message.text);
            let listed: { name: string }[] = [];
            if (hashes.some((token) => findShellByToken(token) === undefined)) {
              try {
                listed = await shellDocker().listLabelPrefix();
              } catch {
                listed = [];
              }
            }
            const classified = classifyMessageHashes(
              hashes,
              (token) => findShellByToken(token) !== undefined,
              listed,
            );
            if (classified.unknown.length > 0) {
              const unknown = classified.unknown;
              void vscode.window.showWarningMessage(
                unknown.length === 1
                  ? t`Terminal introuvable : ${unknown[0]}.`
                  : t`Terminaux introuvables : ${unknown.join(", ")}.`,
              );
            }
            const sections = [];
            for (const token of classified.open) {
              const foundShell = findShellByToken(token);
              const shell = foundShell?.projectId === project?.id ? foundShell : undefined;
              const raw = shell === undefined ? null : await readLogTail(shell);
              if (raw === null) {
                void vscode.window.showWarningMessage(
                  t`La sortie de #${token} est illisible (conteneur arrêté, ou « script » absent de l'image).`,
                );
              }
              sections.push({
                token,
                ...(shell !== undefined ? { container: shell.container } : {}),
                text: raw === null ? t("Sortie illisible.") : readableTerminal(raw),
              });
            }
            // Aucun terminal ouvert ici : envoyer une consigne ne doit jamais créer de fenêtre.
            if (!(await projectWorkspaceReady()) || projectChanging || !validContext()) {
              result(false);
              return;
            }
            const raw = message.text.trim() ? message.text : "Analyse les fichiers joints.";
            const context = withTerminalContext(raw, sections);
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
          s.reset();
          return reply(await welcomeMessage(s.view()));
        case "slash": {
          // Table fermée : l'identifiant est cherché dans le registre, la commande cible est lancée sans argument.
          const entry = findSlash(message.id);
          if (!entry || !visible()) return;
          if (entry.command === null) {
            s.reset();
            return reply(await welcomeMessage(s.view()));
          }
          // Cockpit sur une section précise : la section vient de la table fermée, jamais de la webview.
          if (entry.cockpitSection !== undefined) {
            openCockpit(false, entry.cockpitSection);
            return;
          }
          await vscode.commands.executeCommand(entry.command);
          return;
        }
        case "welcomeAction": {
          // Liste fermée, validée par `parseWebviewMessage` : aucune donnée de la webview n'est exécutée.
          switch (message.action) {
            case "configure-provider":
              openStudio("providers");
              return;
            case "create-project":
              openStudio("project");
              return;
            case "fill-program":
              await vscode.commands.executeCommand("redwidow.openProgram");
              return;
            case "resume-session": {
              const last = s.view().history.find((row) => !row.current);
              if (last) await s.openConversation(last.id);
              return;
            }
          }
          return;
        }
        case "approve":
          return await s.approve(message.toolUseId, message.choice);
        case "timelinePage":
          return await s.timelinePage(message.direction);
        case "timelineExchange":
          return await s.timelineExchange(message.direction, message.id, message.source);
        case "historyRefresh":
          return await s.refreshHistoryProjects();
        case "historyOpen": {
          const owner = chatForConversation(message.id);
          if (owner?.[1].session?.view().conversationOnly) {
            openEditorChat(owner[0]);
            return;
          }
          return await s.openConversation(message.id);
        }
        case "historyResume":
          if (projectChanging) return;
          if ((!conversationOnly && !(await projectWorkspaceReady())) || projectChanging) return;
          {
            const conversation = s.view().readonly?.id;
            const existing = conversation && chatForConversation(conversation);
            if (existing) {
              openEditorChat(existing[0]);
              return;
            }
          }
          {
            // ADR 0049 : une conversation d'un autre projet ne se reprend qu'après un changement de projet confirmé.
            const conversation = s.view().history.find((row) => row.id === s.view().readonly?.id);
            if (conversation) {
              const file = await readProjects(defaultConfigDir());
              const outcome = await resumeFromOtherProject({
                conversation: {
                  id: conversation.id,
                  projectKey: conversation.projectKey ?? "none",
                  projectLabel: conversation.projectLabel ?? t("Sans projet"),
                },
                activeProjectId: windowProject(file)?.id ?? null,
                projectKnown: file?.projects.some((p) => p.id === conversation.projectKey) ?? false,
                confirm: async (text, action) =>
                  (await vscode.window.showWarningMessage(text, { modal: true }, action)) ===
                  action,
                inform: async (text) => {
                  await vscode.window.showWarningMessage(text, { modal: true });
                },
                store: context.globalState,
                switchProject: async (projectId, beforeOpen) => {
                  const target = file?.projects.find((project) => project.id === projectId);
                  if (!target || !isAbsolute(target.workspace)) return false;
                  try {
                    if (!(await stat(target.workspace)).isDirectory()) return false;
                    await beforeOpen();
                    await projectWorkspaceHost.openFolder(target.workspace, true);
                    return true;
                  } catch (error) {
                    void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
                    return false;
                  }
                },
              });
              if (outcome === "cancelled" || outcome === "switched" || outcome === "failed") return;
            }
          }
          return s.resumeConversation();
        case "historyRename":
          return s.renameConversation(message.id, message.title);
        case "historyDelete":
          return await s.deleteConversation(message.id);
        case "historyClear":
          return await s.clearHistory();
        case "watch":
          openWatch(message.toolUseId);
          return;
        case "openTerminal":
          await pickContainerTerminal();
          return;
        case "openReport":
          await openReport();
          return;
        case "openKillchain":
          openKillchain();
          return;
        case "openToile":
          openToile();
          return;
        case "exportChat":
          await exportMissionChat(id);
          return;
        case "openMonitor":
          openMonitor();
          return;
        case "openSessions":
          openSessions();
          return;
      }
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };

  // Colonne des panneaux RedWidow : le groupe d'éditeur qui contient déjà un onglet RedWidow (panneau
  // webview ou terminal d'éditeur « RedWidow : … »), sinon le groupe actif. Jamais `Beside` : il créait
  // un groupe scindé à chaque ouverture au lieu d'ajouter un onglet.
  const redwidowColumn = (): vscode.ViewColumn => {
    for (const group of vscode.window.tabGroups.all) {
      for (const tab of group.tabs) {
        const input = tab.input;
        if (input instanceof vscode.TabInputWebview && input.viewType.includes("redwidow.")) {
          return group.viewColumn;
        }
        if (input instanceof vscode.TabInputTerminal && productTitleSuffix(tab.label) !== null) {
          return group.viewColumn;
        }
      }
    }
    return vscode.ViewColumn.Active;
  };

  const openCockpit = (initialCreate = false, section?: CockpitSection) => {
    if (cockpitPanel) {
      cockpitPanel.reveal();
      if (initialCreate) {
        if (cockpitReady) void cockpitPanel.webview.postMessage({ type: "focusCreate" });
        else cockpitFocusPending = true;
      }
      if (section !== undefined) {
        if (cockpitReady) void cockpitPanel.webview.postMessage({ type: "focusSection", section });
        else cockpitSectionPending = section;
      }
      return;
    }
    if (section !== undefined) cockpitSectionPending = section;
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.cockpit",
      `${PRODUCT_NAME} · Cockpit`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    panelTimes.set(panel, { start: Date.now(), sent: false, rendered: false });
    panelMark(panel, "Cockpit", "création");
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    cockpitPanel = panel;
    let alive = true;
    let operationAbort: AbortController | null = null;
    let selectedVpn: string | undefined;
    /** Racine des conteneurs : réglage machine, ou proposition au premier usage (ADR 0053). */
    const requireContainersRoot = async (signal: AbortSignal): Promise<string> => {
      const root = await ensureContainersRoot({
        readSetting: () => {
          const value = readMachineSetting("containers.root");
          return typeof value === "string" ? value : undefined;
        },
        saveSetting: (path) => writeMachineSetting("containers.root", path),
        home: () => homedir(),
        confirmDefault: async (proposed) => {
          const use = t("Utiliser ce dossier");
          const other = t("Choisir un autre dossier…");
          const choice = await vscode.window.showInformationMessage(
            t("Où ranger les conteneurs ?"),
            {
              modal: true,
              detail: t`Chaque conteneur reçoit son propre dossier sous une racine commune. Dossier proposé : ${proposed}`,
            },
            use,
            other,
          );
          return choice === use ? "use" : choice === other ? "other" : undefined;
        },
        pickFolder: async () => {
          const picked = await vscode.window.showOpenDialog({
            canSelectFolders: true,
            canSelectFiles: false,
            canSelectMany: false,
            openLabel: t("Choisir la racine des conteneurs"),
          });
          return picked?.[0]?.fsPath;
        },
      });
      if (root === undefined) {
        operationAbort?.abort();
        signal.throwIfAborted();
        throw new Error(t("Opération annulée"));
      }
      return root;
    };
    panel.onDidDispose(() => {
      operationAbort?.abort();
      alive = false;
      cockpitPanel = undefined;
      cockpitReady = false;
      cockpitFocusPending = false;
      void saveWindows();
    });
    const view = panel;
    const nonce = makeNonce();
    view.webview.html = cockpitHtml({
      initialCreate,
      locale: getUiLocale(),
      i18nUri: view.webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
      palette: currentPalette(),
      nonce,
      cspSource: view.webview.cspSource,
      scriptUri: view.webview.asWebviewUri(vscode.Uri.joinPath(media, "cockpit.js")).toString(),
      styleUri: view.webview
        .asWebviewUri(vscode.Uri.joinPath(media, "css", "cockpit.css"))
        .toString(),
    });
    // `panel.webview` lève « Webview is disposed » une fois le panneau fermé : on ne le touche plus.
    const postCockpit: (message: unknown) => void = (message) => {
      if (alive && cockpitReady) {
        if ((message as { type?: unknown })?.type === "view") firstViewMark(panel, "Cockpit");
        void view.webview.postMessage(message);
      }
    };

    const pushView = async (loading = false) => {
      if (!alive) return;
      postCockpit(localeMessage());
      if (loading) postCockpit({ type: "view", loading: true });
      try {
        const payload = withMountIssue(
          await loadCockpitView({
            containersRoot: () => {
              const value = readMachineSetting("containers.root");
              return typeof value === "string" ? value : undefined;
            },
          }),
        );
        if (!alive) return;
        postCockpit(payload);
        broadcastContainers(payload.containers);
        void refreshContainerStatus();
        if (payload.projectInvalid) {
          void vscode.window.showErrorMessage(
            t("Projet invalide : fichier project.json illisible ou incomplet."),
          );
        }
      } catch (error) {
        if (alive) void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      }
    };

    const runOperation = async (
      stage: string,
      work: (signal: AbortSignal, report: (message: unknown) => void) => Promise<void | string>,
      /** Exécuté après le message final de succès : la réinitialisation du formulaire vient en dernier. */
      afterSuccess?: () => void,
    ) => {
      if (operationAbort) return;
      const controller = new AbortController();
      operationAbort = controller;
      let lastReportAt = 0;
      let lastStage: unknown;
      const report = (fields: unknown) => {
        const data = fields as { stage?: unknown };
        const now = Date.now();
        if (data.stage === lastStage && now - lastReportAt < 120) return;
        lastStage = data.stage;
        lastReportAt = now;
        postCockpit({ type: "operation", busy: true, ...(fields as object) });
      };
      report({ stage });
      try {
        const completedStage = await work(controller.signal, report);
        postCockpit({ type: "operation", busy: false, stage: completedStage ?? t("Terminé") });
        afterSuccess?.();
      } catch (error) {
        const cancelled = controller.signal.aborted;
        postCockpit({
          type: "operation",
          busy: false,
          stage: cancelled ? t("Opération annulée") : t("Échec de l’opération"),
          ...(!cancelled && { error: formatError(error, getUiLocale()) }),
        });
        if (!cancelled) void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      } finally {
        if (operationAbort === controller) operationAbort = null;
        await pushView();
      }
    };

    view.webview.onDidReceiveMessage(async (raw: unknown) => {
      const message = parseCockpitMessage(raw);
      if (message === null) {
        postCockpit({
          type: "operation",
          busy: false,
          stage: t("Paramètres invalides"),
          error: t("Vérifiez le nom, l’image, le dossier et les options de création."),
        });
        return;
      }
      if (message.type === "ready") {
        if (cockpitReady) return;
        cockpitReady = true;
        panelMark(panel, "Cockpit", "prêt");
        void pushView(true);
        if (cockpitFocusPending) {
          cockpitFocusPending = false;
          postCockpit({ type: "focusCreate" });
        }
        if (cockpitSectionPending !== undefined) {
          postCockpit({ type: "focusSection", section: cockpitSectionPending });
          cockpitSectionPending = undefined;
        }
        return;
      }
      if (message.type === "rendered") {
        if (cockpitReady) firstRenderMark(panel, "Cockpit");
        return;
      }
      if (!cockpitReady) return;
      if (message.type === "cancelOperation") {
        operationAbort?.abort();
        return;
      }
      if (operationAbort && message.type !== "refresh") return;

      try {
        switch (message.type) {
          case "refresh":
            return void pushView(true);
          case "link": {
            await pushView(true);
            const linkedView = await linkForProject(message.name);
            postCockpit(linkedView);
            await vscode.commands.executeCommand("redwidow.prepareMission");
            return;
          }
          case "setPrimary": {
            await pushView(true);
            postCockpit(await setPrimary(message.name));
            void refreshContainerStatus();
            return;
          }
          case "activateProject": {
            // Même chemin que le studio : refus pendant un tour, Bypass coupé, dossier ouvert.
            await changeProject(async () => {
              await activateSelectedProject(defaultConfigDir(), message.projectId);
              return undefined;
            });
            return;
          }
          case "dismissMountIssue":
            mountIssue = undefined;
            return void pushView();
          case "relocateProject": {
            // Jamais sans confirmation modale ; la destination est calculée par l'hôte (ADR 0053).
            await relocateProjectToContainer(message.projectId, message.container);
            return void pushView(true);
          }
          case "openProgram":
            openProgram();
            return;
          case "openEngagement":
            openEngagement();
            return;
          case "openWorkspace": {
            const st = await linkedProjectStatus({
              readProj: async (configDir) => {
                const file = await readProjects(configDir);
                return file && { ...file, activeId: windowProject(file)?.id ?? null };
              },
            });
            if (st === null) return;
            const uri = vscode.Uri.file(st.workspace);
            try {
              const stat = await vscode.workspace.fs.stat(uri);
              if (stat.type !== vscode.FileType.Directory) {
                throw new Error("not-dir");
              }
            } catch {
              void vscode.window.showErrorMessage(t`Dossier inaccessible : ${st.workspace}`);
              return;
            }
            const folders = vscode.workspace.workspaceFolders ?? [];
            const known = folders.findIndex((f) => f.uri.fsPath === uri.fsPath);
            if (known < 0) {
              vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri });
            }
            await vscode.commands.executeCommand("revealInExplorer", uri);
            return;
          }
          case "terminal": {
            // Candidats = conteneurs liés au projet actif ET en cours ; jamais mémorisé.
            const view = await loadCockpitView();
            const choices = linkedTerminalChoices(view.containers);
            if (choices.length === 0) return;
            const only = choices.length === 1 ? choices[0] : undefined;
            if (only !== undefined) {
              await openEditorShell(only.name);
              return;
            }
            const choice = await vscode.window.showQuickPick(
              choices.map((item) => ({
                label: item.short,
                description: item.primary ? "primary" : "",
                item,
              })),
              { title: t`${PRODUCT_NAME} : terminal du projet`, ignoreFocusOut: true },
            );
            if (!choice) return;
            const result = await openEditorShell(choice.item.name);
            if (result === "skip") {
              void vscode.window.showErrorMessage(t("Conteneur introuvable."));
            }
            return;
          }
          case "start":
            return await runOperation(t("Démarrage du conteneur…"), async (signal) => {
              signal.throwIfAborted();
              await controlListedContainer("start", message.name);
              signal.throwIfAborted();
              await prepareIfKali(message.name);
            });
          case "stop":
            return await runOperation(t("Arrêt du conteneur…"), async (signal) => {
              signal.throwIfAborted();
              await controlListedContainer("stop", message.name);
            });
          case "createExegol":
            return await runOperation(t("Préparation Exegol…"), async (signal, report) => {
              if (message.vpn && !selectedVpn)
                throw new Error(t("Choisissez une configuration VPN avec le bouton VPN."));
              if (
                (message.desktop || message.vpn) &&
                message.network !== undefined &&
                message.network !== "nat"
              )
                throw new Error(t("Le VPN et le bureau web nécessitent le réseau NAT."));
              signal.throwIfAborted();
              const root = await requireContainersRoot(signal);
              const plan = await planContainer("exegol", message.name, root, {
                listContainerNames: async () =>
                  (await shellDocker().listLabelPrefix({ signal })).map((row) => row.name),
                listRootFolders: listFolderNames,
              });
              const containerName = `exegol-${plan.name}`;
              const existing = await loadCockpitView();
              if (
                existing.containers.some(
                  (item) => item.name === plan.name || item.short === plan.name,
                )
              )
                throw new Error(t("Ce conteneur existe déjà. Utilisez Démarrer dans la liste."));
              if (
                vscode.window.terminals.some((terminal) =>
                  [`création ${plan.name}`, `creation ${plan.name}`].includes(
                    productTitleSuffix(terminal.name) ?? "",
                  ),
                )
              )
                throw new Error(t("Une création de ce nom est déjà ouverte dans un terminal."));
              signal.throwIfAborted();
              report({ stage: t("Création du conteneur dans le terminal…") });
              const closed = new AbortController();
              const watching = AbortSignal.any([signal, closed.signal]);
              let terminalClose: vscode.Disposable | undefined;
              try {
                const folder = await createInReservedFolder(
                  root,
                  plan.folder,
                  async (reserved) => {
                    await awaitCreatedContainer(plan.name, {
                      signal: watching,
                      list: () => shellDocker().listLabelPrefix({ signal: watching }),
                      start: async () => {
                        const terminal = await startContainerTerminal(
                          {
                            name: plan.name,
                            ...(message.image && { image: message.image }),
                            workspacePath: reserved,
                            ...(message.vpn && selectedVpn && { vpnPath: selectedVpn }),
                            ...(message.desktop !== undefined && { desktop: message.desktop }),
                            ...(message.desktopPort !== undefined && {
                              desktopPort: message.desktopPort,
                            }),
                            network: message.network ?? "nat",
                            gui: false,
                            exegolResources: message.shareResources ?? true,
                            myResources: message.shareMyResources ?? true,
                          },
                          signal,
                        );
                        terminalClose = vscode.window.onDidCloseTerminal((term) => {
                          if (term === terminal) closed.abort();
                        });
                      },
                    });
                    return reserved;
                  },
                  {
                    containerExists: async () =>
                      (await shellDocker().listLabelPrefix()).some(
                        (row) => row.name === containerName,
                      ),
                  },
                );
                return t`Conteneur créé. Dossier partagé : ${folder}`;
              } finally {
                terminalClose?.dispose();
              }
            });
          case "createKali":
            return await runOperation(t("Préparation de l’image Kali…"), async (signal, report) => {
              const recorder = createRecorder();
              let lastReport = 0;
              const unsubscribe = recorder.subscribe((event) => {
                if (event.kind === "process.output" && Date.now() - lastReport > 250) {
                  lastReport = Date.now();
                  report({
                    stage: t("Préparation de l’image Kali…"),
                    message: event.line.slice(-512),
                  });
                }
              });
              try {
                const root = await requireContainersRoot(signal);
                const plan = await planContainer("kali", message.name, root, {
                  listContainerNames: async () =>
                    (await shellDocker().listLabelPrefix({ signal })).map((row) => row.name),
                  listRootFolders: listFolderNames,
                });
                if ((await loadCockpitView()).containers.some((item) => item.name === plan.name))
                  throw new Error(t("Ce conteneur existe déjà. Utilisez Démarrer dans la liste."));
                const options = {
                  recorder,
                  signal,
                  onProgress: (progress: import("@redwidow/core").DockerImageProgress) =>
                    report({
                      stage:
                        progress.stage === "build"
                          ? t("Installation des outils Kali…")
                          : t("Téléchargement de l’image…"),
                      message: progress.status,
                      layers: progress.layers,
                    }),
                };
                const image =
                  message.image === REDWIDOW_KALI_IMAGE
                    ? await ensureRedWidowKaliImage(options)
                    : message.image;
                if (message.image !== REDWIDOW_KALI_IMAGE) {
                  const images = await listCockpitImages();
                  // Les deux références proposées ne prouvent pas leur présence locale.
                  const local = await createDockerClient({ recorder, binary: "docker" }).images();
                  if (
                    !local.some(
                      (item) => `${item.repository}:${item.tag}` === image || item.id === image,
                    )
                  ) {
                    if (!images.includes(image))
                      throw new Error(t("Image Kali absente de la sélection courante."));
                    await pullDockerImage(image, options);
                  }
                }
                signal.throwIfAborted();
                report({ stage: t("Création et démarrage du conteneur…"), layers: [] });
                const folder = await createInReservedFolder(
                  root,
                  plan.folder,
                  async (reserved) => {
                    await createDockerClient({ recorder, binary: "docker" }).createKaliContainer({
                      image,
                      name: plan.name,
                      source: reserved,
                      signal,
                    });
                    return reserved;
                  },
                  {
                    containerExists: async () =>
                      (await shellDocker().listLabelPrefix()).some((row) => row.name === plan.name),
                  },
                );
                signal.throwIfAborted();
                report({ stage: t("Vérification du serveur MCP Kali…"), layers: [] });
                await prepareKaliContainer(plan.name, {
                  recorder,
                  signal,
                  onStage: (stage) => report({ stage: t`Serveur MCP Kali : ${stage}` }),
                });
                return t`Conteneur créé. Dossier partagé : ${folder}`;
              } finally {
                unsubscribe();
                recorder.close();
              }
            });
          case "remove":
            return await runOperation(t("Suppression du conteneur…"), async (signal) => {
              const result = await removeListedContainer(message.name, {
                signal,
                confirm: async (info) => {
                  const action = t("Supprimer le conteneur");
                  const projects = info.projects.map((p) => p.name).join(", ") || t("aucun");
                  const choice = await vscode.window.showWarningMessage(
                    t`Supprimer ${info.name} (${info.family}) ?${info.force ? t(" Il est en cours et sera arrêté de force.") : ""} Les fichiers internes non montés seront perdus. Les images, volumes et dossiers hôtes sont conservés. Projets associés : ${projects}.`,
                    {
                      modal: true,
                      detail: info.projects
                        .map(
                          (project) =>
                            t`Le projet reste sur votre PC dans ${project.workspace} ; seuls les fichiers créés hors de /workspace dans le conteneur sont perdus.`,
                        )
                        .join("\n"),
                    },
                    action,
                  );
                  return choice === action && !signal.aborted;
                },
              });
              if (result.status === "cancelled") {
                signal.throwIfAborted();
                return;
              }
              for (const shell of editorShells.get(message.name) ?? []) shell.term.dispose();
              editorShells.delete(message.name);
              if (result.status === "partial")
                throw new Error(
                  t`Le conteneur est supprimé, mais ses associations restent à nettoyer : ${formatError(result.error, getUiLocale())}`,
                );
              await pushStudio();
              await refreshContainerStatus();
            });
          case "pickVpn": {
            const kind = await vscode.window.showQuickPick(
              [
                { label: t("Fichier OpenVPN / WireGuard"), directory: false },
                { label: t("Dossier OpenVPN (certificats séparés)"), directory: true },
              ],
              { title: t("Configuration VPN Exegol") },
            );
            if (!kind) return;
            const directory = kind.directory;
            const picked = await vscode.window.showOpenDialog({
              canSelectFiles: !directory,
              canSelectFolders: directory,
              canSelectMany: false,
              ...(!directory && { filters: { VPN: ["ovpn", "conf"] } }),
              openLabel: t("Choisir le VPN"),
            });
            if (!picked?.[0]) return;
            selectedVpn = picked[0].fsPath;
            postCockpit({ type: "pickedVpn", label: basename(selectedVpn) });
            return;
          }
          case "listImages":
            postCockpit({ type: "images", images: await listCockpitImages() });
            return;
        }
      } catch (error) {
        void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
        await pushView(true);
      }
    });

    panel.onDidChangeViewState(() => {
      if (panel.visible) void pushView(true);
    });
    void saveWindows();
  };

  const saveWindows = async () => {
    if (restoring) return;
    const entries: WindowEntry[] = [];
    for (const [id, slot] of slots) {
      if (id === SIDEBAR_CHAT) continue;
      if (slot.panel) entries.push({ kind: "chat", chatId: id });
    }
    for (const [container, terms] of editorShells) {
      for (const _term of terms) {
        if (entries.length >= WINDOW_CAP) break;
        entries.push({ kind: "terminal", container });
      }
    }
    if (!cockpitListOk) {
      for (const container of pendingTerminalRestore) {
        if (entries.length >= WINDOW_CAP) break;
        const n = entries.filter((e) => e.kind === "terminal" && e.container === container).length;
        if (n >= 4) continue;
        entries.push({ kind: "terminal", container });
      }
    }
    // Le Monitor n'est plus une fenêtre : sa Liste est un sous-onglet de la Mission (entrée `mission`).
    if (monitorPanel && monitorPanel !== missionPanel) entries.push({ kind: "monitor" });
    if (cockpitPanel) entries.push({ kind: "cockpit" });
    if (studioPanel) entries.push({ kind: "settings" });
    if (missionPanel) {
      const { tab, sub } = missionState.target;
      entries.push({ kind: "mission", tab, ...(sub !== undefined && { sub }) });
    }
    await context.workspaceState.update(WINDOWS_KEY, entries);
  };
  const pushMonitor = (view?: ChatView) => {
    const panel = monitorPanel;
    if (!panel) return;
    const name = chatName(activeId);
    // Monté dans la Mission, le titre de l'onglet d'éditeur reste celui de la Mission.
    if (panel !== missionPanel) panel.title = `${PRODUCT_NAME} · Monitor · ${name}`;
    void panel.webview.postMessage({ type: "title", text: name });
    const shown = view ?? slots.get(activeId)?.session?.view();
    if (shown)
      void panel.webview.postMessage({
        type: "view",
        chatId: activeId,
        view: monitorChatView(shown),
      });
  };
  const setActive = (id: string) => {
    activeId = id;
    renderBypass(getBypass(id).snapshot());
    pushMonitor();
    // La Toile suit le chat actif : l'empreinte est oubliée pour que la page reparte de la vue du nouveau chat.
    toilePayload = "";
    if (toilePanel) scheduleToile();
  };
  const mountChatHtml = (webview: vscode.Webview) => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const nonce = makeNonce();
    webview.html = chatHtml({
      locale: getUiLocale(),
      terminalShortcut: shortcutLabel("openTerminal"),
      i18nUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
      palette: currentPalette(),
      nonce,
      cspSource: webview.cspSource,
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "chat.js")).toString(),
      uiUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "ui.js")).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "css", "chat.css")).toString(),
    });
  };
  /** Monitor, Sortie et Rapport : pages en lecture seule, sans composer ni contrôle de chat. */
  const mountViewerHtml = (webview: vscode.Webview, kind: ViewerKind) => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const uri = (...parts: string[]) =>
      webview.asWebviewUri(vscode.Uri.joinPath(media, ...parts)).toString();
    webview.html = viewerHtml({
      kind,
      locale: getUiLocale(),
      palette: currentPalette(),
      nonce: makeNonce(),
      cspSource: webview.cspSource,
      i18nUri: uri("i18n.js"),
      iconsUri: uri("icons.js"),
      uiUri: uri("ui.js"),
      scriptUri: uri("viewer.js"),
      styleUri: uri("css", "viewer.css"),
    });
  };
  /** Enregistre le contenu visible d'une page en lecture seule ; nom et dossier restent au choix de l'utilisateur. */
  const exportViewerText = async (kind: "monitor" | "watch", text: string) => {
    try {
      const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
      const name = kind === "monitor" ? "monitor-redwidow.txt" : "sortie-redwidow.txt";
      const destination = await vscode.window.showSaveDialog({
        title:
          kind === "monitor"
            ? t("Enregistrer le contenu du Monitor en texte")
            : t("Enregistrer la sortie en texte"),
        ...(folder && { defaultUri: vscode.Uri.joinPath(folder, name) }),
        filters: { [t("Texte")]: ["txt"] },
      });
      if (!destination) return;
      if (
        vscode.workspace.textDocuments.some(
          (document) => document.isDirty && document.uri.toString() === destination.toString(),
        )
      )
        throw new Error(
          t("Ce fichier contient des modifications non enregistrées. Choisissez un autre nom."),
        );
      await vscode.workspace.fs.writeFile(destination, Buffer.from(text, "utf8"));
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  const nextChatId = () => {
    let id = "";
    do {
      id = `c${randomBytes(12).toString("hex")}`;
    } while (slots.has(id));
    return id;
  };
  const openEditorChat = (existing?: string): void => {
    if (
      existing === SIDEBAR_CHAT &&
      !slots.has(existing) &&
      !folder &&
      availableFolders().length > 1
    ) {
      void chooseWindowFolder()
        .then((selected) => {
          if (selected) openEditorChat(existing);
        })
        .catch(
          (error: unknown) =>
            void vscode.window.showErrorMessage(formatError(error, getUiLocale())),
        );
      return;
    }
    const id = existing ?? nextChatId();
    const current = slots.get(id);
    if (current?.panel) {
      current.panel.reveal();
      setActive(id);
      return;
    }
    try {
      getSession(id);
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.chatPanel",
      `${PRODUCT_NAME} · ${chatName(id)}`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: id === SIDEBAR_CHAT,
        localResourceRoots: [media],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    const slot = slots.get(id);
    if (!slot) return;
    slot.panel = panel;
    panel.title = `${PRODUCT_NAME} · ${chatName(id)}`;
    mountChatHtml(panel.webview);
    panel.onDidDispose(() => {
      delete slot.panel;
      if (slot.session?.view().conversationOnly) {
        if (activeId === id) setActive(SIDEBAR_CHAT);
        scheduleSessions();
        void saveWindows();
        return;
      }
      if (id === SIDEBAR_CHAT) {
        slot.session?.stop();
        bypassHosts.get(id)?.reset();
        scheduleSessions();
        return;
      }
      releaseChat(id, slot);
      if (activeId === id) setActive(SIDEBAR_CHAT);
      else pushMonitor();
      scheduleSessions();
      void saveWindows();
    });
    panel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) setActive(id);
    });
    panel.webview.onDidReceiveMessage((raw: unknown) =>
      handleChatMessage(
        raw,
        id,
        (message) => void panel.webview.postMessage(message),
        () => panel.visible,
      ),
    );
    setActive(id);
    void saveWindows();
  };
  const openWatch = (toolUseId: string) => {
    const chatId = activeId;
    const existing = watches.find(
      (watch) => watch.chatId === chatId && watch.toolUseId === toolUseId,
    );
    if (existing) {
      existing.panel.reveal();
      const view = slots.get(chatId)?.session?.view();
      if (view)
        void existing.panel.webview.postMessage({
          type: "view",
          view: monitorChatView(view, toolUseId),
          chatId,
        });
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.watch",
      t`${PRODUCT_NAME} · Sortie`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        localResourceRoots: [media],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    const watch = { panel, chatId, toolUseId };
    watches.push(watch);
    mountViewerHtml(panel.webview, "watch");
    panel.onDidDispose(() => {
      const at = watches.indexOf(watch);
      if (at >= 0) watches.splice(at, 1);
    });
    panel.webview.onDidReceiveMessage((raw: unknown) => {
      const message = parseWebviewMessage(raw);
      if (message?.type === "exportText") {
        void exportViewerText("watch", message.text);
        return;
      }
      if (message?.type !== "ready") return;
      void panel.webview.postMessage(localeMessage());
      const view = slots.get(chatId)?.session?.view();
      if (view)
        void panel.webview.postMessage({
          type: "view",
          view: monitorChatView(view, toolUseId),
          chatId,
        });
    });
  };

  /**
   * Grille des sessions : tous les chats ouverts (latéral et éditeur), triés par urgence. Lecture
   * seule : un clic ouvre le chat, jamais une réponse d'approbation (la gate reste l'unique autorité).
   */
  const sessionChats = (): SessionGridChat[] => {
    const chats: SessionGridChat[] = [];
    for (const [id, slot] of slots) {
      if (!slot.session) continue;
      chats.push({
        id,
        name: chatName(id),
        location: "editor",
        view: slot.session.view(),
      });
    }
    return chats;
  };
  const pushSessions = () => {
    const panel = sessionsPanel;
    if (!panel) return;
    const tiles = buildSessionGrid(sessionChats(), approvalWatch.order());
    void panel.webview.postMessage({ type: "view", tiles });
  };
  let sessionsTimer: ReturnType<typeof setTimeout> | undefined;
  /** Les vues arrivent en rafale pendant un tour : une mise à jour de la grille par intervalle. */
  const scheduleSessions = () => {
    if (!sessionsPanel || sessionsTimer !== undefined) return;
    sessionsTimer = setTimeout(() => {
      sessionsTimer = undefined;
      pushSessions();
    }, 100);
  };
  context.subscriptions.push({
    dispose: () => {
      if (sessionsTimer !== undefined) clearTimeout(sessionsTimer);
    },
  });
  const openSessions = () => {
    if (sessionsPanel) {
      sessionsPanel.reveal();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.sessions",
      t`${PRODUCT_NAME} · Sessions`,
      redwidowColumn(),
      { enableScripts: true, enableCommandUris: false, localResourceRoots: [media] },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    sessionsPanel = panel;
    panel.onDidDispose(() => {
      if (sessionsPanel === panel) sessionsPanel = undefined;
    });
    panel.webview.html = sessionsHtml({
      locale: getUiLocale(),
      i18nUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
      palette: currentPalette(),
      nonce: makeNonce(),
      cspSource: panel.webview.cspSource,
      scriptUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(media, "sessions.js")).toString(),
      styleUri: panel.webview
        .asWebviewUri(vscode.Uri.joinPath(media, "css", "sessions.css"))
        .toString(),
    });
    panel.webview.onDidReceiveMessage((raw: unknown) => {
      const message = parseSessionsMessage(raw);
      if (message === null) return;
      if (message.type === "ready") {
        void panel.webview.postMessage(localeMessage());
        pushSessions();
        return;
      }
      // Seuls les chats ouverts s'ouvrent ; un identifiant inconnu est ignoré.
      if (!slots.get(message.chatId)?.session) return;
      openEditorChat(message.chatId);
    });
  };

  /**
   * Fiche programme (ADR 0040) : voir, valider, suspendre, reprendre un hôte arrêté. L'hôte
   * mémorise la vue (donc l'empreinte) au moment de l'affichage ; la webview ne renvoie jamais
   * d'empreinte ni d'URL. Chaque geste passe par une modale native confirmée côté hôte.
   */
  const refreshCockpitMetadata = async (projectId: string) => {
    const panel = cockpitPanel;
    if (!panel || !cockpitReady) return;
    if ((await readProjectChoices(defaultConfigDir())).activeId !== projectId) return;
    if (cockpitPanel !== panel || !cockpitReady) return;
    await panel.webview.postMessage({
      type: "projectMetadata",
      program: programLine(defaultConfigDir(), projectId),
      engagement: engagementLine(defaultConfigDir(), projectId) ?? null,
    });
  };
  const openProgramPanel = () => {
    if (programPanel) {
      programPanel.reveal();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.program",
      `${PRODUCT_NAME} · ${t("Fiche programme")}`,
      redwidowColumn(),
      { enableScripts: true, enableCommandUris: false, localResourceRoots: [media] },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    programPanel = panel;
    attachPage(panel, createProgramPage(panel));
    panel.onDidDispose(() => {
      programPanel = undefined;
    });
  };
  /** Page Fiche programme, montable dans n'importe quel panneau (lot 8). */
  const createProgramPage = (panel: vscode.WebviewPanel): PageHost => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    let alive = true;
    let displayed: { projectId: string; view: ProgramView } | null = null;
    // Une fois le panneau fermé, `panel.webview` lève : on ne le touche plus.
    const postProgram = (message: unknown) => {
      if (alive) void panel.webview.postMessage(message);
    };
    const reportError = (error: unknown) =>
      postProgram({ type: "error", text: cleanText(formatError(error, getUiLocale()), 500) });
    const activeProjectId = async () => (await readWindowProjectChoices()).activeId;
    const push = async () => {
      try {
        const projectId = await activeProjectId();
        if (projectId === null) {
          displayed = null;
          postProgram({ type: "error", text: t("Aucun projet actif.") });
          return;
        }
        const view = await createProgramControls(defaultConfigDir(), projectId).view();
        displayed = { projectId, view };
        postProgram(localeMessage());
        postProgram({ type: "view", view });
        await refreshCockpitMetadata(projectId);
      } catch (error) {
        reportError(error);
      }
    };
    /** Contrôles du projet affiché ; le projet actif ne doit pas avoir changé depuis l'affichage. */
    const controlsForDisplayed = async () => {
      const shown = displayed;
      if (shown === null) throw new Error(t("Rien n’est affiché. Actualisez la page."));
      if ((await activeProjectId()) !== shown.projectId) {
        await push();
        throw new Error(t("Le projet actif a changé. Recommencez l’action."));
      }
      return { shown, controls: createProgramControls(defaultConfigDir(), shown.projectId) };
    };
    const confirmModal = async (message: string, detail: string, action: string) =>
      (await vscode.window.showWarningMessage(message, { modal: true, detail }, action)) === action;

    const onMessage = async (raw: unknown) => {
      const message = parseProgramMessage(raw);
      if (message === null) return;
      try {
        if (message.type === "ready" || message.type === "refresh") {
          await push();
          return;
        }
        if (message.type === "openCitation") {
          const url = displayed === null ? null : citationUrl(displayed.view, message.field);
          if (url === null) return;
          const open = t("Ouvrir dans le navigateur");
          if (
            await confirmModal(
              t("Ouvrir cette source ?"),
              t`Adresse : ${cleanText(url, 300)}\n\nElle provient de la fiche, qui est une donnée non fiable.`,
              open,
            )
          )
            await vscode.env.openExternal(vscode.Uri.parse(url));
          return;
        }
        if (!vscode.workspace.isTrusted) return;
        if (message.type === "askAgent") {
          await controlsForDisplayed();
          const sent = await startProgramDraft(message.url, {
            nextId: nextChatId,
            create: (id) => getSession(id, "programDraft"),
            open: openEditorChat,
          });
          if (!sent) {
            void vscode.window.showWarningMessage(
              t("Le chat n’est pas disponible (occupé, sans fournisseur ou en lecture seule)."),
            );
          }
          return;
        }
        const { shown, controls } = await controlsForDisplayed();
        if (message.type === "importFile") {
          const picked = await vscode.window.showOpenDialog({
            canSelectMany: false,
            canSelectFiles: true,
            canSelectFolders: false,
            filters: { JSON: ["json"] },
            openLabel: t("Importer la fiche"),
          });
          const file = picked?.[0];
          if (file === undefined) return;
          if ((await vscode.workspace.fs.stat(file)).size > PROGRAM_IMPORT_MAX_BYTES)
            throw new Error(t("Ce fichier est trop volumineux pour une fiche programme."));
          const text = new TextDecoder("utf-8").decode(await vscode.workspace.fs.readFile(file));
          // Importer n'approuve rien : la validation reste le geste de la modale ci-dessous.
          await controls.importDraft(text);
        } else if (message.type === "validate") {
          const digest = shown.view.digest;
          if (digest === undefined || !shown.view.canValidate) return;
          const action = t("Valider la fiche");
          if (
            !(await confirmModal(
              t("Valider la fiche programme ?"),
              t`Empreinte : ${digest}\n\nLa fiche devient la référence du périmètre, du rythme et du suffixe User-Agent pour ce projet. Vérifiez qu’elle correspond au programme officiel.`,
              action,
            ))
          )
            return;
          // L'empreinte est celle affichée : si le brouillon a changé depuis, rien n'est écrit.
          await controls.validate(digest);
        } else if (message.type === "suspend") {
          if (!shown.view.canSuspend) return;
          const action = t("Suspendre");
          if (
            !(await confirmModal(
              t("Suspendre la fiche programme ?"),
              t(
                "Le projet revient au profil généraliste ; la fiche et son empreinte sont conservées.",
              ),
              action,
            ))
          )
            return;
          await controls.suspend();
        } else if (message.type === "resume") {
          const host = shown.view.haltedHosts.find((h) => h === message.host.toLowerCase());
          if (host === undefined) return;
          const action = t("Reprendre");
          if (
            !(await confirmModal(
              t`Reprendre l’hôte ${cleanText(host, 253)} ?`,
              t(
                "L’hôte avait été arrêté par le contrôle de rythme (réponses de limitation ou blocage). Les requêtes pourront reprendre.",
              ),
              action,
            ))
          )
            return;
          await controls.resume(host);
        }
      } catch (error) {
        reportError(error);
      }
      await push();
    };
    return {
      render: (webview) => {
        webview.html = programHtml({
          locale: getUiLocale(),
          i18nUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
          palette: currentPalette(),
          nonce: makeNonce(),
          cspSource: webview.cspSource,
          scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "program.js")).toString(),
          styleUri: webview
            .asWebviewUri(vscode.Uri.joinPath(media, "css", "program.css"))
            .toString(),
        });
      },
      onMessage,
      onReady: push,
      dispose: () => {
        alive = false;
      },
    };
  };

  /**
   * Engagement red team (ADR 0041) : engagement, arrêt d'urgence, plan de campagne, journal et
   * clôture. Même principe que la fiche programme : l'hôte mémorise la vue (donc les empreintes) au
   * moment de l'affichage ; la webview ne renvoie jamais d'empreinte, de chemin ni d'URL. Chaque
   * geste passe par une modale native confirmée côté hôte. Aucun journal de session n'existe côté
   * hôte : les événements d'état ne sont pas émis ici (le geste n'en dépend pas).
   */
  const openEngagementPanel = () => {
    if (engagementPanel) {
      engagementPanel.reveal();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.engagement",
      `${PRODUCT_NAME} · ${t("Engagement")}`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    engagementPanel = panel;
    attachPage(panel, createEngagementPage(panel));
    panel.onDidDispose(() => {
      engagementPanel = undefined;
    });
  };
  /** Page Engagement, montable dans n'importe quel panneau (lot 8). */
  const createEngagementPage = (panel: vscode.WebviewPanel): PageHost => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    let alive = true;
    let displayed: { projectId: string; view: EngagementPageView } | null = null;
    const postEngagement = (message: unknown) => {
      if (alive) void panel.webview.postMessage(message);
    };
    const reportError = (error: unknown) =>
      postEngagement({ type: "error", text: cleanText(formatError(error, getUiLocale()), 500) });
    const activeProjectId = async () => (await readWindowProjectChoices()).activeId;
    const push = async () => {
      try {
        const projectId = await activeProjectId();
        if (projectId === null) {
          displayed = null;
          postEngagement({ type: "error", text: t("Aucun projet actif.") });
          return;
        }
        const view = await createEngagementControls(defaultConfigDir(), projectId).view();
        displayed = { projectId, view };
        postEngagement(localeMessage());
        postEngagement({ type: "view", view });
        await refreshCockpitMetadata(projectId);
      } catch (error) {
        reportError(error);
      }
    };
    /** Contrôles du projet affiché ; le projet actif ne doit pas avoir changé depuis l'affichage. */
    const controlsForDisplayed = async () => {
      const shown = displayed;
      if (shown === null) throw new Error(t("Rien n’est affiché. Actualisez la page."));
      if ((await activeProjectId()) !== shown.projectId) {
        await push();
        throw new Error(t("Le projet actif a changé. Recommencez l’action."));
      }
      return { shown, controls: createEngagementControls(defaultConfigDir(), shown.projectId) };
    };
    const confirmModal = async (message: string, detail: string, action: string) =>
      (await vscode.window.showWarningMessage(message, { modal: true, detail }, action)) === action;
    /** Lit un fichier JSON choisi dans un dialogue natif (aucun chemin ne vient de la webview). */
    const pickJson = async (openLabel: string): Promise<string | null> => {
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        filters: { JSON: ["json"] },
        openLabel,
      });
      const file = picked?.[0];
      if (file === undefined) return null;
      if ((await vscode.workspace.fs.stat(file)).size > ENGAGEMENT_IMPORT_MAX_BYTES)
        throw new Error(t("Ce fichier est trop volumineux pour un engagement ou un plan."));
      return new TextDecoder("utf-8").decode(await vscode.workspace.fs.readFile(file));
    };

    const onMessage = async (raw: unknown) => {
      const message = parseEngagementMessage(raw);
      if (message === null) return;
      try {
        if (message.type === "ready" || message.type === "refresh") {
          await push();
          return;
        }
        if (message.type === "openCitation") {
          const url =
            displayed === null ? null : engagementCitationUrl(displayed.view, message.field);
          if (url === null) return;
          const open = t("Ouvrir dans le navigateur");
          if (
            await confirmModal(
              t("Ouvrir cette source ?"),
              t`Adresse : ${cleanText(url, 300)}\n\nElle provient de la fiche, qui est une donnée non fiable.`,
              open,
            )
          )
            await vscode.env.openExternal(vscode.Uri.parse(url));
          return;
        }
        if (!vscode.workspace.isTrusted) return;
        const { shown, controls } = await controlsForDisplayed();
        if (message.type === "halt") {
          const action = t("Activer l'arrêt");
          if (
            !(await confirmModal(
              t("Activer l'arrêt d'urgence ?"),
              t(
                "Toute action de l'agent sur ce projet sera refusée jusqu'à la levée de l'arrêt. L'arrêt reste actif si VS Code est fermé.",
              ),
              action,
            ))
          )
            return;
          await controls.halt();
        } else if (message.type === "resume") {
          if (!shown.view.halt.active) return;
          const action = t("Lever l'arrêt");
          if (
            !(await confirmModal(
              t("Lever l'arrêt d'urgence ?"),
              t(
                "L'agent pourra de nouveau agir dans le cadre de l'engagement validé. Vérifiez avec la white team que la reprise est autorisée.",
              ),
              action,
            ))
          )
            return;
          await controls.resume();
        } else if (message.type === "importEngagement") {
          const text = await pickJson(t("Importer l'engagement"));
          // Importer n'approuve rien : la validation reste le geste de la modale.
          if (text !== null) await controls.importEngagement(text);
        } else if (message.type === "importCampaign") {
          const text = await pickJson(t("Importer le plan"));
          if (text !== null) await controls.importCampaign(text);
        } else if (message.type === "validateEngagement") {
          const digest = shown.view.digest;
          if (digest === undefined || !shown.view.canValidate) return;
          const action = t("Valider l'engagement");
          if (
            !(await confirmModal(
              t("Valider l'engagement ?"),
              t`Empreinte : ${digest}\n\nL'engagement devient la référence de l'autorisation, du périmètre, de l'infrastructure et des règles pour ce projet. Vérifiez qu'il correspond à la lettre de mission signée.`,
              action,
            ))
          )
            return;
          // L'empreinte est celle affichée : si le brouillon a changé depuis, rien n'est écrit.
          await controls.validateEngagement(digest);
        } else if (message.type === "suspendSheet") {
          if (!shown.view.canSuspend) return;
          const action = t("Suspendre");
          if (
            !(await confirmModal(
              t("Suspendre l'engagement ?"),
              t("L'engagement cesse de s'appliquer ; la fiche et son empreinte sont conservées."),
              action,
            ))
          )
            return;
          await controls.suspendSheet();
        } else if (message.type === "validateCampaign") {
          const digest = shown.view.campaign.digest;
          if (digest === undefined || !shown.view.campaign.canValidate) return;
          const action = t("Valider le plan");
          if (
            !(await confirmModal(
              t("Valider le plan de campagne ?"),
              t`Empreinte : ${digest}\n\nLe plan devient la référence des objectifs, des étapes et de la liste de démontage. Les étapes enregistrées par l'agent seront comparées à ce plan.`,
              action,
            ))
          )
            return;
          await controls.validateCampaign(digest);
        } else if (message.type === "suspendPlan") {
          if (!shown.view.campaign.canSuspend) return;
          const action = t("Suspendre");
          if (
            !(await confirmModal(
              t("Suspendre le plan de campagne ?"),
              t("Le plan cesse de s'appliquer ; le plan et son empreinte sont conservés."),
              action,
            ))
          )
            return;
          await controls.suspendPlan();
        }
      } catch (error) {
        reportError(error);
      }
      await push();
    };
    return {
      render: (webview) => {
        webview.html = engagementHtml({
          locale: getUiLocale(),
          i18nUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
          palette: currentPalette(),
          nonce: makeNonce(),
          cspSource: webview.cspSource,
          scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "engagement.js")).toString(),
          styleUri: webview
            .asWebviewUri(vscode.Uri.joinPath(media, "css", "engagement.css"))
            .toString(),
        });
      },
      onMessage,
      onReady: push,
      dispose: () => {
        alive = false;
      },
    };
  };

  const openMonitorPanel = (column?: vscode.ViewColumn) => {
    if (monitorPanel) {
      monitorPanel.reveal(column);
      pushMonitor();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.monitor",
      `${PRODUCT_NAME} · Monitor`,
      column ?? redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    monitorPanel = panel;
    attachPage(panel, createMonitorPage(panel));
    panel.onDidDispose(() => {
      monitorPanel = undefined;
      void saveWindows();
    });
    void saveWindows();
  };
  /** Page Monitor (vue lecture seule du chat actif), montable dans n'importe quel panneau (lot 9). */
  const createMonitorPage = (panel: vscode.WebviewPanel): PageHost => {
    const onReady = () => {
      void panel.webview.postMessage(localeMessage());
      pushMonitor();
    };
    return {
      render: (webview) => mountViewerHtml(webview, "monitor"),
      onMessage: (raw) => {
        const message = parseWebviewMessage(raw);
        if (message?.type === "watch") {
          openWatch(message.toolUseId);
          return;
        }
        if (message?.type === "exportText") {
          void exportViewerText("monitor", message.text);
          return;
        }
        if (message?.type !== "ready") return;
        onReady();
      },
      onReady,
      dispose: () => {},
    };
  };

  // Barre d'état : conteneur lié et modèle du chat actif.
  const barContainer = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 102);
  const barModel = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  // Lanceur toujours visible : un clic ouvre chat, terminaux, cockpit, réglages.
  const barLauncher = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 104);
  barLauncher.text = `$(rocket) ${PRODUCT_NAME}`;
  const launcherTooltip = () =>
    t`${PRODUCT_NAME} : chat, terminaux, cockpit, réglages (${shortcutLabel("launcher")})`;
  barLauncher.tooltip = launcherTooltip();
  barLauncher.command = "redwidow.launcher";
  barLauncher.show();
  barContainer.command = "redwidow.openTerminal";
  barModel.command = "redwidow.focusChat";
  context.subscriptions.push(barLauncher, barContainer, barModel);
  // Approbations en attente, toutes sessions : élément de barre d'état, badge de la vue latérale et
  // notification unique si le chat concerné n'est pas visible. Aucun effet sur la décision elle-même.
  const barApprovals = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 105);
  barApprovals.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
  barApprovals.command = "redwidow.revealPendingApproval";
  context.subscriptions.push(barApprovals);
  const approvalsLabel = (n: number) =>
    n === 1 ? t`${n} approbation en attente` : t`${n} approbations en attente`;
  const renderApprovals = (state: { count: number }) => {
    if (state.count === 0) {
      barApprovals.hide();
      if (sidebarView) sidebarView.badge = undefined;
      return;
    }
    barApprovals.text = `$(bell-dot) ${approvalsLabel(state.count)}`;
    barApprovals.tooltip = t("Cliquer pour ouvrir le chat qui attend votre réponse.");
    barApprovals.show();
    if (sidebarView)
      sidebarView.badge = { value: state.count, tooltip: approvalsLabel(state.count) };
  };
  /** Révèle et met au premier plan l’onglet du chat. */
  const revealChat = async (chatId: string) => {
    if (chatId === SIDEBAR_CHAT) {
      await vscode.commands.executeCommand("redwidow.focusChat");
      return;
    }
    const panel = slots.get(chatId)?.panel;
    if (!panel) return;
    panel.reveal(undefined, false);
    setActive(chatId);
  };
  const approvalWatch = createApprovalWatch({
    isVisible: (chatId) => slots.get(chatId)?.panel?.visible === true,
    onChange: renderApprovals,
    notify: (chatId) => {
      const open = t("Ouvrir");
      void vscode.window
        .showInformationMessage(
          t`${chatName(chatId)} : une approbation attend votre réponse.`,
          open,
        )
        .then((picked) => (picked === open ? revealChat(chatId) : undefined));
    },
  });
  context.subscriptions.push(
    vscode.commands.registerCommand("redwidow.revealPendingApproval", async () => {
      const { oldest } = approvalWatch.state();
      if (oldest !== null) await revealChat(oldest);
    }),
  );
  const updateModelStatus = () => {
    const c =
      slots.get(activeId)?.session?.view().controls ??
      slots.get(SIDEBAR_CHAT)?.session?.view().controls ??
      null;
    if (c === null) {
      barModel.hide();
      return;
    }
    const known = c.models?.find((m) => m.value === c.model);
    barModel.text = `$(sparkle) ${c.model === null ? t("Modèle par défaut") : (known?.label ?? c.model)}`;
    barModel.tooltip = t("Modèle utilisé pour le message suivant (clic : ouvrir le chat)");
    barModel.show();
  };
  const refreshContainerStatus = async () => {
    let st: Awaited<ReturnType<typeof linkedProjectStatus>> = null;
    try {
      st = await linkedProjectStatus();
    } catch {
      st = null;
    }
    if (st === null || st.container === null) {
      barContainer.hide();
      return;
    }
    const label = shortContainerName(st.container);
    barContainer.text =
      st.state === "running" ? `$(terminal) ${label} $(circle-filled)` : `$(terminal) ${label}`;
    barContainer.tooltip =
      st.state === "running"
        ? t`Conteneur lié : ${st.container} (connecté). Clic : ouvrir un terminal (${shortcutLabel("openTerminal")})`
        : t`Conteneur lié : ${st.container} (arrêté)`;
    barContainer.show();
  };

  /** Crée le dossier de cours s'il manque, puis le révèle dans l'explorateur système. Chemin : hôte seul. */
  const openCoursFolder = async () => {
    try {
      const root = coursRoot();
      await mkdir(root, { recursive: true });
      await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(root));
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };

  const pushKillchain = async () => {
    const panel = killchainPanel;
    if (!panel || !killchainReady) return;
    const revision = ++killchainRevision;
    let findings: unknown[] = [];
    let evidence: unknown[] = [];
    let projectId: string | null = null;
    try {
      const file = await readProjects(defaultConfigDir());
      const active = windowProject(file);
      projectId = active?.id ?? null;
      findings = active === null ? [] : await readFindings(defaultConfigDir(), active.id);
      evidence =
        active === null
          ? []
          : (await listEvidence(defaultConfigDir(), active.id)).map(
              ({ text: _text, ...meta }) => meta,
            );
    } catch (error) {
      if (killchainPanel === panel && revision === killchainRevision) {
        killchainPayload = "";
        await panel.webview.postMessage({
          type: "findingsError",
          message: t`Actualisation du graphe impossible : ${formatError(error, getUiLocale())}`,
        });
      }
      return;
    }
    if (killchainPanel !== panel || revision !== killchainRevision) return;
    const payload = { type: "view", page: "killchain", projectId, findings, evidence };
    const fingerprint = JSON.stringify(payload);
    if (killchainPayload === fingerprint) return;
    killchainPayload = fingerprint;
    firstViewMark(panel, "Kill chain");
    await panel.webview.postMessage(payload);
  };
  const findingsWatcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(
      vscode.Uri.file(defaultConfigDir()),
      "{project.json,projects/*/findings.json}",
    ),
  );
  const onFindingsChanged = (uri: vscode.Uri) => {
    if (basename(uri.fsPath) === "project.json") cancelFindingDeletions();
    scheduleFindingsRefresh();
  };
  context.subscriptions.push(
    findingsWatcher,
    findingsWatcher.onDidChange(onFindingsChanged),
    findingsWatcher.onDidCreate(onFindingsChanged),
    findingsWatcher.onDidDelete(onFindingsChanged),
  );
  const openKillchainPanel = () => {
    if (killchainPanel) {
      killchainPanel.reveal();
      void pushKillchain();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    killchainPayload = "";
    const panel = vscode.window.createWebviewPanel(
      "redwidow.killchain",
      `${PRODUCT_NAME} · Kill chain`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    killchainPanel = panel;
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    attachPage(panel, createKillchainPage(panel));
    panelTimes.set(panel, { start: Date.now(), sent: false, rendered: false });
    panelMark(panel, "Kill chain", "création");
    panel.onDidDispose(() => {
      killchainPanel = undefined;
      void saveWindows();
    });
    void saveWindows();
  };
  /** Page Kill chain, montable dans n'importe quel panneau (lot 8). */
  const createKillchainPage = (panel: vscode.WebviewPanel): PageHost => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const onReady = async () => {
      await panel.webview.postMessage(localeMessage());
      killchainPayload = "";
      await pushKillchain();
    };
    return {
      render: (webview) => {
        webview.html = killchainHtml({
          locale: getUiLocale(),
          i18nUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
          palette: currentPalette(),
          nonce: makeNonce(),
          cspSource: webview.cspSource,
          scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "studio.js")).toString(),
          styleUri: webview
            .asWebviewUri(vscode.Uri.joinPath(media, "css", "killchain.css"))
            .toString(),
        });
      },
      onMessage: async (raw) => {
        const message = parseStudioMessage(raw);
        if (message?.type === "ready") {
          if (killchainReady) return;
          killchainReady = true;
          panelMark(panel, "Kill chain", "prêt");
          await onReady();
          return;
        }
        if (message?.type === "rendered") {
          if (killchainReady) firstRenderMark(panel, "Kill chain");
          return;
        }
        if (!killchainReady) return;
        if (message?.type === "openEvidence") {
          await openEvidence(message.projectId, message.id);
          return;
        }
        if (message?.type === "openReport") {
          await openReport(message.projectId);
          return;
        }
        if (message?.type === "exportKillchain") {
          await exportMissionReport(message.projectId, true);
          return;
        }
        if (message?.type === "exportAttackFlow") {
          await exportMissionReport(message.projectId, false, true);
          return;
        }
        if (message?.type === "exportReport") {
          await exportMissionReport(message.projectId);
          return;
        }
        if (message?.type === "setPathEdge") {
          await setPathFromPanel(panel, message);
          return;
        }
        if (message?.type === "deleteFinding") {
          await deleteFindingFromPanel(panel, message);
          return;
        }
        if (message?.type === "refresh") await onReady();
      },
      onReady,
      dispose: () => {
        findingDeletions.get(panel)?.abort.abort();
        killchainReady = false;
        killchainRevision++;
        killchainPayload = "";
      },
    };
  };

  /** Envoie la vue de la Toile (chat actif) : dédoublonnée par empreinte, différée si le panneau est caché. */
  const pushToile = () => {
    const panel = toilePanel;
    if (!panel || !toileReady) return;
    if (!panel.visible) {
      toileDirty = true;
      return;
    }
    const id = activeId;
    const view = toileView(activities.get(id) ?? emptyActivity(), toileViews.get(id));
    toileViews.set(id, view);
    const chatNumber = slots.get(id)?.number ?? 1;
    const payload = { type: "view", page: "toile", chatNumber, view };
    const fingerprint = JSON.stringify(payload);
    toileDirty = false;
    panel.title = `${PRODUCT_NAME} · Toile · ${chatName(id)}`;
    if (toilePayload === fingerprint) return;
    toilePayload = fingerprint;
    firstViewMark(panel, "Toile");
    void panel.webview.postMessage(payload);
  };
  /** Minuterie de fin de rafale : au plus un envoi toutes les 120 ms. */
  const scheduleToile = () => {
    if (toilePanel === undefined || toileTimer !== undefined) return;
    toileTimer = setTimeout(() => {
      toileTimer = undefined;
      pushToile();
    }, 120);
  };
  const openToilePanel = () => {
    if (toilePanel) {
      toilePanel.reveal();
      pushToile();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    toilePayload = "";
    toileDirty = false;
    const panel = vscode.window.createWebviewPanel(
      "redwidow.toile",
      `${PRODUCT_NAME} · Toile`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    toilePanel = panel;
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    attachPage(panel, createToilePage(panel));
    panelTimes.set(panel, { start: Date.now(), sent: false, rendered: false });
    panelMark(panel, "Toile", "création");
    panel.onDidDispose(() => {
      if (toilePanel === panel) toilePanel = undefined;
      void saveWindows();
    });
    void saveWindows();
  };
  /**
   * Page Toile, montable dans n'importe quel panneau (lot 9). La disposition (emplacements et rangées
   * par chat) vit dans `toileViews`, côté hôte : un nouveau rendu de la page repart de ce cache.
   */
  const createToilePage = (panel: vscode.WebviewPanel): PageHost => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const onReady = () => {
      void panel.webview.postMessage(localeMessage());
      toilePayload = "";
      pushToile();
    };
    const visibility = panel.onDidChangeViewState(() => {
      if (panel.visible && toileDirty) pushToile();
    });
    return {
      render: (webview) => {
        const uri = (...parts: string[]) =>
          webview.asWebviewUri(vscode.Uri.joinPath(media, ...parts)).toString();
        webview.html = toileHtml({
          locale: getUiLocale(),
          i18nUri: uri("i18n.js"),
          palette: currentPalette(),
          nonce: makeNonce(),
          cspSource: webview.cspSource,
          scriptUri: uri("toile.js"),
          styleUri: uri("css", "toile.css"),
        });
      },
      // Liste fermée : la page ne décide de rien, elle signale seulement qu'elle est prête, rendue ou veut une vue.
      onMessage: (raw) => {
        const message = parseToileMessage(raw);
        if (message?.type === "ready") {
          if (toileReady) return;
          toileReady = true;
          panelMark(panel, "Toile", "prêt");
          onReady();
          return;
        }
        if (message?.type === "rendered") {
          if (toileReady) firstRenderMark(panel, "Toile");
          return;
        }
        if (message?.type === "refresh" && toileReady) onReady();
      },
      onReady,
      dispose: () => {
        visibility.dispose();
        toileReady = false;
        toilePayload = "";
        toileDirty = false;
        if (toileTimer !== undefined) clearTimeout(toileTimer);
        toileTimer = undefined;
      },
    };
  };

  /** Dernière page des Réglages (gardée quand le panneau est fermé puis rouvert). */
  let settingsPage: StudioPage = defaultStudioPage("settings");
  let projectChanging = false;
  const chatsBusy = () => [...slots.values()].some((slot) => slot.session?.view().busy);
  /**
   * Chemin unique de changement de projet (Studio et reprise d'historique, ADR 0049) : refus si des tours
   * tournent ou si un changement est en cours, Bypass coupé, historique rafraîchi, dossier du projet ouvert.
   * `select` active (ou crée) le projet et renvoie l'id d'un projet créé ; `beforeOpen` s'exécute juste avant
   * l'ouverture du dossier (la fenêtre peut être remplacée).
   */
  const changeProject = async (
    select: () => Promise<string | undefined>,
    beforeOpen?: () => Promise<void>,
  ): Promise<{ projectSelected: boolean; projectError?: string }> => {
    if (projectChanging || chatsBusy()) {
      const projectError = t("Arrêtez les tours en cours avant de changer de projet.");
      await pushStudio({ projectError });
      return { projectSelected: false, projectError };
    }
    cancelFindingDeletions();
    projectChanging = true;
    let projectCreated: string | undefined;
    let projectError: string | undefined;
    let projectSelected = false;
    try {
      projectCreated = await select();
      projectSelected = true;
      mountIssue = undefined;
      resetAllBypass();
      await Promise.all([...slots.values()].map((slot) => slot.session?.refreshHistoryProjects()));
      await beforeOpen?.();
      await openActiveProjectWorkspace(defaultConfigDir(), projectWorkspaceHost, "selection");
    } catch (error) {
      projectError = formatError(error, getUiLocale());
    } finally {
      projectChanging = false;
    }
    await pushStudio(
      {
        ...(projectCreated !== undefined && { projectCreated }),
        ...(projectError !== undefined && { projectError }),
      },
      projectSelected,
    );
    if (cockpitPanel !== undefined && cockpitReady) {
      const view = await loadCockpitView();
      await cockpitPanel.webview.postMessage(withMountIssue(view));
      broadcastContainers(view.containers);
    }
    return { projectSelected, ...(projectError !== undefined && { projectError }) };
  };
  /**
   * Partage d'un conteneur démarré ou éteint, relu par docker (jamais fourni par la webview) ;
   * `undefined` si le conteneur est inconnu ou sans dossier partagé absolu.
   */
  const containerShare = async (
    container: string,
  ): Promise<{ name: string; share: string } | undefined> => {
    const row = creationContainers((await loadCockpitView()).containers).find(
      (candidate) => candidate.name === container,
    );
    return row === undefined ? undefined : { name: row.name, share: row.mount };
  };
  /**
   * Déplace un projet « non associé » sous le partage d'un conteneur (ADR 0053, point 8), pour le
   * studio comme pour le cockpit. Refus pendant un tour ; aucune écriture sans confirmation modale ;
   * le conteneur et son partage sont relus par docker, jamais fournis par la webview.
   */
  const relocateProjectToContainer = async (projectId: string, container: string) => {
    if (projectChanging || chatsBusy())
      throw new Error(t("Arrêtez les tours en cours avant de déplacer le projet."));
    projectChanging = true;
    let moved: { workspace: string } | null = null;
    try {
      const wasActive = (await readProjects(defaultConfigDir()))?.activeId === projectId;
      moved = await relocateProject(projectId, container, {
        busy: () => chatsBusy(),
        listContainers: () => shellDocker().listLabelPrefix(),
        confirm: async ({ name, workspace, container: target, destination }) => {
          const action = t("Déplacer");
          return (
            (await vscode.window.showWarningMessage(
              t`Déplacer le projet « ${name} » dans le conteneur ${shortContainerName(target)} ?`,
              {
                modal: true,
                detail: t`Le dossier ${workspace} sera déplacé sous ${destination}. Les conteneurs qui ne voient plus le projet seront déliés.`,
              },
              action,
            )) === action
          );
        },
      });
      if (moved !== null) {
        mountIssue = undefined;
        await Promise.all(
          [...slots.values()].map((slot) => slot.session?.refreshHistoryProjects()),
        );
        if (wasActive)
          await openActiveProjectWorkspace(defaultConfigDir(), projectWorkspaceHost, "selection");
      }
    } finally {
      projectChanging = false;
    }
    if (moved !== null) {
      void vscode.window.showInformationMessage(t`Projet déplacé : ${moved.workspace}`);
      await pushStudio();
    }
  };
  /** Mémorise l'incohérence signalée par le moteur, ouvre le cockpit et rafraîchit sa vue s'il est déjà ouvert. */
  const showMountIssue = (issue: CockpitMountIssue) => {
    mountIssue = issue;
    openCockpit();
    if (cockpitPanel !== undefined && cockpitReady)
      void loadCockpitView().then(
        (view) => void cockpitPanel?.webview.postMessage(withMountIssue(view)),
        () => undefined,
      );
  };
  let burpStatus = "";
  const studioDocker = createStudioDockerCache(async (project) => {
    const before = await readProjects(defaultConfigDir());
    if ((before ? (activeProject(before)?.id ?? null) : null) !== project)
      throw new Error("Projet modifié");
    const result = await loadCockpitView();
    const after = await readProjects(defaultConfigDir());
    if ((after ? (activeProject(after)?.id ?? null) : null) !== project)
      throw new Error("Projet modifié");
    return result;
  });
  const pushStudioHost = async (
    host: StudioHost,
    feedback: {
      summarySaved?: string;
      summaryFailed?: string;
      summaryError?: string;
      projectError?: string;
      projectCreated?: string;
      auditError?: string;
    } = {},
    refreshDocker = false,
  ) => {
    const panel = host.panel;
    if (!host.ready) return;
    const auditGeneration = findingProjectGeneration;
    const requestedPage = host.page;
    if (host.page === "providers") void loadProviderCatalog();
    // Lectures indépendantes lancées ensemble ; chacune garde sa propre gestion d'erreur.
    const config = defaultConfigDir();
    const [choicesResult, summaryResult, findingsResult, claudeToken, openaiToken] =
      await Promise.all([
        readProjectChoices(config).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        ),
        readProjectSummary(config).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        ),
        readProjects(config)
          .then(async (file) => {
            const active = windowProject(file);
            return active === null ? [] : await readFindings(config, active.id);
          })
          .catch((): unknown[] => []),
        getToken("claude").catch(() => undefined),
        getToken("openai").catch(() => undefined),
      ]);
    const findings: unknown[] = findingsResult;
    let projectChoices: Awaited<ReturnType<typeof readProjectChoices>> = {
      activeId: null,
      projects: [],
    };
    let projectError = feedback.projectError;
    if ("error" in choicesResult) {
      projectError = t`Projets indisponibles : ${formatError(choicesResult.error, getUiLocale())}`;
    } else {
      projectChoices = choicesResult.value;
    }
    let projectSummary: Awaited<ReturnType<typeof readProjectSummary>> = null;
    let summaryError = feedback.summaryError;
    if ("error" in summaryResult) {
      summaryError = t`Résumé indisponible : ${formatError(summaryResult.error, getUiLocale())}`;
    } else {
      projectSummary = summaryResult.value;
    }
    const settings = readSettings();
    // État de la politique du dépôt (lecture seule), pour la page Projet : dossier de la fenêtre.
    const windowFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const repoPolicy =
      host.page === "project" && windowFolder !== undefined
        ? await repoPolicyState(windowFolder, config)
        : undefined;
    // Sources de cours (lecture seule) : seulement pour l'Atlas, racine fixée par l'hôte.
    const sources = host.page === "atlas" ? await readSources(coursRoot()) : [];
    let audit: AuditView | undefined;
    let auditError = feedback.auditError;
    if (host.page === "audit" && projectChoices.activeId) {
      try {
        audit = await auditStore.view(projectChoices.activeId, { compact: true });
      } catch (error) {
        auditError = formatError(error, getUiLocale());
      }
    }
    // Fermé pendant les lectures : `panel.webview` lèverait « Webview is disposed ».
    if (
      !studioHosts.has(host) ||
      requestedPage !== host.page ||
      auditGeneration !== findingProjectGeneration
    )
      return;
    await panel.webview.postMessage(localeMessage());
    await studioDocker.present(
      projectChoices.activeId,
      auditGeneration,
      refreshDocker && (requestedPage === "project" || requestedPage === "system"),
      async (cockpit) => {
        // Projets « non associés » (ADR 0053, point 8) : placement calculé avec les montages relus par docker.
        const unassociated =
          host.page === "project"
            ? unassociatedProjectIds(
                (await readProjects(config).catch(() => null))?.projects ?? [],
                cockpit.value?.containers,
              )
            : [];
        const payload = {
          ...(cockpit.value ?? { type: "view" as const, containers: [] }),
          dockerLoading:
            cockpit.pending ||
            (cockpit.value === undefined &&
              !cockpit.failed &&
              (requestedPage === "project" || requestedPage === "system")),
          dockerUnavailable:
            cockpit.failed ||
            (cockpit.value === undefined &&
              !cockpit.pending &&
              requestedPage !== "project" &&
              requestedPage !== "system"),
          projectId: projectChoices.activeId,
          page: host.page,
          scope: host.scope,
          findings,
          sources,
          ...(repoPolicy !== undefined && { repoPolicy }),
          projectSummary,
          projectChoices,
          audit,
          auditError,
          capabilities: settings.capabilities,
          terminalPrompt: currentTerminalPrompt(),
          providerCatalog: providerChoices(settings, false).map(
            ({ id, label, runtimeId, connected }) => ({
              id,
              label,
              ...(runtimeId && { runtimeId }),
              ...(connected !== undefined && { connected }),
            }),
          ),
          providerCatalogStatus,
          providerCatalogError,
          providerAuthFile: opencodeAuthFile(),
          // Présence seule d'un jeton ou d'une connexion : jamais la valeur.
          providerAuth: {
            claude: claudeToken !== undefined,
            openai: openaiToken !== undefined,
          },
          limits: {
            maxTurns: settings.maxTurns ?? null,
            ultracodeMaxTurns: settings.ultracode?.maxTurns ?? null,
            ultracodeMaxBudgetUsd: settings.ultracode?.maxBudgetUsd ?? null,
          },
          mcpCatalog: MCP_CATALOG,
          mcpConfigured: projectIntegrations(
            machineValue(
              vscode.workspace.getConfiguration("redwidow").inspect("integrationsByProject"),
            ) ?? {},
            projectChoices.activeId,
          ),
          creationContainers: creationContainers(cockpit.value?.containers ?? []),
          unassociated,
          agentProfile: agentProfileLabel(
            machineValue(vscode.workspace.getConfiguration("redwidow").inspect("profile")),
          ),
          burpEnabled:
            machineValue(vscode.workspace.getConfiguration("redwidow").inspect("burp.enabled")) ===
            true,
          burpStatus,
          projectBusy:
            projectChanging || [...slots.values()].some((slot) => slot.session?.view().busy),
          ...feedback,
          ...(summaryError !== undefined && { summaryError }),
          ...(projectError !== undefined && { projectError }),
        };
        if (
          !studioHosts.has(host) ||
          !host.ready ||
          requestedPage !== host.page ||
          auditGeneration !== findingProjectGeneration
        )
          return false;
        firstViewMark(panel, "Réglages");
        return panel.webview.postMessage(payload);
      },
      () => {
        void pushStudio();
      },
    );
  };
  /** Envoie la vue à chaque page Réglages montée (Réglages, Mission) : chacune garde sa page. */
  const pushStudio = async (
    feedback: Parameters<typeof pushStudioHost>[1] = {},
    refreshDocker = false,
  ) => {
    await Promise.all(
      [...studioHosts].map((host) => pushStudioHost(host, feedback, refreshDocker)),
    );
  };
  /** Données du rapport : projet actif (le même que celui attendu) et trouvailles, relus avant d'afficher. */
  const prepareReport = async (expectedProjectId?: string) => {
    const generation = findingProjectGeneration;
    const file = await readProjects(defaultConfigDir());
    const project = windowProject(file);
    if (
      !project ||
      (expectedProjectId !== undefined && project.id !== expectedProjectId) ||
      projectChanging
    )
      throw new CodedError("project.absent");
    const findings = await readFindings(defaultConfigDir(), project.id);
    if (generation !== findingProjectGeneration || projectChanging)
      throw new CodedError("project.absent");
    return { project, findings, generation };
  };
  const openReportPanel = async (expectedProjectId?: string) => {
    try {
      const { project, findings, generation } = await prepareReport(expectedProjectId);
      reportPanel?.dispose();
      const media = vscode.Uri.joinPath(context.extensionUri, "media");
      const panel = vscode.window.createWebviewPanel(
        "redwidow.report",
        t`${PRODUCT_NAME} · Rapport · Brouillon`,
        redwidowColumn(),
        {
          enableScripts: true,
          enableCommandUris: false,
          localResourceRoots: [media],
        },
      );
      reportPanel = panel;
      panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
      panel.onDidDispose(() => {
        if (reportPanel === panel) reportPanel = undefined;
      });
      const page = createReportPage(panel, project, findings, generation);
      refreshReportLocale = page.refresh;
      attachPage(panel, page);
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  /** Page Rapport (brouillon en lecture seule), montable dans n'importe quel panneau (lot 9). */
  const createReportPage = (
    panel: vscode.WebviewPanel,
    project: NonNullable<ReturnType<typeof windowProject>>,
    findings: Awaited<ReturnType<typeof readFindings>>,
    generation: number,
  ): PageHost & { refresh(): void } => {
    const refresh = () => {
      if (panel !== reportPanel || generation !== findingProjectGeneration) return;
      void panel.webview.postMessage({
        type: "view",
        view: {
          items: [missionReportPreview(project, findings)],
          approvals: [],
          busy: false,
          sandbox: null,
          sandboxNetwork: null,
          controls: null,
          history: [],
          readonly: null,
          noProvider: false,
        },
      });
    };
    const onReady = async () => {
      await panel.webview.postMessage(localeMessage());
      refresh();
    };
    return {
      refresh,
      render: (webview) => mountViewerHtml(webview, "report"),
      onMessage: async (raw) => {
        if (panel !== reportPanel || generation !== findingProjectGeneration) return;
        if (parseWebviewMessage(raw)?.type === "ready") {
          await onReady();
        } else {
          const message = parseStudioMessage(raw);
          if (message?.type === "exportReport" && message.projectId === project.id)
            await exportMissionReport(project.id);
        }
      },
      onReady,
      dispose: () => {},
    };
  };
  const exportMissionReport = async (
    expectedProjectId?: string,
    image = false,
    attackFlow = false,
  ) => {
    try {
      const file = await readProjects(defaultConfigDir());
      const project = windowProject(file);
      if (!project || (expectedProjectId !== undefined && expectedProjectId !== project.id))
        throw new CodedError("project.absent");
      const generation = findingProjectGeneration;
      const destination = await vscode.window.showSaveDialog({
        title: attackFlow
          ? t("Exporter Attack Flow (étapes confirmées, identifiants et loot exclus)")
          : image
            ? t("Exporter la Kill chain complète en image SVG")
            : t("Exporter un brouillon de rapport (identifiants et loot exclus)"),
        defaultUri: vscode.Uri.file(
          join(
            project.workspace,
            attackFlow
              ? "attack-flow-redwidow.json"
              : image
                ? "killchain-redwidow.svg"
                : "rapport-redwidow.md",
          ),
        ),
        filters: attackFlow
          ? { "Attack Flow JSON": ["json"] }
          : image
            ? { "Image SVG": ["svg"] }
            : { Markdown: ["md"] },
      });
      if (!destination) return;
      const current = await readProjects(defaultConfigDir());
      if (
        generation !== findingProjectGeneration ||
        current === null ||
        windowProject(current)?.id !== project.id
      )
        throw new CodedError("project.absent");
      const findings = await readFindings(defaultConfigDir(), project.id);
      const [audit, evidence] = await Promise.all([
        auditStore.view(project.id).catch(() => null),
        listEvidence(defaultConfigDir(), project.id).catch(() => null),
      ]);
      const snapshot = missionSnapshot(findings, audit, evidence);
      if (generation !== findingProjectGeneration || projectChanging)
        throw new CodedError("project.absent");
      if (
        vscode.workspace.textDocuments.some(
          (document) => document.isDirty && document.uri.toString() === destination.toString(),
        )
      ) {
        throw new Error(
          t(
            "Ce fichier contient des modifications non enregistrées. Choisissez un autre nom de rapport.",
          ),
        );
      }
      await vscode.workspace.fs.writeFile(
        destination,
        Buffer.from(
          attackFlow
            ? JSON.stringify(
                {
                  ...buildAttackFlow(project, snapshot.findings, new Date()),
                  x_redwidow_snapshot: snapshot.id,
                },
                null,
                2,
              ) + "\n"
            : image
              ? killchainImage(project, snapshot.findings, getUiLocale(), snapshot.id)
              : missionReport(project, snapshot.findings, new Date(), getUiLocale(), snapshot),
          "utf8",
        ),
      );
      if (image) await vscode.commands.executeCommand("vscode.open", destination);
      else await vscode.window.showTextDocument(destination);
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  const openEvidence = async (projectId: string, id: string) => {
    try {
      if ((await readProjectChoices(defaultConfigDir())).activeId !== projectId) return;
      const row = (await listEvidence(defaultConfigDir(), projectId)).find(
        (entry) => entry.id === id,
      );
      if (!row || (await readProjectChoices(defaultConfigDir())).activeId !== projectId) return;
      await showObserved(
        "preuve",
        t`${row.label}\n${JSON.stringify(row.source)}\nSHA-256 du texte affiché : ${row.sha256}${row.storedSha256 ? t`\nSHA-256 original stocké : ${row.storedSha256}` : ""}${row.redactionTruncated ? t("\nTexte remasqué et tronqué.") : ""}\nCapturée : ${row.capturedAt}\n\n${row.text}`,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  const evidenceProjectGuard = (projectId: string, generation: number) => async () => {
    const file = await readProjects(defaultConfigDir());
    const project = windowProject(file);
    if (projectChanging || generation !== findingProjectGeneration || project?.id !== projectId)
      throw new Error(t("Le projet actif a changé. Relancez l’action sur les preuves."));
    return project;
  };
  const journalEvents = async (projectId: string, conversationId?: string) => {
    const entries = parseIndex(
      sharedHistory.index.get(GLOBAL_HISTORY_KEY),
      SHARED_HISTORY_MAX_ENTRIES,
    ).filter(
      (row) =>
        row.projectId === projectId && (conversationId === undefined || row.id === conversationId),
    );
    const events: EngineEvent[] = [];
    for (const runId of new Set(entries.flatMap((row) => row.runIds))) {
      const result = await sharedJournalFiles.scan?.(runId, (event) => {
        events.push(event);
        return true;
      });
      if (result?.invalid || result?.missing)
        throw Error(t("Journal incomplet : export du fil interrompu."));
    }
    return events;
  };
  const exportMissionChat = async (slotId?: string) => {
    const file = await readProjects(defaultConfigDir());
    const project = windowProject(file);
    if (!project) throw new CodedError("project.absent");
    const current = evidenceProjectGuard(project.id, findingProjectGeneration);
    const view = slots.get(slotId ?? activeId)?.session?.view();
    const conversation = view?.readonly?.id ?? view?.history.find((row) => row.current)?.id;
    if (!conversation) throw Error(t("Aucun fil à exporter."));
    const events = await journalEvents(project.id, conversation);
    const runId = events.at(-1)?.runId;
    if (!runId || !isRunId(runId)) throw Error(t("Aucun fil à exporter."));
    const result = exportChat(events);
    await writeChatExports(project.workspace, runId, result, current);
    await vscode.window.showInformationMessage(t("Fil exporté dans le dossier exports du projet."));
  };
  const exportProjectAudit = async (projectId?: string) => {
    try {
      const choices = await readProjectChoices(defaultConfigDir());
      const selected = choices.projects.find((p) => p.id === choices.activeId);
      if (!selected || (projectId !== undefined && selected.id !== projectId))
        throw new CodedError("project.absent");
      const current = evidenceProjectGuard(selected.id, findingProjectGeneration);
      const locale = getUiLocale();
      const destination = await vscode.window.showSaveDialog({
        title: t("Exporter le dossier d’audit"),
        defaultUri: vscode.Uri.file(
          join(folder?.uri.fsPath ?? tmpdir(), `redwidow-audit-${selected.id.slice(0, 8)}.zip`),
        ),
        filters: { ZIP: ["zip"] },
      });
      if (!destination) return;
      if (destination.scheme !== "file")
        throw Error(t("Choisissez un fichier local pour l’export Audit."));
      if (
        vscode.workspace.textDocuments.some(
          (d) => d.uri.toString() === destination.toString() && d.isDirty,
        )
      )
        throw Error(
          t(
            "Ce fichier contient des modifications non enregistrées. Choisissez un autre nom de rapport.",
          ),
        );
      await current();
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: t("Export Audit…") },
        async () => {
          await auditCapture.flush();
          return exportAuditBundle({
            store: auditStore,
            projectId: selected.id,
            projectName: selected.name,
            chat: exportChat(await journalEvents(selected.id)).markdown,
            destination: destination.fsPath,
            locale,
            beforeCommit: async () => {
              await current();
            },
          });
        },
      );
      out.appendLine(`Audit ZIP SHA-256 : ${result.sha256}`);
      const reveal = t("Afficher le fichier");
      if (
        (await vscode.window.showInformationMessage(
          t("Dossier d’audit exporté. L’empreinte SHA-256 est dans Output → RedWidow."),
          reveal,
        )) === reveal
      )
        await vscode.commands.executeCommand("revealFileInOS", destination);
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  const listProjectEvidence = async () => {
    try {
      const file = await readProjects(defaultConfigDir());
      const project = windowProject(file);
      if (!project) return;
      const current = evidenceProjectGuard(project.id, findingProjectGeneration);
      const rows = await listEvidence(defaultConfigDir(), project.id);
      const findings = await readFindings(defaultConfigDir(), project.id);
      const picked = await vscode.window.showQuickPick(
        rows.map((row) => ({
          label: row.label,
          description: findings.some((finding) => finding.evidenceIds?.includes(row.id))
            ? t("Rattachée")
            : t("Non rattachée"),
          detail: row.id,
          row,
        })),
        { title: t("Preuves du projet actif — lecture ou rattachement") },
      );
      if (!picked) return;
      await current();
      const action = await vscode.window.showQuickPick(
        [t("Ouvrir"), t("Rattacher à une trouvaille existante")],
        { title: picked.row.label },
      );
      if (!action) return;
      await current();
      if (action === t("Ouvrir")) {
        await openEvidence(project.id, picked.row.id);
        return;
      }
      const latest = await readFindings(defaultConfigDir(), project.id);
      const target = await vscode.window.showQuickPick(
        latest
          .filter(
            (finding) =>
              (finding.evidenceIds?.length ?? 0) < 20 &&
              !finding.evidenceIds?.includes(picked.row.id),
          )
          .map((finding) => ({ label: finding.label, id: finding.id })),
        { title: t("Rattacher la preuve à une trouvaille existante") },
      );
      if (!target) return;
      const beforeCommit = async () => {
        await current();
      };
      await beforeCommit();
      await attachEvidence(defaultConfigDir(), project.id, target.id, picked.row.id, {
        beforeCommit,
      });
      await pushKillchain();
      await pushStudio();
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
  };
  const captureEvidence = async (terminal: boolean) => {
    let createdEvidence: { id: string; projectId: string } | undefined;
    let attached = false;
    try {
      if (!(await projectWorkspaceReady())) return;
      const file = await readProjects(defaultConfigDir());
      const project = windowProject(file);
      if (!project) return;
      const projectId = project.id;
      const current = evidenceProjectGuard(projectId, findingProjectGeneration);
      let capturedContainer: string | undefined;
      const beforeCommit = async () => {
        const fresh = await current();
        if (
          capturedContainer !== undefined &&
          !evidenceTerminalAllowed(fresh.containers, capturedContainer)
        )
          throw new Error(t("Le terminal n’appartient plus à l’allowlist du projet actif."));
      };
      let text: string;
      let source: EvidenceSource;
      if (terminal) {
        const shells = [...editorShells.values()]
          .flat()
          .filter(
            (shell) =>
              shell.logPath !== null &&
              evidenceTerminalAllowed(project.containers, shell.container),
          );
        if (!shells.length)
          throw new Error(t("Aucun terminal capturé n’appartient à l’allowlist du projet actif."));
        const picked = await vscode.window.showQuickPick(
          shells.map((shell) => ({ label: shell.term.name, shell })),
          { title: t("Capturer la fin du journal d’un terminal du projet actif") },
        );
        if (!picked) return;
        capturedContainer = picked.shell.container;
        await beforeCommit();
        if (!(editorShells.get(capturedContainer) ?? []).includes(picked.shell))
          throw new Error(t("Ce terminal est fermé."));
        const raw = await readLogTail(picked.shell);
        await beforeCommit();
        if (raw === null) throw new Error(t("Journal du terminal indisponible."));
        text = readableTerminal(raw, undefined, getUiLocale());
        source = {
          kind: "terminal",
          reference: `terminal/${picked.shell.token ?? picked.shell.label}`,
        };
      } else {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.selection.isEmpty || editor.document.uri.scheme !== "file")
          throw new Error(t("Sélectionnez un extrait dans un fichier du projet actif."));
        text = editor.document.getText(editor.selection);
        const startLine = editor.selection.start.line + 1;
        const endLine = editor.selection.end.line + 1;
        const selectedFile = editor.document.uri.fsPath;
        const [root, path] = await Promise.all([
          realpath(project.workspace),
          realpath(selectedFile),
        ]);
        evidenceEditorReference(root, path);
        source = {
          kind: "editor",
          reference: evidenceEditorReference(project.workspace, selectedFile),
          startLine,
          endLine,
        };
      }
      if (!text.trim() || Buffer.byteLength(text, "utf8") > 16384)
        throw new Error(
          t("Extrait vide ou supérieur à 16 Kio. Réduisez la sélection avant de capturer."),
        );
      await beforeCommit();
      await showObserved("aperçu-preuve", `${JSON.stringify(source)}\n\n${text}`);
      const confirmation = await vscode.window.showQuickPick(
        [t("Conserver cet extrait exact"), t("Annuler")],
        {
          title: t("Aperçu multiligne ouvert en lecture seule — conserver cet extrait ?"),
          ignoreFocusOut: true,
        },
      );
      if (confirmation !== t("Conserver cet extrait exact")) return;
      const label = await vscode.window.showInputBox({
        title: t("Titre de la preuve"),
        ignoreFocusOut: true,
        validateInput: (value) =>
          !value.trim() || value.trim().length > 200
            ? t("Titre requis, 200 caractères maximum.")
            : undefined,
      });
      if (!label) return;
      await beforeCommit();
      const findings = await readFindings(defaultConfigDir(), projectId);
      const target = await vscode.window.showQuickPick(
        [
          { label: t("Nouvelle trouvaille"), id: null },
          ...findings
            .filter((row) => (row.evidenceIds?.length ?? 0) < 20)
            .map((row) => ({ label: row.label, id: row.id })),
        ],
        { title: t("Rattacher la preuve") },
      );
      if (!target) return;
      await beforeCommit();
      const evidence = await createEvidence(
        defaultConfigDir(),
        projectId,
        { label, text, source },
        { beforeCommit },
      );
      createdEvidence = { id: evidence.id, projectId };
      if (target.id === null)
        await appendFinding(
          defaultConfigDir(),
          projectId,
          { kind: "step", state: "hypothesis", label, evidenceIds: [evidence.id] },
          { beforeCommit },
        );
      else
        await attachEvidence(defaultConfigDir(), projectId, target.id, evidence.id, {
          beforeCommit,
        });
      attached = true;
      await pushKillchain();
      await pushStudio();
    } catch (error) {
      const recovery =
        createdEvidence && !attached
          ? t` La preuve ${createdEvidence.id} a été créée dans le projet ${createdEvidence.projectId}, mais n’a pas été rattachée. Activez ce projet puis utilisez « ${PRODUCT_NAME} : Lister les preuves du projet » pour la retrouver et la rattacher.`
          : "";
      void vscode.window.showErrorMessage(`${formatError(error, getUiLocale())}${recovery}`);
    }
  };
  const setPathFromPanel = async (
    panel: vscode.WebviewPanel,
    message: Extract<StudioMessage, { type: "setPathEdge" }>,
  ) => {
    const generation = findingProjectGeneration;
    const alive = () =>
      panel === killchainPanel || [...studioHosts].some((host) => host.panel === panel);
    let error: string | undefined;
    try {
      await setSelectedPathEdge(
        defaultConfigDir(),
        message.projectId,
        message.from,
        message.to,
        message.retained,
        () => alive() && !projectChanging && generation === findingProjectGeneration,
      );
      await pushKillchain();
      await pushStudio();
    } catch (cause) {
      error = cleanText(formatError(cause, getUiLocale()), 1000);
    } finally {
      if (alive())
        await panel.webview.postMessage({
          type: "pathEdgeState",
          projectId: message.projectId,
          from: message.from,
          to: message.to,
          ...(error !== undefined && { error }),
        });
    }
  };
  const deleteFindingFromPanel = async (
    panel: vscode.WebviewPanel,
    message: Extract<StudioMessage, { type: "deleteFinding" }>,
  ) => {
    const abort = new AbortController();
    const generation = findingProjectGeneration;
    const alive = () =>
      panel === killchainPanel || [...studioHosts].some((host) => host.panel === panel);
    const post = async (busy: boolean, error?: string) => {
      if (!alive()) return;
      await panel.webview.postMessage({
        type: "findingDeleteState",
        projectId: message.projectId,
        id: message.id,
        busy,
        ...(error !== undefined && { error }),
      });
    };
    const existing = findingDeletions.get(panel);
    if (existing) {
      const same = existing.projectId === message.projectId && existing.id === message.id;
      await post(
        same,
        same ? undefined : t("Une suppression est déjà en cours. Réessayez ensuite."),
      );
      return;
    }
    if (projectChanging) {
      await post(false, t("Un changement de projet est en cours. Réessayez ensuite."));
      return;
    }
    findingDeletions.set(panel, { abort, projectId: message.projectId, id: message.id });
    let failure: string | undefined;
    try {
      await post(true);
      const result = await deleteSelectedFinding(
        defaultConfigDir(),
        message.projectId,
        message.id,
        {
          signal: abort.signal,
          isCurrent: () => alive() && !projectChanging && findingProjectGeneration === generation,
          confirm: async ({ projectName, finding, dependentCount }) => {
            const label = cleanText(finding.label, 200);
            const links =
              dependentCount > 0
                ? t` Les liens vers cet élément seront retirés de ${dependentCount} autre(s) élément(s).`
                : "";
            const action = t("Supprimer");
            const choice = await vscode.window.showWarningMessage(
              t`Supprimer « ${label} » de la Kill chain du projet « ${cleanText(projectName, 80)} » ?${links} Les autres éléments sont conservés.`,
              { modal: true },
              action,
            );
            return choice === action;
          },
        },
      );
      if (result.status === "deleted") {
        await pushKillchain();
        await pushStudio();
      }
    } catch (error) {
      failure = cleanText(formatError(error, getUiLocale()), 1000);
    } finally {
      findingDeletions.delete(panel);
      await post(false, failure);
    }
  };
  const openStudio = (page?: StudioPage) => {
    // Projet, Comptes de test et Audit ne sont plus des pages des Réglages : ils sont dans la Mission.
    const mission = page !== undefined ? missionTargetForStudioPage(page) : undefined;
    if (mission !== undefined) {
      openMission(mission);
      return;
    }
    if (page !== undefined) settingsPage = normalizeStudioPage(page, "settings");
    if (studioPanel) {
      studioPanel.reveal();
      for (const host of studioHosts) if (host.panel === studioPanel) host.page = settingsPage;
      void pushStudio({}, true);
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.studio",
      t`${PRODUCT_NAME} · Réglages`,
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    studioPanel = panel;
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    attachPage(panel, createStudioPage(panel, "settings", settingsPage));
    panelTimes.set(panel, { start: Date.now(), sent: false, rendered: false });
    panelMark(panel, "Réglages", "création");
    panel.onDidDispose(() => {
      studioPanel = undefined;
      void saveWindows();
    });
    void saveWindows();
  };
  /**
   * Page Réglages, montable dans n'importe quel panneau (lots 9 et 11). `scope` est le périmètre des
   * pages affichées : les Réglages (Fournisseurs, Intégrations, Apparence, Système, Atlas) ou la Mission
   * (Projet, Comptes de test, Audit, sans menu latéral). La page demandée est ramenée au périmètre.
   */
  const createStudioPage = (
    panel: vscode.WebviewPanel,
    scope: StudioScope,
    initialPage: StudioPage,
  ): PageHost => {
    const host: StudioHost = {
      panel,
      scope,
      page: normalizeStudioPage(initialPage, scope),
      ready: false,
    };
    studioHosts.add(host);
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const connectionTests = new Set<string>();
    const onMessage = async (raw: unknown) => {
      const message = parseStudioMessage(raw);
      if (message === null) return;
      if (message.type === "ready") {
        if (host.ready) return;
        host.ready = true;
        panelMark(panel, "Réglages", "prêt");
        await pushStudio({}, true);
        return;
      }
      if (message.type === "rendered") {
        if (host.ready) firstRenderMark(panel, "Réglages");
        return;
      }
      if (!host.ready) return;
      if (message.type === "openWorkspace" || message.type === "prepareMission") {
        await vscode.commands.executeCommand(
          message.type === "openWorkspace" ? "redwidow.openWorkspace" : "redwidow.prepareMission",
        );
        return;
      }
      if (message.type === "exportAudit") {
        await exportProjectAudit(message.projectId);
        return;
      }
      if (message.type === "evidenceAction") {
        await vscode.commands.executeCommand(EVIDENCE_ACTIONS[message.action]);
        return;
      }
      if (message.type === "setAuditEnabled" || message.type === "reviewAuditTest") {
        try {
          const current = evidenceProjectGuard(message.projectId, findingProjectGeneration);
          await current();
          if (message.type === "setAuditEnabled") {
            if (!message.enabled)
              for (const shells of editorShells.values())
                for (const shell of shells)
                  if (shell.projectId === message.projectId)
                    auditCapture.pauseCapture(shell.auditId);
            await auditStore.setEnabled(message.projectId, message.enabled);
          } else
            await reviewAuditTest({
              store: auditStore,
              projectId: message.projectId,
              testId: message.testId,
              claim: message.claim,
              isCurrent: async () => {
                await current();
              },
            });
          await refreshAudit();
          await pushStudio();
        } catch (error) {
          await pushStudio({ auditError: formatError(error, getUiLocale()) });
        }
        return;
      }
      if (message.type === "setCapability") {
        // Seule l'activation des fournisseurs se règle ici ; skills, MCP et recherche web se règlent dans le chat.
        capabilityWrite = capabilityWrite.then(async () => {
          try {
            const settings = readSettings();
            if (!providerChoices(settings, false).some((p) => p.id === message.id)) {
              await panel.webview.postMessage({
                type: "capabilityState",
                id: message.id,
                enabled: message.enabled,
                error: true,
              });
              return;
            }
            const list = settings.capabilities?.providers ?? [];
            await writeMachineSetting(
              "chat.providers",
              message.enabled
                ? [...new Set([...list, message.id])]
                : list.filter((id) => id !== message.id),
            );
            await panel.webview.postMessage({
              type: "capabilityState",
              id: message.id,
              enabled: message.enabled,
              error: false,
            });
            for (const slot of slots.values())
              if (slot.session)
                slot.session.setSelection(slot.session.view().capabilities?.selection);
            await pushStudio();
          } catch (error) {
            await panel.webview.postMessage({
              type: "capabilityState",
              id: message.id,
              enabled: message.enabled,
              error: true,
            });
            void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
          }
        });
        await capabilityWrite;
        return;
      }
      if (message.type === "refreshProviderCatalog") {
        void loadProviderCatalog(true);
        await pushStudio();
        return;
      }
      if (message.type === "openFreeGuideLink") {
        await vscode.env.openExternal(vscode.Uri.parse(FREE_GUIDE_LINKS[message.key]));
        return;
      }
      if (message.type === "configureProvider") {
        await vscode.commands.executeCommand("redwidow.configureProvider", message.id);
        await pushStudio();
        return;
      }
      if (message.type === "testProviderConnection") {
        if (!vscode.workspace.isTrusted || connectionTests.has(message.id)) return;
        connectionTests.add(message.id);
        const post = (pending: boolean, text?: string, error = false) =>
          studioHosts.has(host) &&
          panel.webview.postMessage({
            type: "providerConnectionResult",
            id: message.id,
            pending,
            text,
            error,
          });
        try {
          await post(true);
          const result = await probeProviderConnection(message.id, {
            settings: readSettings(),
            cwd: folder?.uri.fsPath ?? context.extensionPath,
            getToken,
            create: (auth, handlers) =>
              createEngineController({
                enginePath: join(context.extensionPath, "run-engine.mjs"),
                args: [context.extensionPath],
                ...(auth && { auth }),
                handlers,
              }),
          });
          const declared =
            result.connected === null
              ? t("Statut de connexion non annoncé.")
              : result.connected
                ? t("Connexion déclarée par le fournisseur.")
                : t("Connexion non déclarée par le fournisseur.");
          const source = result.sourceFile
            ? t`Fichier OpenCode recherché : ${result.sourceFile}`
            : "";
          await post(
            false,
            [
              t`Catalogue accessible : ${result.models} modèle(s).`,
              declared,
              t("Aucune génération testée."),
              source,
            ]
              .filter(Boolean)
              .join("\n"),
          );
        } catch (error) {
          await post(
            false,
            cleanText(
              formatError(error instanceof ModelProbeError ? error.reason : error, getUiLocale()),
              8000,
            ),
            true,
          );
        } finally {
          connectionTests.delete(message.id);
        }
        return;
      }
      if (message.type === "configureMcp") {
        await configureIntegrationsFlow(message.id);
        return;
      }
      if (message.type === "configureBurp" || message.type === "testBurp") {
        if (message.type === "configureBurp") await configureBurpFlow();
        else await vscode.commands.executeCommand("redwidow.testBurp");
        return;
      }
      if (message.type === "setLocale") {
        try {
          await writeMachineSetting("language", message.locale);
          broadcastLocale();
        } catch (error) {
          await panel.webview.postMessage(localeMessage());
          void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
        }
        return;
      }
      if (message.type === "setTerminalPrompt") {
        try {
          await writeMachineSetting("terminalPrompt", message.value);
          await panel.webview.postMessage({
            type: "terminalPrompt",
            value: currentTerminalPrompt(),
          });
        } catch {
          await panel.webview.postMessage({
            type: "terminalPrompt",
            value: currentTerminalPrompt(),
            error: true,
          });
        }
        return;
      }
      if (message.type === "setPalette") {
        try {
          await updatePalette(message.palette);
          await panel.webview.postMessage({ type: "palette", value: currentPalette() });
        } catch {
          await panel.webview.postMessage({ type: "palette", value: currentPalette() });
          await panel.webview.postMessage({ type: "paletteError" });
        }
        return;
      }
      if (message.type === "openReport") {
        await openReport(message.projectId);
        return;
      }
      if (message.type === "exportKillchain") {
        await exportMissionReport(message.projectId, true);
        return;
      }
      if (message.type === "exportAttackFlow") {
        await exportMissionReport(message.projectId, false, true);
        return;
      }
      if (message.type === "exportReport") {
        await exportMissionReport(message.projectId);
        return;
      }
      if (message.type === "setPathEdge") {
        await setPathFromPanel(panel, message);
        return;
      }
      if (message.type === "openEvidence") {
        await openEvidence(message.projectId, message.id);
        return;
      }
      if (message.type === "deleteFinding") {
        await deleteFindingFromPanel(panel, message);
        return;
      }
      if (message.type === "saveTestAccount" || message.type === "deleteTestAccount") {
        try {
          const file = await readProjects(defaultConfigDir());
          const active = file && activeProject(file);
          if (!active || active.id !== message.projectId || projectChanging)
            throw new CodedError("project.absent");
          const previous = await readTestAccounts(active.id);
          const label = message.type === "saveTestAccount" ? message.account.label : message.label;
          const next = previous.filter((account) => account.label !== label);
          if (message.type === "saveTestAccount") next.push(message.account);
          if (!testAccountsSchema.safeParse(next).success) throw new CodedError("account.invalid");
          const current = await readProjects(defaultConfigDir());
          if (!current || activeProject(current)?.id !== active.id || projectChanging)
            throw new CodedError("project.absent");
          await context.secrets.store(accountKey(active.id), JSON.stringify(next));
          for (const slot of slots.values()) slot.session?.testAccountsChanged();
          await pushStudio();
        } catch {
          void vscode.window.showErrorMessage(t("Impossible d’enregistrer les comptes de test."));
        }
        return;
      }
      if (message.type === "open") {
        // La Mission navigue par sa barre ; les Réglages n'ouvrent que leurs propres pages.
        if (!isStudioPageInScope(message.page, scope) || scope !== "settings") return;
        host.page = message.page;
        settingsPage = message.page;
      }
      if (message.type === "openCockpit") {
        openCockpit();
        return;
      }
      if (message.type === "openProgram") {
        openProgram();
        return;
      }
      if (message.type === "openEngagement") {
        openEngagement();
        return;
      }
      if (message.type === "openKillchain") {
        openKillchain();
        return;
      }
      if (
        message.type === "renameProject" ||
        message.type === "deleteProject" ||
        message.type === "unlink"
      ) {
        if (projectChanging || chatsBusy()) {
          await pushStudio({
            projectError: t("Arrêtez les tours en cours avant de modifier un projet."),
          });
          return;
        }
        projectChanging = true;
        let projectError: string | undefined;
        const generation = findingProjectGeneration;
        try {
          const projectId =
            message.type === "unlink"
              ? (await readProjectChoices(defaultConfigDir())).activeId
              : message.projectId;
          if (projectId) {
            const changed = await manageSelectedProject(
              defaultConfigDir(),
              projectId,
              message.type === "renameProject" ? "rename" : "remove",
              {
                busy: chatsBusy,
                isCurrent: () =>
                  studioHosts.has(host) &&
                  panel.visible &&
                  generation === findingProjectGeneration &&
                  vscode.workspace.isTrusted,
                rename: async (name) =>
                  vscode.window.showInputBox({
                    title: t`Renommer le projet ${PRODUCT_NAME}`,
                    value: name,
                    prompt: t(
                      "Le dossier, les conversations et les conteneurs gardent leur identité.",
                    ),
                    validateInput: (value) =>
                      !value.trim() || value.trim().length > 80 || /[\p{Cc}\p{Cf}]/u.test(value)
                        ? t("Saisissez un nom de 1 à 80 caractères, sans caractères de contrôle.")
                        : undefined,
                  }),
                confirmRemove: async (name) => {
                  const action = t("Retirer le projet");
                  return (
                    (await vscode.window.showWarningMessage(
                      t`Retirer le projet « ${cleanText(name, 80)} » de ${PRODUCT_NAME} ?`,
                      {
                        modal: true,
                        detail: t(
                          "Le dossier, les conteneurs, les journaux, les trouvailles et les notes restent sur le disque. Aucun autre projet ne sera activé automatiquement.",
                        ),
                      },
                      action,
                    )) === action
                  );
                },
              },
            );
            if (changed) {
              if (message.type !== "renameProject") resetAllBypass();
              cancelFindingDeletions();
              await Promise.all(
                [...slots.values()].map((slot) => slot.session?.refreshHistoryProjects()),
              );
              scheduleFindingsRefresh();
            }
          }
        } catch (error) {
          projectError = formatError(error, getUiLocale());
        } finally {
          projectChanging = false;
        }
        await pushStudio({ ...(projectError !== undefined ? { projectError } : {}) });
        if (cockpitPanel && cockpitReady)
          await cockpitPanel.webview.postMessage(withMountIssue(await loadCockpitView()));
        return;
      }
      if (message.type === "exportProject") {
        if (projectChanging || chatsBusy()) {
          await pushStudio({
            projectError: t("Arrêtez les tours en cours avant d'exporter un projet."),
          });
          return;
        }
        // Aucun chemin ne vient de la webview : le fichier est choisi par le dialogue natif.
        let exportError: string | undefined;
        try {
          const known = (await readProjectChoices(defaultConfigDir())).projects.some(
            (project) => project.id === message.projectId,
          );
          if (!known) throw new CodedError("project.absent");
          const target = await vscode.window.showSaveDialog({
            filters: { [t("Projet")]: ["rwproj"] },
            saveLabel: t("Exporter le projet"),
          });
          if (target !== undefined) {
            const file = target.fsPath.endsWith(".rwproj")
              ? target.fsPath
              : `${target.fsPath}.rwproj`;
            projectChanging = true;
            try {
              await exportProjectArchive(defaultConfigDir(), message.projectId, file);
            } finally {
              projectChanging = false;
            }
            void vscode.window.showInformationMessage(t("Projet exporté."));
          }
        } catch (error) {
          exportError = formatError(error, getUiLocale());
        }
        await pushStudio({ ...(exportError !== undefined ? { projectError: exportError } : {}) });
        return;
      }
      if (message.type === "importProject") {
        if (projectChanging || chatsBusy()) {
          await pushStudio({
            projectError: t("Arrêtez les tours en cours avant d'importer un projet."),
          });
          return;
        }
        // Conteneur du formulaire puis archive (ADR 0053) : le partage est relu côté hôte, jamais fourni par la webview.
        let imported: Awaited<ReturnType<typeof importProjectArchive>> | undefined;
        let importError: string | undefined;
        try {
          const target = await containerShare(message.container);
          if (target === undefined) throw new CodedError("project.containerRequired");
          const archive = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            filters: { [t("Projet")]: ["rwproj"] },
            openLabel: t("Choisir l'archive du projet"),
          });
          const archiveFile = archive?.[0]?.fsPath;
          if (archiveFile !== undefined) {
            projectChanging = true;
            try {
              imported = await importProjectArchive(defaultConfigDir(), archiveFile, {
                container: target.name,
                share: target.share,
              });
            } finally {
              projectChanging = false;
            }
          }
        } catch (error) {
          importError = formatError(error, getUiLocale());
        }
        if (imported === undefined) {
          await pushStudio({ ...(importError !== undefined ? { projectError: importError } : {}) });
          return;
        }
        const importedProject = imported.project;
        // Le projet importé devient actif, par le même chemin que « Activer le projet ».
        await changeProject(async () => {
          await activateSelectedProject(defaultConfigDir(), importedProject.id);
          return importedProject.id;
        });
        if (imported.idChanged)
          void vscode.window.showInformationMessage(
            t("Un nouvel identifiant a été attribué au projet importé."),
          );
        return;
      }
      if (message.type === "relocateProject") {
        // Aucune écriture sans confirmation modale ; la destination est calculée par l'hôte.
        let relocateError: string | undefined;
        try {
          await relocateProjectToContainer(message.projectId, message.container);
        } catch (error) {
          relocateError = formatError(error, getUiLocale());
        }
        await pushStudio({ ...(relocateError !== undefined && { projectError: relocateError }) });
        return;
      }
      if (message.type === "activateProject") {
        await changeProject(async () => {
          await activateSelectedProject(defaultConfigDir(), message.projectId);
          return undefined;
        });
        return;
      }
      if (message.type === "createProject" || message.type === "adoptProject") {
        if (projectChanging || chatsBusy()) {
          await pushStudio({
            projectError: t("Arrêtez les tours en cours avant de créer le projet."),
          });
          return;
        }
        // Un projet n'existe que dans un conteneur (ADR 0053) : seul le nom du conteneur vient de la webview.
        const choice: ProjectCreationChoice = {
          kind: message.type === "adoptProject" ? "adopt" : "create",
          name: message.name,
          container: message.container,
        };
        let plan: Awaited<ReturnType<typeof planProjectCreation>>;
        try {
          plan = await planProjectCreation(choice, {
            // Seul dossier proposé par défaut : le partage du conteneur, relu par docker.
            pickExisting: async (share) => {
              const picked = await vscode.window.showOpenDialog({
                canSelectFolders: true,
                canSelectFiles: false,
                canSelectMany: false,
                defaultUri: vscode.Uri.file(share),
                openLabel: t("Choisir le dossier à ouvrir comme projet"),
              });
              return picked?.[0]?.fsPath;
            },
            askName: async (proposed) => {
              const name = await vscode.window.showInputBox({
                title: t("Nom du nouveau projet"),
                value: proposed,
                validateInput: (value) =>
                  value.trim() === "" || value.trim().length > 80 || /[\0\r\n]/.test(value)
                    ? t("Nom du projet invalide.")
                    : undefined,
              });
              return name?.trim();
            },
            containerMount: async (container) => (await containerShare(container))?.share,
          });
        } catch (error) {
          await pushStudio({ projectError: formatError(error, getUiLocale()) });
          return;
        }
        if (plan === undefined) {
          // Annulation : rien n'est créé, on réactive le formulaire.
          await pushStudio();
          return;
        }
        const readyPlan = plan;
        // Le conteneur est lié par le cœur à la création (`containers` et `primary`).
        await changeProject(async () => {
          if (chatsBusy())
            throw new Error(t("Arrêtez les tours en cours avant de créer le projet."));
          const project = await applyProjectPlan(defaultConfigDir(), readyPlan);
          await prepareMissionFolder(project.workspace);
          return project.id;
        });
        return;
      }
      if (message.type === "saveSummary") {
        try {
          await saveProjectSummary(defaultConfigDir(), message.projectId, message.text);
          await pushStudio({ summarySaved: message.projectId });
        } catch (error) {
          await pushStudio({
            summaryFailed: message.projectId,
            summaryError: t`Résumé non enregistré : ${formatError(error, getUiLocale())}`,
          });
        }
        return;
      }

      if (message.type === "openCours") await openCoursFolder();
      if (message.type === "trustRepoPolicy") {
        await approveRepoPolicy();
        return;
      }
      await pushStudio({}, message.type === "open" || message.type === "refresh");
    };
    return {
      render: (webview) => {
        webview.html = studioHtml({
          locale: getUiLocale(),
          i18nUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "i18n.js")).toString(),
          palette: currentPalette(),
          nonce: makeNonce(),
          cspSource: webview.cspSource,
          scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "studio.js")).toString(),
          styleUri: webview
            .asWebviewUri(vscode.Uri.joinPath(media, "css", "studio.css"))
            .toString(),
          scope,
        });
      },
      onMessage,
      onReady: async () => {
        await pushStudio({}, true);
      },
      dispose: () => {
        findingDeletions.get(panel)?.abort.abort();
        host.ready = false;
        studioHosts.delete(host);
      },
    };
  };

  /**
   * Panneau Mission (lot 10) : un seul onglet d'éditeur dont l'hôte remplace la page. Chaque page garde
   * son HTML, son script et son protocole ; la barre d'onglets (rendue côté hôte) est injectée en tête.
   * La webview n'envoie qu'un identifiant, validé contre la liste fermée de `logic/mission.ts`.
   * Les singletons des pages (`killchainPanel`, `toilePanel`, `reportPanel`) pointent vers ce panneau
   * tant que leur page y est montée, et sont rendus au démontage.
   */
  type MissionPage = { host: PageHost; release: () => void };
  const missionTitle = (target: MissionTarget) =>
    `${PRODUCT_NAME} · ${t("Mission")} · ${missionTabLabel(target.tab)}`;
  /** Démonte la page courante : plus aucun message ne lui parvient, puis ses singletons sont rendus. */
  const releaseMission = () => {
    const current = missionState.mounted;
    missionState.mounted = undefined;
    current?.mount.detach();
    current?.release();
  };
  /**
   * Prépare la page d'une cible. Les lectures asynchrones (Rapport) se font ici, sans effet de bord ;
   * la fonction renvoyée prend les singletons et crée la page, une fois l'ancienne page démontée.
   */
  const prepareMissionPage = async (
    panel: vscode.WebviewPanel,
    target: MissionTarget,
    expectedProjectId?: string,
  ): Promise<(() => MissionPage) | undefined> => {
    // Projet, Comptes de test et Preuves et audit : pages des Réglages montées en périmètre Mission.
    const studioPage = studioPageForMissionTarget(target);
    if (studioPage !== undefined)
      return () => ({ host: createStudioPage(panel, "mission", studioPage), release: () => {} });
    switch (target.tab) {
      case "overview":
        if (target.sub === "engagement")
          return () => ({ host: createEngagementPage(panel), release: () => {} });
        if (target.sub === "program")
          return () => ({ host: createProgramPage(panel), release: () => {} });
        return undefined;
      case "killchain":
        return () => {
          killchainPayload = "";
          killchainPanel = panel;
          return {
            host: createKillchainPage(panel),
            release: () => {
              if (killchainPanel === panel) killchainPanel = undefined;
            },
          };
        };
      case "toile":
        // Liste : la vue Monitor (même source d'événements), montée comme sous-onglet de la Toile.
        if (target.sub === "list")
          return () => {
            monitorPanel = panel;
            return {
              host: createMonitorPage(panel),
              release: () => {
                if (monitorPanel === panel) monitorPanel = undefined;
              },
            };
          };
        return () => {
          toilePayload = "";
          toileDirty = false;
          toilePanel = panel;
          return {
            host: createToilePage(panel),
            release: () => {
              if (toilePanel === panel) toilePanel = undefined;
            },
          };
        };
      case "report": {
        const { project, findings, generation } = await prepareReport(expectedProjectId);
        return () => {
          reportPanel = panel;
          const page = createReportPage(panel, project, findings, generation);
          refreshReportLocale = page.refresh;
          return {
            host: page,
            release: () => {
              if (reportPanel !== panel) return;
              reportPanel = undefined;
              refreshReportLocale = () => {};
            },
          };
        };
      }
      default:
        return undefined;
    }
  };
  /** Ajoute la barre d'onglets à une page, et prend en charge `missionNav` avant la page elle-même. */
  const withMissionNav = (host: PageHost, target: MissionTarget): PageHost => ({
    render: (webview) => {
      host.render(webview);
      const navScript = vscode.Uri.joinPath(context.extensionUri, "media", "mission-nav.js");
      webview.html = injectMissionNav(webview.html, {
        target,
        locale: getUiLocale(),
        navScriptUri: webview.asWebviewUri(navScript).toString(),
      });
    },
    onMessage: (raw) => {
      const nav = parseMissionNav(raw);
      if (nav !== null) {
        showMissionTarget(nav);
        return;
      }
      return host.onMessage(raw);
    },
    onReady: () => host.onReady(),
    dispose: () => host.dispose(),
  });
  /** Affiche une page dans le panneau Mission (déjà créé). */
  const showMissionTarget = (target: MissionTarget, expectedProjectId?: string): void => {
    const panel = missionPanel;
    if (!panel) return;
    // Même page déjà montée : rien à recharger, la page repart de sa vue courante.
    if (
      missionState.mounted &&
      expectedProjectId === undefined &&
      target.tab !== "report" &&
      sameMissionTarget(target, missionState.target)
    ) {
      void missionState.mounted.mount.host.onReady();
      return;
    }
    const token = ++missionState.token;
    void (async () => {
      let shown = target;
      let make: (() => MissionPage) | undefined;
      try {
        make = await prepareMissionPage(panel, target, expectedProjectId);
      } catch (error) {
        void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      }
      if (token !== missionState.token || missionPanel !== panel) return;
      // Rapport impossible (aucun projet) sur un panneau neuf : on retombe sur la fiche programme.
      if (make === undefined) {
        if (missionState.mounted) return;
        make = await prepareMissionPage(panel, missionTarget("overview", "program"));
        shown = missionTarget("overview", "program");
        if (make === undefined || token !== missionState.token || missionPanel !== panel) return;
      }
      releaseMission();
      const page = make();
      missionState.mounted = {
        mount: attachPage(panel, withMissionNav(page.host, shown)),
        release: page.release,
      };
      missionState.target = shown;
      panel.title = missionTitle(shown);
      void saveWindows();
    })();
  };
  /**
   * Ouvre la Mission. Sans cible : le panneau existant est seulement révélé, un panneau neuf s'ouvre
   * sur la vue d'ensemble. Un seul panneau Mission.
   */
  const openMission = (target?: MissionTarget, expectedProjectId?: string) => {
    if (missionPanel) {
      missionPanel.reveal();
      if (target !== undefined) showMissionTarget(target, expectedProjectId);
      return;
    }
    const first = target ?? missionTarget("overview");
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(
      "redwidow.mission",
      missionTitle(first),
      redwidowColumn(),
      {
        enableScripts: true,
        enableCommandUris: false,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(media, "logo-small.svg");
    missionPanel = panel;
    missionState.target = first;
    panelTimes.set(panel, { start: Date.now(), sent: false, rendered: false });
    panelMark(panel, "Mission", "création");
    panel.onDidDispose(() => {
      releaseMission();
      if (missionPanel === panel) missionPanel = undefined;
      void saveWindows();
    });
    showMissionTarget(first, expectedProjectId);
    void saveWindows();
  };
  // Anciennes commandes : elles ouvrent la Mission sur l'onglet voulu.
  const openProgram = () => openMission(missionTarget("overview", "program"));
  const openEngagement = () => openMission(missionTarget("overview", "engagement"));
  const openKillchain = () => openMission(missionTarget("killchain"));
  const openToile = () => openMission(missionTarget("toile", "graph"));
  const openMonitor = () => openMission(missionTarget("toile", "list"));
  const openReport = async (expectedProjectId?: string) =>
    openMission(missionTarget("report"), expectedProjectId);
  /**
   * Anciens panneaux autonomes (un viewType par page), gardés jusqu'au lot 14 ; plus aucune commande ne
   * les ouvre. Cette table les rend atteignables au compilateur et signale ce qu'il reste à retirer.
   */
  const legacyPanels = {
    openProgramPanel,
    openEngagementPanel,
    openKillchainPanel,
    openToilePanel,
    openReportPanel,
    openMonitorPanel,
  };
  void legacyPanels;

  /**
   * Geste humain direct : jamais déclenché par l'agent ni automatisé, le Bypass n'y change rien.
   * Le chemin vient du dossier de la fenêtre ; la webview n'envoie aucun paramètre.
   */
  const approveRepoPolicy = async () => {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (cwd === undefined) {
      void vscode.window.showWarningMessage(t("Aucun dossier ouvert : pas de politique du dépôt."));
      return;
    }
    try {
      const result = await trustRepoPolicy(cwd, {
        configDir: defaultConfigDir(),
        isWorkspaceTrusted: () => vscode.workspace.isTrusted,
        show: async (path) => {
          await vscode.window.showTextDocument(vscode.Uri.file(path), { preview: true });
        },
        confirm: async (text) => {
          const action = t("Approuver");
          return (await vscode.window.showWarningMessage(text, { modal: true }, action)) === action;
        },
      });
      switch (result.status) {
        case "untrustedWorkspace":
          void vscode.window.showWarningMessage(
            t("Approuvez d'abord ce dossier (Workspace Trust) pour approuver sa politique."),
          );
          break;
        case "absent":
          void vscode.window.showWarningMessage(
            t("Aucune politique du dépôt (.redwidow/policy.json)."),
          );
          break;
        case "invalid":
          void vscode.window.showErrorMessage(
            t`Politique du dépôt invalide, rien n'a été approuvé : ${result.message}`,
          );
          break;
        case "changed":
          void vscode.window.showErrorMessage(
            t("La politique a changé avant l'approbation : rien n'a été approuvé. Relisez-la."),
          );
          break;
        case "trusted":
          void vscode.window.showInformationMessage(
            t`Politique du dépôt approuvée [${result.digest}] : elle s'applique aux prochains runs.`,
          );
          break;
        case "cancelled":
          break;
      }
    } catch (error) {
      void vscode.window.showErrorMessage(
        t`Approbation impossible : ${formatError(error, getUiLocale())}`,
      );
    }
    await pushStudio({});
  };

  const pickContainerTerminal = async () => {
    if (!folder) {
      if (availableFolders().length > 1) {
        if (!(await chooseWindowFolder())) return;
      } else {
        await vscode.commands.executeCommand("vscode.openFolder");
        return;
      }
    }
    let view: Awaited<ReturnType<typeof loadCockpitView>>;
    try {
      view = await loadCockpitView();
      cockpitListOk = true;
    } catch (error) {
      void vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      return;
    }
    const project = windowProject(await readProjects(defaultConfigDir()));
    const items = containerMentions(
      view.containers.filter((row) => project?.containers.includes(row.name)),
    );
    if (items.length === 0) {
      void vscode.window.showInformationMessage(t("Aucun conteneur Exegol."));
      return;
    }
    const choice = await vscode.window.showQuickPick(
      items.map((item) => ({
        label: item.name,
        description: item.state === "running" ? t("en cours") : t("arrêté"),
        item,
      })),
      { title: t`${PRODUCT_NAME} : ouvrir un terminal`, ignoreFocusOut: true },
    );
    if (!choice) return;
    if (choice.item.state !== "running") {
      void vscode.window.showErrorMessage(t`Le conteneur ${choice.item.name} est arrêté.`);
      return;
    }
    const result = await openEditorShell(choice.item.name);
    if (result === "skip") {
      void vscode.window.showErrorMessage(t("Conteneur introuvable."));
    }
  };

  /**
   * Lanceur (raccourci `shortcutLabel("launcher")`, barre d'état) : toutes les fenêtres RedWidow en un seul menu, et un terminal par
   * conteneur démarré, sans passer par la palette de commandes.
   */
  type LauncherItem = vscode.QuickPickItem & { run?: () => unknown };
  refreshLocaleTitles = () => {
    if (missionPanel) missionPanel.title = missionTitle(missionState.target);
    if (studioPanel) studioPanel.title = t`${PRODUCT_NAME} · Réglages`;
    if (sessionsPanel) sessionsPanel.title = t`${PRODUCT_NAME} · Sessions`;
    if (reportPanel) reportPanel.title = t`${PRODUCT_NAME} · Rapport · Brouillon`;
    for (const watch of watches) watch.panel.title = t`${PRODUCT_NAME} · Sortie`;
    barLauncher.tooltip = launcherTooltip();
    refreshBypassLocale();
    renderApprovals(approvalWatch.state());
    pushMonitor();
    updateModelStatus();
    void refreshContainerStatus();
  };

  const openLauncher = () => {
    const actions: LauncherItem[] = [
      {
        label: t("$(comment) Chat principal"),
        description: shortcutLabel("focusChat"),
        run: () => openEditorChat(SIDEBAR_CHAT),
      },
      {
        label: t("$(comment-discussion) Nouveau chat"),
        description: shortcutLabel("openChat"),
        run: () => openEditorChat(),
      },
      {
        label: t("$(dashboard) Cockpit"),
        description: shortcutLabel("openCockpit"),
        run: () => openCockpit(),
      },
      {
        label: t("$(target) Mission"),
        run: () => openMission(),
      },
      {
        label: t("$(pulse) Monitor"),
        description: shortcutLabel("openMonitor"),
        run: () => openMonitor(),
      },
      {
        label: t("$(type-hierarchy) Kill chain"),
        description: shortcutLabel("openKillchain"),
        run: () => openKillchain(),
      },
      {
        label: t("$(settings-gear) Réglages"),
        description: shortcutLabel("openStudio"),
        run: () => openStudio(),
      },
    ];
    const pick = vscode.window.createQuickPick<LauncherItem>();
    pick.title = PRODUCT_NAME;
    pick.placeholder = t("Ouvrir une fenêtre ou un terminal…");
    pick.matchOnDescription = true;
    pick.items = actions;
    pick.busy = true;
    pick.onDidAccept(() => {
      const chosen = pick.selectedItems[0];
      pick.hide();
      void chosen?.run?.();
    });
    pick.onDidHide(() => pick.dispose());
    pick.show();
    void loadCockpitView()
      .then((view) => {
        cockpitListOk = true;
        const terminals: LauncherItem[] = containerMentions(view.containers).map((c) =>
          c.state === "running"
            ? {
                label: `$(terminal) ${c.name}`,
                description: t("terminal · en cours"),
                run: () => openEditorShell(c.name),
              }
            : { label: `$(circle-slash) ${c.name}`, description: t("arrêté") },
        );
        pick.items = [
          ...actions,
          { label: t("Terminaux Exegol"), kind: vscode.QuickPickItemKind.Separator },
          ...(terminals.length > 0 ? terminals : [{ label: t("Aucun conteneur Exegol") }]),
        ];
      })
      .catch(() => undefined)
      .finally(() => {
        pick.busy = false;
      });
  };

  /** Jeton défini ou effacé : chaque chat remplace son moteur inactif et se grise ou se dégrise, sans redémarrage. */
  const applyAuthChange = () => {
    for (const slot of slots.values()) {
      void slot.session
        ?.authChanged()
        .catch((error: unknown) => out.appendLine(formatError(error, getUiLocale())));
    }
  };

  /** Saisie guidée des services MCP du projet (ouverte depuis Réglages › Intégrations). */
  const configureIntegrationsFlow = async (requestedId?: unknown) => {
    const config = vscode.workspace.getConfiguration("redwidow");
    const projectId = (await readProjectChoices(defaultConfigDir())).activeId;
    if (!projectId) {
      await vscode.window.showWarningMessage(
        t("Choisissez un projet avant de configurer ses services MCP."),
      );
      return;
    }
    const readMap = () =>
      integrationMap(machineValue(config.inspect("integrationsByProject")) ?? {});
    let parsed: ReturnType<typeof integrationMap>[string] = [];
    try {
      parsed = readMap()[projectId] ?? [];
    } catch (error) {
      await vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      return;
    }
    const save = async (next: unknown) => {
      if ((await readProjectChoices(defaultConfigDir())).activeId !== projectId)
        throw Error(t("Le projet a changé pendant la configuration."));
      await config.update(
        "integrationsByProject",
        { ...readMap(), [projectId]: next },
        vscode.ConfigurationTarget.Global,
      );
    };
    if (!parsed) {
      await vscode.window.showErrorMessage(
        t(
          "Configuration des intégrations invalide. Corrigez le réglage utilisateur redwidow.integrationsByProject.",
        ),
      );
      return;
    }
    const chosen =
      typeof requestedId === "string" && MCP_CATALOG.some((e) => e.id === requestedId)
        ? { id: requestedId }
        : await vscode.window.showQuickPick(
            MCP_CATALOG.map((e) => ({
              label: e.label,
              description: `${e.profile} · ${parsed.some((p) => p.id === e.id) ? t("configuré") : t("non configuré")}`,
              detail: e.description,
              id: e.id,
            })),
            { title: t("Catalogue MCP — services externes locaux") },
          );
    if (!chosen) return;
    const entry = MCP_CATALOG.find((e) => e.id === chosen.id);
    if (!entry) return;
    const action = await vscode.window.showQuickPick(
      [
        { label: t("Configurer le service local"), value: "configure" },
        { label: t("Tester le catalogue réel"), value: "test" },
        { label: t("Supprimer la configuration"), value: "remove" },
        { label: t("Voir le dépôt source"), value: "source" },
      ],
      { title: entry.label },
    );
    if (!action) return;
    if (action.value === "source") {
      await vscode.env.openExternal(vscode.Uri.parse(entry.source));
      return;
    }
    try {
      const existing = parsed.find((e) => e.id === entry.id);
      if (action.value === "remove") {
        await save(parsed.filter((e) => e.id !== entry.id));
      } else if (action.value === "test") {
        if (!existing)
          throw Error(
            t`Configurer le service avant le test. ${PRODUCT_NAME} n’installe ni ne démarre automatiquement le programme externe.`,
          );
        const result = await createIntegrationBackend(existing).list({});
        const count = (result as { tools?: unknown[] }).tools?.length ?? 0;
        await vscode.window.showInformationMessage(
          t`${entry.label} : ${count} outils annoncés. Aucun outil distant exécuté.`,
        );
      } else {
        const port = await vscode.window.showInputBox({
          title: t`${entry.label} — port local 127.0.0.1`,
          value: String(existing?.port ?? 9877),
          validateInput: (v) =>
            !/^\d{1,5}$/.test(v) || Number(v) < 1 || Number(v) > 65535
              ? t("Port entre 1 et 65535")
              : undefined,
        });
        if (port === undefined) return;
        const transport = await vscode.window.showQuickPick(["http", "sse"], {
          title: t("Transport du service déjà démarré"),
        });
        if (!transport) return;
        const path = await vscode.window.showInputBox({
          title: t("Chemin MCP local"),
          value: existing?.path ?? (transport === "http" ? "/mcp" : "/sse"),
          validateInput: (v) =>
            !/^\/[a-zA-Z0-9_/-]{0,120}$/.test(v) || v.includes("..") || v.startsWith("//")
              ? t("Chemin local simple requis, sans URL ni paramètre")
              : undefined,
        });
        if (path === undefined) return;
        const next = parseConfiguredIntegrations([
          ...parsed.filter((e) => e.id !== entry.id),
          { id: entry.id, port: Number(port), transport, path },
        ]);
        if (!next)
          throw Error(t("Configuration invalide : identifiants et ports distincts requis."));
        await save(next);
      }
    } catch (error) {
      await vscode.window.showErrorMessage(formatError(error, getUiLocale()));
    }
    await pushStudio();
  };
  /** Connexion Burp Suite (ouverte depuis Réglages › Intégrations). */
  const configureBurpFlow = async () => {
    if ([...slots.values()].some((slot) => slot.session?.view().busy)) {
      await vscode.window.showWarningMessage(
        t("Arrêtez les tours en cours avant de configurer Burp."),
      );
      return;
    }
    const config = vscode.workspace.getConfiguration("redwidow");
    const enabled = machineValue(config.inspect("burp.enabled")) === true;
    const choice = await vscode.window.showQuickPick(
      [
        {
          label: t("Activer ou configurer la connexion locale"),
          value: "enable",
          description: t("Extension MCP officielle requise dans Burp Suite"),
        },
        {
          label: t("Désactiver la connexion"),
          value: "disable",
          description: enabled
            ? t("Connexion actuellement activée")
            : t("Connexion déjà désactivée"),
        },
      ],
      { title: "Burp Suite MCP" },
    );
    if (!choice) return;
    try {
      if (choice.value === "disable") {
        await config.update("burp.enabled", false, vscode.ConfigurationTarget.Global);
        burpStatus = t("Connexion Burp désactivée.");
      } else {
        const port = await vscode.window.showInputBox({
          title: t("Port MCP Burp sur 127.0.0.1"),
          value: String(machineValue(config.inspect("burp.port")) ?? 9876),
          prompt: t`Port affiché dans l’onglet MCP de Burp. ${PRODUCT_NAME} ne lance pas Burp ni Java.`,
          validateInput: (value) =>
            !/^[0-9]{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535
              ? t("Port entier entre 1 et 65535 requis.")
              : undefined,
        });
        if (port === undefined) return;
        const transport = await vscode.window.showQuickPick(
          [
            { label: t("SSE — serveur officiel"), value: "sse", description: "/sse" },
            {
              label: "Streamable HTTP",
              value: "http",
              description: t("/mcp, si proposé par votre serveur"),
            },
          ],
          { title: t("Transport MCP Burp") },
        );
        if (!transport) return;
        if ([...slots.values()].some((slot) => slot.session?.view().busy))
          throw new Error(t("Un tour a démarré. Arrêtez-le avant de modifier cette connexion."));
        await config.update("burp.enabled", false, vscode.ConfigurationTarget.Global);
        await config.update("burp.port", Number(port), vscode.ConfigurationTarget.Global);
        await config.update("burp.transport", transport.value, vscode.ConfigurationTarget.Global);
        await config.update("burp.enabled", true, vscode.ConfigurationTarget.Global);
        burpStatus = t(
          "Connexion configurée. Testez-la, puis envoyez une nouvelle consigne. Les tours suivants utilisent ces réglages.",
        );
      }
    } catch (error) {
      burpStatus = formatError(error, getUiLocale());
      await vscode.window.showErrorMessage(burpStatus);
    }
    if (studioHosts.size === 0 && burpStatus)
      await vscode.window.showInformationMessage(burpStatus);
    await pushStudio();
  };

  const openChatItem = new vscode.TreeItem(t("Ouvrir RedWidow"));
  openChatItem.command = { command: "redwidow.focusChat", title: t("Ouvrir RedWidow") };
  sidebarView = vscode.window.createTreeView("redwidow.chat", {
    treeDataProvider: {
      getTreeItem: (item) => item,
      getChildren: () => [openChatItem],
    },
    showCollapseAll: false,
  });
  context.subscriptions.push(
    sidebarView,
    sidebarView.onDidChangeVisibility(({ visible }) => {
      if (visible) openEditorChat(SIDEBAR_CHAT);
    }),
    vscode.window.onDidCloseTerminal((term) => dropTrackedShell(term)),
    {
      dispose: () => {
        for (const slot of slots.values()) slot.session?.dispose();
      },
    },
    // Alias interne (barre d'état, raccourcis existants) : hors palette, même panneau que les réglages.
    vscode.commands.registerCommand("redwidow.openAudit", () => openStudio("audit")),
    vscode.commands.registerCommand("redwidow.exportChat", () =>
      exportMissionChat().catch((error) =>
        vscode.window.showErrorMessage(formatError(error, getUiLocale())),
      ),
    ),
    vscode.commands.registerCommand("redwidow.exportAudit", () => exportProjectAudit()),
    vscode.commands.registerCommand("redwidow.listProjectEvidence", () => listProjectEvidence()),
    vscode.commands.registerCommand("redwidow.captureEditorEvidence", () => captureEvidence(false)),
    vscode.commands.registerCommand("redwidow.captureTerminalEvidence", () =>
      captureEvidence(true),
    ),
    vscode.commands.registerCommand("redwidow.missionContext", async () => {
      const run = slots.get(activeId)?.session?.view().readonly
        ? undefined
        : observedRuns.get(activeId);
      if (!run) {
        void vscode.window.showInformationMessage(
          t("Aucune observation du run courant disponible."),
        );
        return;
      }
      await showObserved(
        "contexte-mission",
        JSON.stringify(
          {
            avertissement: t(
              "Le paquet au dernier tour ci-dessous est le contexte structuré effectivement ajouté à la consigne, déjà masqué. Les observations reçues depuis peuvent être plus récentes. Aucun compteur de tokens n’est mesuré ici.",
            ),
            limites: t(
              "Objectif limité à 8192 caractères ; 12 derniers résultats, 2048 caractères par aperçu. Aucun ancien journal ni autre projet n’est relu.",
            ),
            paquetAuDernierTour:
              injectedContexts.get(activeId)?.runId === run.runId
                ? JSON.parse(injectedContexts.get(activeId)?.text ?? "null")
                : null,
            configurationActuelle: {
              statut: t("Disponible à la consultation ; ne représente pas le prompt complet"),
              profil:
                machineValue(vscode.workspace.getConfiguration("redwidow").inspect("profile")) ??
                "",
              projet: (await readProjectChoices(defaultConfigDir())).activeId,
              intégrations: projectIntegrations(
                machineValue(
                  vscode.workspace.getConfiguration("redwidow").inspect("integrationsByProject"),
                ) ?? {},
                (await readProjectChoices(defaultConfigDir())).activeId,
              ).map((c) => c.id),
            },
            ...run,
          },
          null,
          2,
        ),
      );
    }),
    vscode.commands.registerCommand("redwidow.openChat", () => openEditorChat()),
    vscode.commands.registerCommand("redwidow.openCockpit", () => openCockpit()),
    vscode.commands.registerCommand("redwidow.openMission", () => openMission()),
    vscode.commands.registerCommand("redwidow.openProgram", () => openProgram()),
    vscode.commands.registerCommand("redwidow.openEngagement", () => openEngagement()),
    vscode.commands.registerCommand("redwidow.openSessions", () => openSessions()),
    vscode.commands.registerCommand("redwidow.openWorkspace", async () => {
      if (await openActiveProjectWorkspace(defaultConfigDir(), projectWorkspaceHost, "selection"))
        return;
      await vscode.commands.executeCommand("vscode.setEditorLayout", {
        orientation: 1,
        groups: [{ size: 0.58 }, { size: 0.42 }],
      });
      // Un seul panneau Mission : la Liste de la Toile s'ouvre depuis ses sous-onglets.
      openKillchain();
      openEditorChat(SIDEBAR_CHAT);
    }),
    vscode.commands.registerCommand("redwidow.prepareMission", async () => {
      try {
        if (!(await projectWorkspaceReady())) return;
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!root) return;
        await prepareMissionFolder(root);
        const choices = await readProjectChoices(defaultConfigDir());
        const current = choices.projects.find((p) => p.id === choices.activeId);
        const rows = await shellDocker().listLabelPrefix();
        const linked =
          (await readProjects(defaultConfigDir()))?.projects.find((p) => p.id === current?.id)
            ?.containers ?? [];
        const stored = (await readProjects(defaultConfigDir()))?.projects.find(
          (p) => p.id === current?.id,
        );
        const mappings: string[] = [];
        if (stored)
          for (const row of rows.filter((r) => linked.includes(r.name) && r.state === "running")) {
            const target = await prepareContainerProjectWorkspace(stored, row.name, shellDocker());
            mappings.push(`${row.name} : ${root} → ${target}`);
          }
        await vscode.window.showInformationMessage(
          t`Dossier de mission : ${root}. ${mappings.join(" ; ") || t("Aucun montage lié vérifié : créez ou associez un conteneur avant de travailler.")}`,
        );
        await vscode.commands.executeCommand("workbench.files.action.focusFilesExplorer");
      } catch (error) {
        await vscode.window.showErrorMessage(formatError(error, getUiLocale()));
      }
    }),
    vscode.commands.registerCommand("redwidow.chooseProfile", () => openStudio("integrations")),
    vscode.commands.registerCommand("redwidow.configureIntegrations", () =>
      openStudio("integrations"),
    ),
    vscode.commands.registerCommand("redwidow.openStudio", () => openStudio()),
    vscode.commands.registerCommand("redwidow.openTerminal", () => void pickContainerTerminal()),
    vscode.commands.registerCommand("redwidow.openMonitor", () => openMonitor()),
    vscode.commands.registerCommand("redwidow.openKillchain", () => openKillchain()),
    vscode.commands.registerCommand("redwidow.openToile", () => openToile()),
    vscode.commands.registerCommand("redwidow.trustRepoPolicy", () => void approveRepoPolicy()),
    vscode.commands.registerCommand("redwidow.configureBurp", () => openStudio("integrations")),
    vscode.commands.registerCommand("redwidow.testBurp", async () => {
      try {
        const config = readSettings().burp;
        if (!config) {
          burpStatus = t("Connexion Burp désactivée : configurez-la avant le test.");
          await vscode.window.showInformationMessage(burpStatus);
        } else {
          await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Notification,
              title: t("Connexion au MCP Burp local…"),
              cancellable: true,
            },
            async (_, token) => {
              const abort = new AbortController();
              const subscription = token.onCancellationRequested(() => abort.abort());
              try {
                const list = burpToolSpecs(config, createBurpBackend(config)).find(
                  (tool) => tool.name === "list_tools",
                );
                if (!list) return;
                const result = JSON.parse(
                  await list.run(
                    {},
                    { parentId: null, correlation: undefined, signal: abort.signal },
                  ),
                );
                burpStatus = t`MCP Burp joignable : ${result.tools.length} outils dans cette page de catalogue. Aucun outil Burp exécuté, aucun appel au modèle.`;
                await vscode.window.showInformationMessage(burpStatus);
              } finally {
                subscription.dispose();
              }
            },
          );
        }
      } catch (error) {
        burpStatus = formatError(error, getUiLocale());
        await vscode.window.showErrorMessage(burpStatus);
      }
      await pushStudio();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("redwidow.chat") ||
        event.affectsConfiguration("redwidow.opencodeProviders")
      ) {
        for (const slot of slots.values())
          if (slot.session) slot.session.setSelection(slot.session.view().capabilities?.selection);
        void pushStudio();
      }
      if (event.affectsConfiguration("redwidow.integrationsByProject")) {
        for (const slot of slots.values()) if (slot.session?.view().busy) slot.session.stop();
        void pushStudio();
      }
      if (!event.affectsConfiguration("redwidow.burp")) return;
      if (
        machineValue(vscode.workspace.getConfiguration("redwidow").inspect("burp.enabled")) !== true
      )
        for (const slot of slots.values()) if (slot.session?.view().busy) slot.session.stop();
      burpStatus = t("Réglages modifiés. Les tours suivants utilisent la nouvelle connexion.");
      void pushStudio();
    }),
    vscode.commands.registerCommand("redwidow.choosePalette", () => openStudio("appearance")),
    vscode.commands.registerCommand("redwidow.exportKillchain", () =>
      exportMissionReport(undefined, true),
    ),
    // Hors palette : le même panneau s'ouvre depuis la page Rapport des réglages (`openReport`).
    vscode.commands.registerCommand("redwidow.previewReport", () => openReport()),
    vscode.commands.registerCommand("redwidow.exportReport", () => exportMissionReport()),
    vscode.commands.registerCommand("redwidow.exportAttackFlow", () =>
      exportMissionReport(undefined, false, true),
    ),
    vscode.commands.registerCommand("redwidow.focusChat", () => openEditorChat(SIDEBAR_CHAT)),
    vscode.commands.registerCommand("redwidow.launcher", () => openLauncher()),
    vscode.commands.registerCommand("redwidow.configureProvider", async (requestedId?: unknown) => {
      if (typeof requestedId !== "string") return;
      if (
        providerChoices(readSettings(), false).some(
          (p) => p.id === requestedId && !p.id.startsWith("redwidow-"),
        )
      ) {
        await vscode.commands.executeCommand("redwidow.setToken", requestedId);
        return;
      }
      const existing = readSettings().opencodeProviders ?? {};
      if (requestedId !== "add" && !Object.hasOwn(existing, requestedId)) return;
      const kind =
        requestedId === "add"
          ? await vscode.window.showQuickPick(
              [
                { label: "Ollama", value: "ollama" },
                { label: t("Endpoint compatible OpenAI"), value: "compatible" },
              ],
              { title: t("Ajouter un fournisseur") },
            )
          : { value: "compatible" };
      if (!kind) return;
      const prior = existing[requestedId];
      const name = await vscode.window.showInputBox({
        title: t("Nom du fournisseur"),
        value: prior?.name ?? (kind.value === "ollama" ? "Ollama" : ""),
        ignoreFocusOut: true,
        validateInput: (value) =>
          value.trim() && value.length <= 128 && !/[\p{Cc}]/u.test(value)
            ? undefined
            : t("Nom requis (128 caractères maximum)."),
      });
      if (name === undefined) return;
      const baseURL = await vscode.window.showInputBox({
        title: t("URL de l’API compatible OpenAI"),
        value:
          prior?.options.baseURL ?? (kind.value === "ollama" ? "http://127.0.0.1:11434/v1" : ""),
        ignoreFocusOut: true,
      });
      if (baseURL === undefined) return;
      const modelIds = await vscode.window.showInputBox({
        title: t("Identifiants des modèles, séparés par des virgules"),
        value: Object.keys(prior?.models ?? {}).join(", "),
        ignoreFocusOut: true,
      });
      if (modelIds === undefined) return;
      const id = prior
        ? requestedId
        : `redwidow-${name
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, "-")
            .slice(0, 40)}`;
      if (!prior && Object.hasOwn(existing, id)) {
        void vscode.window.showErrorMessage(t("Ce nom de fournisseur existe déjà."));
        return;
      }
      const candidate = {
        ...existing,
        [id]: {
          name,
          npm: "@ai-sdk/openai-compatible",
          options: { baseURL },
          models: Object.fromEntries(
            modelIds
              .split(",")
              .map((m) => m.trim())
              .filter(Boolean)
              .map((m) => [m, { name: m, tool_call: true }]),
          ),
        },
      };
      const parsed = parseOpencodeProviders(candidate);
      if (!parsed) {
        void vscode.window.showErrorMessage(
          t(
            "URL ou modèles invalides. Utilisez une URL HTTP(S) sans secret ni paramètre et au moins un modèle.",
          ),
        );
        return;
      }
      await vscode.workspace
        .getConfiguration("redwidow")
        .update("opencodeProviders", parsed, vscode.ConfigurationTarget.Global);
      const auth = await vscode.window.showQuickPick(
        [
          { label: t("Sans clé (local)"), value: false },
          { label: t("Configurer une clé API"), value: true },
        ],
        { title: t("Authentification du fournisseur") },
      );
      if (auth?.value) await vscode.commands.executeCommand("redwidow.setToken", id);
      await pushStudio();
    }),
    vscode.commands.registerCommand("redwidow.setToken", async (requestedId?: unknown) => {
      const entry =
        typeof requestedId === "string"
          ? providerChoices(readSettings(), false).find((p) => p.id === requestedId)
          : undefined;
      if (requestedId !== undefined && !entry) return;
      const provider = entry?.backend ?? slots.get(activeId)?.session?.getProvider() ?? "claude";
      if (provider !== "claude") {
        let kind: "subscription" | "api-key" | "auto" = "auto";
        if (provider === "openai") {
          const picked = await vscode.window.showQuickPick(
            [
              {
                label: t("Abonnement ChatGPT"),
                description: t("Connexion OAuth Codex via OpenCode"),
                value: "subscription" as const,
              },
              {
                label: t("Clé API OpenAI"),
                description: t("Stockage sécurisé de VS Code"),
                value: "api-key" as const,
              },
            ],
            { title: t("Connexion OpenAI"), ignoreFocusOut: true },
          );
          if (!picked) return;
          kind = picked.value;
          if (kind === "api-key") {
            const value = await vscode.window.showInputBox({
              title: t("Clé API OpenAI"),
              password: true,
              ignoreFocusOut: true,
              validateInput: (text) => (text.trim() ? undefined : t("La clé est vide.")),
            });
            if (value === undefined) return;
            await context.secrets.store(OPENAI_TOKEN_KEY, value.trim());
            await context.globalState.update(OPENAI_AUTH_MODE_KEY, kind);
            applyAuthChange();
            return;
          }
          await context.globalState.update(OPENAI_AUTH_MODE_KEY, kind);
        }
        const binary = await openCodeBinary();
        const providers = provider === "opencode" ? readSettings().opencodeProviders : undefined;
        const configHome = await mkdtemp(join(tmpdir(), "redwidow-opencode-login-"));
        let term: vscode.Terminal;
        try {
          term = vscode.window.createTerminal({
            name:
              provider === "openai"
                ? t`${PRODUCT_NAME} : connexion ChatGPT`
                : `${PRODUCT_NAME} : ${entry?.label ?? "AI"}`,
            shellPath: binary,
            shellArgs: [
              "auth",
              "login",
              ...(provider === "openai"
                ? ["--provider", "openai"]
                : entry?.runtimeId
                  ? ["--provider", entry.runtimeId]
                  : []),
            ],
            env: {
              OPENCODE_DISABLE_PROJECT_CONFIG: "1",
              OPENCODE_PURE: "1",
              OPENCODE_DISABLE_AUTOUPDATE: "1",
              OPENCODE_DISABLE_SHARE: "1",
              XDG_CONFIG_HOME: configHome,
              OPENCODE_CONFIG_CONTENT: JSON.stringify({
                plugin: [],
                share: "disabled",
                ...(providers && { provider: providers }),
              }),
              OPENCODE_CONFIG: null,
              OPENCODE_CONFIG_DIR: null,
              OPENCODE_AUTH_CONTENT: null,
              OPENAI_API_KEY: null,
            },
          });
        } catch (error) {
          await rm(configHome, { recursive: true, force: true });
          throw error;
        }
        const subscription = vscode.window.onDidCloseTerminal((closed) => {
          if (closed !== term) return;
          void rm(configHome, { recursive: true, force: true });
          subscription.dispose();
          applyAuthChange();
          void loadProviderCatalog(true);
        });
        context.subscriptions.push(subscription);
        term.show();
        applyAuthChange();
        void vscode.window.showInformationMessage(
          t(
            "Terminez la connexion dans le terminal, puis fermez-le ou actualisez la liste des modèles.",
          ),
        );
        return;
      }

      const kind = await vscode.window.showQuickPick(
        [
          {
            label: t("Jeton d'abonnement"),
            description: "claude setup-token",
            value: "subscription",
          },
          { label: t("Clé API"), description: "ANTHROPIC_API_KEY", value: "api-key" },
        ],
        { title: t`${PRODUCT_NAME} : type de jeton`, ignoreFocusOut: true },
      );
      if (!kind) return;
      const token = await vscode.window.showInputBox({
        title: t`${PRODUCT_NAME} : jeton`,
        prompt: t("Le jeton est stocké dans le stockage sécurisé de VS Code."),
        password: true,
        ignoreFocusOut: true,
        validateInput: (v) => (v.trim() === "" ? t("Le jeton est vide.") : undefined),
      });
      if (token === undefined) return;
      await context.secrets.store(TOKEN_KEY, token.trim());
      await context.secrets.store(TOKEN_KIND_KEY, kind.value as TokenKind);
      applyAuthChange();
      void vscode.window.showInformationMessage(t("Jeton enregistré et appliqué."));
    }),
    vscode.commands.registerCommand("redwidow.clearToken", async () => {
      const provider = slots.get(activeId)?.session?.getProvider() ?? "claude";
      if (provider === "openai") {
        await context.secrets.delete(OPENAI_TOKEN_KEY);
        await context.globalState.update(OPENAI_AUTH_MODE_KEY, undefined);
        applyAuthChange();
        void vscode.window.showInformationMessage(
          t`Connexion OpenAI désactivée dans ${PRODUCT_NAME}. Le cache OAuth d’OpenCode est conservé.`,
        );
        return;
      }
      if (provider === "opencode") {
        void vscode.window.showInformationMessage(
          t("La connexion OpenCode se gère dans son terminal avec opencode auth logout."),
        );
        return;
      }

      await context.secrets.delete(TOKEN_KEY);
      await context.secrets.delete(TOKEN_KIND_KEY);
      applyAuthChange();
      void vscode.window.showInformationMessage(
        t("Jeton effacé : le chat reste grisé tant qu'aucun fournisseur n'est ajouté."),
      );
    }),
    // Spike E1 : forke le moteur de diagnostic (vérifie l'empreinte du binaire et affiche sa version).
    vscode.commands.registerCommand("redwidow.diagnostic", () => {
      const root = context.extensionPath;
      const child = fork(join(root, "engine.mjs"), [root], {
        env: { ELECTRON_RUN_AS_NODE: "1" },
        stdio: ["ignore", "pipe", "pipe", "ipc"],
        ...{ windowsHide: true }, // acceptée par `fork`, absente des typings
      });
      child.stdout?.on("data", (d: Buffer) => out.append(d.toString()));
      child.stderr?.on("data", (d: Buffer) => out.append(d.toString()));
      child.on("exit", (code) => out.appendLine(`moteur terminé (code ${code})`));
      out.show();
    }),
  );

  // Bypass des approbations (ADR 0006) : état en mémoire de l'hôte, jamais persisté. Un élément de
  // barre d'état natif le signale (fond d'avertissement) ; son clic le désactive.
  const barBypass = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 103);
  barBypass.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
  barBypass.command = "redwidow.disableBypass";
  barBypass.tooltip = t("Bypass des approbations actif : cliquer pour le désactiver");
  context.subscriptions.push(barBypass);
  let bypassTick: ReturnType<typeof setInterval> | undefined;
  const renderBypass = (push: BypassPush) => {
    // Contexte de la palette : « Désactiver le Bypass » n'y figure que pendant un Bypass actif.
    void vscode.commands.executeCommand("setContext", "redwidow.bypassActive", push.on);
    if (bypassTick !== undefined) {
      clearInterval(bypassTick);
      bypassTick = undefined;
    }
    if (!push.on) {
      // Armé (demandé, pas encore effectif) : affiché sans prétendre à « actif ».
      if (push.armed) {
        barBypass.text = `${t("BYPASS · en attente")} · ${chatName(activeId)}`;
        barBypass.show();
      } else {
        barBypass.hide();
      }
      return;
    }
    const refreshText = () => {
      const left = getBypass(activeId).remainingMs();
      barBypass.text = `${t("BYPASS")} · ${chatName(activeId)} · ${left === null ? "∞" : formatRemaining(left)}`;
      barBypass.show();
    };
    refreshText();
    bypassTick = setInterval(refreshText, 30_000);
  };
  const bypassHosts = new Map<string, ReturnType<typeof createBypassHost>>();
  const getBypass = (id: string) => {
    let host = bypassHosts.get(id);
    if (host) return host;
    host = createBypassHost({
      clock: {
        now: () => Date.now(),
        schedule: (fn, delayMs) => setTimeout(fn, delayMs),
        cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      },
      onChange: (push) => {
        if (id === SIDEBAR_CHAT) post(push);
        else void slots.get(id)?.panel?.webview.postMessage(push);
        if (id === activeId) renderBypass(push);
      },
    });
    bypassHosts.set(id, host);
    return host;
  };
  const resetAllBypass = () => {
    for (const host of bypassHosts.values()) host.reset();
  };
  refreshBypassLocale = () => {
    barBypass.tooltip = t("Bypass des approbations actif : cliquer pour le désactiver");
    renderBypass(getBypass(activeId).snapshot());
  };
  context.subscriptions.push(
    {
      dispose: () => {
        for (const host of bypassHosts.values()) host.dispose();
        bypassHosts.clear();
        if (bypassTick !== undefined) clearInterval(bypassTick);
      },
    },
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      resetAllBypass();
      const folders = availableFolders();
      if (
        folder &&
        folders.some((candidate) => candidate.uri.toString() === folder?.uri.toString())
      )
        return;
      if (!folder && folders.length === 0) return;
      const reopen = slots.get(SIDEBAR_CHAT)?.panel?.active === true;
      for (const [id, slot] of slots) {
        slot.panel?.dispose();
        if (!slots.has(id)) continue;
        slot.session?.dispose();
        approvalWatch.drop(id);
        bypassHosts.get(id)?.dispose();
        bypassHosts.delete(id);
        slots.delete(id);
        activities.delete(id);
        toileViews.delete(id);
      }
      proposedLinks.clear();
      folder = folders.length === 1 ? folders[0] : undefined;
      integrationProjectId = null;
      if (reopen) openEditorChat(SIDEBAR_CHAT);
    }),
    vscode.commands.registerCommand("redwidow.disableBypass", () =>
      getBypass(activeId).request(false, true),
    ),
  );

  const barAudit = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  barAudit.command = "redwidow.openAudit";
  showAuditFailure = () => {
    barAudit.text = `$(warning) Audit`;
    barAudit.tooltip = t("La collecte Audit est incomplète. Ouvrez Audit pour consulter son état.");
    barAudit.show();
  };
  let healthProject: string | null = null;
  let previousIncomplete = false;
  refreshAudit = async () => {
    const id = (await readWindowProjectChoices()).activeId;
    integrationProjectId = id;
    if (!id) {
      barAudit.hide();
      return;
    }
    if (healthProject !== id) {
      previousIncomplete = (await auditStore.view(id)).health.incomplete;
      healthProject = id;
    }
    const enabled = await auditStore.enabled(id);
    const incomplete = previousIncomplete || auditStore.localHealth(id).incomplete;
    barAudit.text = `$(record) Audit · ${!enabled ? t("En pause") : incomplete ? t("Partiel") : t("Auto")}`;
    barAudit.tooltip = t(
      "Capture automatique des actions et des terminaux RedWidow du projet. Cliquez pour consulter les limites et exporter.",
    );
    barAudit.backgroundColor =
      !enabled || incomplete ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    barAudit.show();
    if ([...studioHosts].some((host) => host.panel.visible && host.page === "audit"))
      await pushStudio();
  };
  let pollingAudit = false;
  const pollAudit = async () => {
    if (pollingAudit || auditStopped) return;
    pollingAudit = true;
    try {
      const currentProject = (await readProjectChoices(defaultConfigDir())).activeId;
      if (healthProject !== currentProject) scheduleAudit();
      for (const shells of editorShells.values())
        for (const shell of shells) {
          if (auditStopped) return;
          await auditCapture.shell(shell, () => readLogTail(shell));
        }
    } finally {
      pollingAudit = false;
    }
  };
  const captureTimer = setInterval(() => void pollAudit().catch(auditFailed), 3000);
  captureTimer.unref();
  shutdownAudit = async () => {
    auditStopped = true;
    clearInterval(captureTimer);
    if (auditTimer !== undefined) clearTimeout(auditTimer);
    await Promise.allSettled(
      [...editorShells.values()]
        .flat()
        .map((shell) => auditCapture.shell(shell, () => readLogTail(shell), true)),
    );
    await Promise.allSettled([...closingAudit]);
    await auditCapture.flush();
    await sharedHistory.flush().catch((error) => out.appendLine(formatError(error, getUiLocale())));
    await auditStore.close().catch(auditFailed);
  };
  context.subscriptions.push(barAudit, {
    dispose: () => {
      clearInterval(captureTimer);
      if (auditTimer !== undefined) clearTimeout(auditTimer);
    },
  });
  void refreshAudit().catch(auditFailed);
  updateModelStatus();
  void refreshContainerStatus();
  // Ancienne clé `redwidow.layout` ignorée : seule `redwidow.windows` est relue.
  void (async () => {
    restoring = true;
    const saved = parseWindows(context.workspaceState.get(WINDOWS_KEY));
    pendingTerminalRestore = [];
    for (const entry of saved) {
      if (entry.kind === "chat" && entry.chatId) openEditorChat(entry.chatId);
      else if (entry.kind === "terminal" && entry.container)
        pendingTerminalRestore.push(entry.container);
      else if (entry.kind === "cockpit") openCockpit();
      else if (entry.kind === "settings") openStudio();
      else if (entry.kind === "mission" && entry.tab)
        openMission(missionTarget(entry.tab, entry.sub));
    }
    if (pendingTerminalRestore.length > 0) {
      try {
        const project = windowProject(await readProjects(defaultConfigDir()));
        if (project) {
          const view = await loadCockpitView();
          cockpitListOk = true;
          for (const container of pendingTerminalRestore) {
            const row = view.containers.find((c) => c.name === container);
            if (row?.state === "running" && project.containers.includes(container))
              await openEditorShell(container);
          }
        }
        pendingTerminalRestore = [];
      } catch {
        cockpitListOk = false;
      }
    }
    restoring = false;
    await saveWindows();
  })();
}

export async function deactivate(): Promise<void> {
  await shutdownAudit?.();
  shutdownAudit = undefined;
}
