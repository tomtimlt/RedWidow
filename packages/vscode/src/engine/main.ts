import { isAbsolute, join } from "node:path";
import {
  createOpencodeRunner,
  boxToolset as openCodeBox,
  burpToolset as openCodeBurp,
  coursToolset as openCodeCours,
  deskToolset as openCodeDesk,
  exegolToolset as openCodeExegol,
  integrationToolset as openCodeIntegration,
  kaliToolset as openCodeKali,
  taskToolset as openCodeTask,
  webToolset as openCodeWeb,
} from "@redwidow/agent-opencode";
import {
  burpToolset as claudeBurp,
  deskToolset as claudeDesk,
  integrationToolset as claudeIntegration,
  taskToolset as claudeTask,
  createSdkRunner,
  createSpecTools,
} from "@redwidow/agent-sdk";
import {
  type AgentProfile,
  CodedError,
  createCampaignPort,
  createDockerClient,
  createExegolTargets,
  createPaceRegistry,
  createRecorder,
  createWebProgram,
  defaultConfigDir,
  type EngagementView,
  isAgentProfile,
  isHalted,
  outputFileSpecs,
  type ProgramStatus,
  projectProgramPath,
  readActiveProjectForPrompt,
  readEngagementSync,
  readProgramSync,
  readProjects,
  resolveTaskToolContext,
  type StoredProject,
  writeProgramDraft,
} from "@redwidow/core";
import { matchesFingerprint } from "../logic/integrity.js";
import { PROTOCOL_VERSION } from "../logic/protocol.js";
import { createBurpBackend } from "./burp-client.js";
import { processChannel } from "./channel.js";
import { enrichContainerPrompt } from "./container-prompt.js";
import { runEngine } from "./engine.js";
import { createIntegrationBackend } from "./integration-client.js";
import { projectFileSpecs } from "./project-files.js";
import { assertProjectCoherent, selectProject } from "./project-select.js";
import { runnerOptions } from "./runner-options.js";

/**
 * Empreinte SHA-256 du binaire `claude`, injectée à l'empaquetage par `define` d'esbuild
 * (pas de fichier à lire : un fichier voisin du binaire serait modifiable avec lui).
 */
declare const __CLAUDE_SHA256__: string | undefined;
declare const __OPENCODE_SHA256__: string | undefined;

/**
 * Point d'entrée du moteur (processus enfant forké par l'extension).
 * Argument : dossier de l'extension (contient `bin/claude(.exe)`).
 */
const root = process.argv[2] ?? ".";
const exe = join(root, "bin", process.platform === "win32" ? "claude.exe" : "claude");
const channel = processChannel();

// Sorties complètes des commandes : <projet>/outputs, relues par `read_output` (dossier hôte).
const outputRoot = () => join(projectRoot, "outputs");
const targets = createExegolTargets({ outputRoot });
const projectFileTools = () => [...projectFileSpecs(projectRoot), ...outputFileSpecs(outputRoot)];
let learningMode = false;
let activeProfile: AgentProfile = "out-of-box";
let projectRoot = process.cwd();
// Projet actif connu du moteur (ADR 0040) : mis à jour au `start` et à chaque consigne ; sans projet, la fiche n'a aucun effet.
let activeProjectId: string | null = null;
let attachedContainers: readonly string[] = [];
const programStatus = (): ProgramStatus =>
  activeProjectId === null
    ? { state: "none" }
    : readProgramSync(defaultConfigDir(), activeProjectId);
// Engagement red team et arrêt d'urgence du projet actif (ADR 0041), relus à chaque décision de la gate.
const engagementView = (): EngagementView =>
  activeProjectId === null
    ? { status: { state: "none" }, halted: false }
    : {
        status: readEngagementSync(defaultConfigDir(), activeProjectId),
        halted: isHalted(defaultConfigDir(), activeProjectId),
      };
// Fiche et rythme du projet actif pour l'outil `http_request` (ADR 0040).
const webProgram = createWebProgram({
  outputRoot,
  targetsFile: () =>
    activeProjectId
      ? join(projectProgramPath(defaultConfigDir(), activeProjectId), "..", "target-hosts.json")
      : undefined,
  profile: () => activeProfile ?? "out-of-box",
  engagement: engagementView,
  program: programStatus,
  registry: createPaceRegistry({ configDir: defaultConfigDir(), projectId: () => activeProjectId }),
});
const docker = createDockerClient({ recorder: createRecorder(), timeoutMs: 8_000 });

