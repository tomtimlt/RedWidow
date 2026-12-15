import {
  agentTaskToolSpecs,
  BOX_SERVER_INSTRUCTIONS,
  BOX_SERVER_NAME,
  BURP_INSTRUCTIONS,
  type BurpBackend,
  type BurpConfig,
  boxToolSpecs,
  burpToolSpecs,
  COURS_SERVER_INSTRUCTIONS,
  COURS_SERVER_NAME,
  coursRoot,
  coursToolSpecs,
  createDockerClient,
  createKaliApi,
  DOCKER_SERVER_INSTRUCTIONS,
  DOCKER_SERVER_NAME,
  type DockerToolSpec,
  deskToolSpecs,
  dockerToolSpecs,
  EXEGOL_SERVER_INSTRUCTIONS,
  EXEGOL_SERVER_NAME,
  type ExegolTargets,
  exegolToolSpecs,
  INTEGRATION_GUIDANCE,
  type IntegrationConfig,
  integrationToolSpecs,
  KALI_SERVER_INSTRUCTIONS,
  KALI_SERVER_NAME,
  kaliToolSpecs,
  type MissionDesk,
  type Recorder,
  TASK_SERVER_NAME,
  type TaskToolContext,
  taskServerInstructions,
  taskToolSpecs,
  WEB_SERVER_INSTRUCTIONS,
  WEB_SERVER_NAME,
  type WebProgram,
  webToolSpecs,
} from "@redwidow/core";

/** Contexte fourni à un toolset à chaque run. */
export interface OpencodeToolContext {
  accounts?: import("@redwidow/core").TestAccounts;
  recorder: Recorder;
  missionDesk?: MissionDesk;
}

/**
 * Serveur MCP du moteur exposé à l'agent (`mcp__<name>__<outil>` côté
 * politique), construit à chaque run pour être branché sur son recorder.
 * Mêmes définitions neutres que l'adaptateur Claude (`DockerToolSpec`).
 */
export interface OpencodeToolset {
  name: string;
  instructions?: string;
  create(ctx: OpencodeToolContext): DockerToolSpec[];
}

/** `program` : fiche et rythme du projet actif, requis par l'outil `http_request` (ADR 0040). */
export function webToolset(program?: WebProgram): OpencodeToolset {
  return {
    name: WEB_SERVER_NAME,
    instructions: WEB_SERVER_INSTRUCTIONS,
    create: ({ recorder, accounts }) => {
      program?.attach?.(recorder);
      return webToolSpecs({}, program, accounts);
    },
  };
}

export interface DockerToolsetOptions {
  /** Binaire docker (défaut : `docker`). */
  binary?: string;
  /** Préfixe d'arguments du binaire : réservé au code (tests), voir `DockerClientOptions`. */
  argsPrefix?: readonly string[];
}

/** Toolset docker : son propre `DockerClient` branché sur le recorder du run. */
export function dockerToolset(options: DockerToolsetOptions = {}): OpencodeToolset {
  return {
    name: DOCKER_SERVER_NAME,
    instructions: DOCKER_SERVER_INSTRUCTIONS,
    create: ({ recorder }) =>
      dockerToolSpecs(
        createDockerClient({
          recorder,
          ...(options.binary && { binary: options.binary }),
          ...(options.argsPrefix && { argsPrefix: options.argsPrefix }),
        }),
      ),
  };
}

export interface ExegolToolsetOptions extends DockerToolsetOptions {
  targets: ExegolTargets;
  /** Expose `remember` (défaut : true). */
  includeMemory?: boolean;
}

/** Outils Exegol neutres ; leur exécution passe par le ToolGuard du serveur MCP. */
export function exegolToolset(options: ExegolToolsetOptions): OpencodeToolset {
  return {
    name: EXEGOL_SERVER_NAME,
    instructions: EXEGOL_SERVER_INSTRUCTIONS,
    create: ({ recorder, accounts }) => {
      const docker = createDockerClient({ ...options, recorder });
      return [
        ...exegolToolSpecs(docker, options.targets, accounts?.environment()),
        ...taskToolSpecs("exegol", docker, options.targets, recorder, accounts?.environment()),
      ].filter((spec) => options.includeMemory !== false || spec.name !== "remember");
    },
  };
}

export type KaliToolsetOptions = ExegolToolsetOptions;

/** Outils Kali bornés aux cibles du message. */
export function kaliToolset(options: KaliToolsetOptions): OpencodeToolset {
  return {
    name: KALI_SERVER_NAME,
    instructions: KALI_SERVER_INSTRUCTIONS,
    create: ({ recorder, accounts }) => {
      const client = { ...options, recorder };
      const docker = createDockerClient(client);
      return [
        ...kaliToolSpecs(docker, createKaliApi(client), options.targets),
        ...taskToolSpecs("kali", docker, options.targets, recorder, accounts?.environment()),
      ].filter((spec) => options.includeMemory !== false || spec.name !== "remember");
    },
  };
}

/** `send_file` : envoi d'un fichier du projet vers une boîte lancée (ADR 0055). */
export function boxToolset(options: ExegolToolsetOptions): OpencodeToolset {
  return {
    name: BOX_SERVER_NAME,
    instructions: BOX_SERVER_INSTRUCTIONS,
    create: ({ recorder }) =>
      boxToolSpecs(createDockerClient({ ...options, recorder }), options.targets),
  };
}

/** `task` : `create` (chat principal) ou `graph_add`/`graph_update` (moteur d'une task), ADR 0058. */
export function taskToolset(context: TaskToolContext): OpencodeToolset {
  return {
    name: TASK_SERVER_NAME,
    instructions: taskServerInstructions(context),
    create: ({ recorder }) => agentTaskToolSpecs(context, recorder),
  };
}

/** Cours en lecture seule, sous la racine contrôlée par le cœur. */
export function coursToolset(): OpencodeToolset {
  return {
    name: COURS_SERVER_NAME,
    instructions: COURS_SERVER_INSTRUCTIONS,
    create: () => coursToolSpecs(coursRoot()),
  };
}

export function burpToolset(config: BurpConfig, backend: BurpBackend): OpencodeToolset {
  return {
    name: "burp",
    instructions: BURP_INSTRUCTIONS,
    create: () => burpToolSpecs(config, backend),
  };
}

export function integrationToolset(
  config: IntegrationConfig,
  backend: BurpBackend,
): OpencodeToolset {
  return {
    name: config.id,
    instructions: INTEGRATION_GUIDANCE,
    create: () => integrationToolSpecs(config, backend),
  };
}

export function deskToolset(): OpencodeToolset {
  return { name: "desk", create: ({ missionDesk }) => deskToolSpecs(missionDesk) };
}