const done = runEngine({
  containers: () => attachedContainers,
  channel,
  program: programStatus,
  engagement: engagementView,
  campaign: createCampaignPort(defaultConfigDir(), () => activeProjectId),
  programDraft: (text) => writeProgramDraft(defaultConfigDir(), activeProjectId, text),
  resolveCwd: async (cwd) => {
    projectRoot = cwd;
    try {
      const file = await readProjects(defaultConfigDir());
      const active = file === null ? null : await selectProject(file, cwd);
      activeProjectId = active?.id ?? null;
      attachedContainers = active?.containers ?? [];
      if (active !== null && active.workspace !== "" && isAbsolute(active.workspace)) {
        projectRoot = active.workspace;
        return active.workspace;
      }
    } catch {
      // Lecture invalide : cwd du start.
    }
    return cwd;
  },
  onPrompt: async (text) => {
    // Lecture robuste (ADR 0015 point 3) : fichier absent/pas de projet actif, project.invalid
    // (pas de nouvelle tentative) et erreur transitoire (une relecture) sont distingués. Jamais
    // d’exception relancée pour la lecture du projet. Un dossier de projet incohérent avec le
    // moteur est en revanche bloquant : aucune action ne doit partir vers un autre dossier de mission.
    let selected: StoredProject | null = null;
    const outcome = await readActiveProjectForPrompt(
      async () => {
        const file = await readProjects(defaultConfigDir());
        selected = file && (await selectProject(file, projectRoot));
        activeProjectId = (selected as StoredProject | null)?.id ?? null;
        return file;
      },
      () => selected as StoredProject | null,
    );
    attachedContainers = outcome.containers;
    targets.note(text, outcome.containers, outcome.projectId, outcome.blocked);
    if (learningMode) return text;
    // Le projet est autonome (ADR 0055) : aucun conteneur ni partage n'est exigé pour un tour.
    // Seule la cohérence entre le projet actif et le dossier de travail du moteur est contrôlée.
    if (selected && outcome.projectId === (selected as StoredProject).id) {
      await assertProjectCoherent(selected as StoredProject, projectRoot);
    }
    return enrichContainerPrompt(text, outcome.containers, () => docker.listLabelPrefix());
  },
  createRunner: async (
    mode,
    provider = "claude",
    burp,
    integrations,
    opencodeProviders,
    webSearch = true,
    profile = "out-of-box",
    journalDir,
  ) => {
    activeProfile = isAgentProfile(profile) ? profile : "out-of-box";
    learningMode = mode === "learning";
    // Outils `task` (ADR 0058) : déduits du `journalDir` de la session, sans message de protocole.
    // Moteur d'une task : graphe seulement ; chat web : `create` seulement ; sinon aucun.
    const taskContext =
      mode === "learning"
        ? null
        : await resolveTaskToolContext(journalDir, {
            configDir: defaultConfigDir(),
            currentProject: () => activeProjectId,
          });
    if (provider !== "claude") {
      const binary = join(root, "bin", process.platform === "win32" ? "opencode.exe" : "opencode");
      const hash = typeof __OPENCODE_SHA256__ === "string" ? __OPENCODE_SHA256__ : "";
      if (!(await matchesFingerprint(binary, hash)))
        throw new CodedError("extension.binaryMismatch");
      return createOpencodeRunner({
        binary,
        isolateConfig: true,
        ...(provider === "opencode" &&
          opencodeProviders && { config: { provider: opencodeProviders } }),
        ...(provider === "openai" && { provider: "openai" }),
        ...(mode === "learning"
          ? { toolsets: [openCodeCours()], builtinTools: [] }
          : {
              toolsets: [
                openCodeExegol({ targets, binary: "docker", includeMemory: false }),
                openCodeKali({ targets, binary: "docker", includeMemory: false }),
                openCodeBox({ targets, binary: "docker" }),
                ...(taskContext ? [openCodeTask(taskContext)] : []),
                ...(webSearch ? [openCodeWeb(webProgram)] : []),
                openCodeDesk(),
                { name: "projectfiles", create: projectFileTools },
                ...(integrations ?? []).map((config) =>
                  openCodeIntegration(config, createIntegrationBackend(config)),
                ),
                ...(burp ? [openCodeBurp(burp, createBurpBackend(burp))] : []),
              ],
            }),
      });
    }
    // Vérification juste avant la construction du runner (fail-closed : empreinte absente = refus).
    const expected = typeof __CLAUDE_SHA256__ === "string" ? __CLAUDE_SHA256__ : "";
    if (!(await matchesFingerprint(exe, expected))) {
      throw new CodedError("extension.binaryMismatch");
    }
    const options = runnerOptions(mode, exe, targets, webSearch, webProgram);
    if (mode !== "learning")
      options.toolsets?.push(claudeDesk(), {
        name: "projectfiles",
        create: ({ resolveCall }) =>
          createSpecTools(projectFileTools(), (name, args, extra) =>
            resolveCall(`mcp__projectfiles__${name}`, args, extra),
          ),
      });
    if (taskContext) options.toolsets?.push(claudeTask(taskContext));
    if (mode !== "learning" && burp)
      options.toolsets?.push(claudeBurp(burp, createBurpBackend(burp)));
    if (mode !== "learning")
      options.toolsets?.push(
        ...(integrations ?? []).map((config) =>
          claudeIntegration(config, createIntegrationBackend(config)),
        ),
      );
    return createSdkRunner(options);
  },
});
// Les écouteurs sont posés : le parent peut envoyer `start`.
void channel.send({ v: PROTOCOL_VERSION, type: "ready" });
process.exit(await done);
