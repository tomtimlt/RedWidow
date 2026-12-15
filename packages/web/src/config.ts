import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DockerClient, KaliContainerClient, resolveBinary } from "@redwidow/core";
import type { EngineController, EngineControllerOptions } from "@redwidow/vscode/logic/controller";
import type { KaliSteps } from "./kali.js";

export interface ServerConfig {
  host: string;
  port: number;
  /** Dossier de données : authentification, secrets, état, réglages (fichiers en 0600). */
  dataDir: string;
  /** Ajoute `Secure` au cookie de session (derrière HTTPS). */
  secureCookie: boolean;
  /**
   * `REDWIDOW_TRUST_PROXY=1` : la limitation de débit lit le dernier `X-Forwarded-For` (proxy
   * inverse de confiance uniquement ; ignoré sinon, ADR 0057).
   */
  trustProxy?: boolean;
  /** `REDWIDOW_SECRET_KEY` : base64, 32 octets. */
  secretKey?: string | undefined;
  /** Espace de travail du chat s'il est imposé (`REDWIDOW_WORKSPACE`) ; sinon `<données>/chat`. */
  workspaceDir?: string | undefined;
  /** Moteur du chat : chemin et arguments (défaut : celui du paquet vscode). */
  engine?: { path: string; args: string[] };
  /** Substitution du contrôleur du moteur (tests uniquement). */
  createController?: (options: EngineControllerOptions) => EngineController;
  /** Substitutions de l'accès Docker et du registre de projets du cockpit (tests uniquement). */
  cockpit?: {
    createDocker?: () => CockpitDocker;
    resolveBin?: typeof resolveBinary;
    configDir?: string;
    /** Étapes lentes de la création d'une boîte Kali (image, vérification MCP). */
    kali?: KaliSteps;
  };
  /** Dossier `media/` du paquet vscode (résolu automatiquement par défaut). */
  mediaDir?: string;
  /** Dossier des ressources du paquet web (`vscode-shim.js`, `theme.css`). */
  publicDir?: string;
  /** Taille maximale d'une trame WebSocket acceptée (octets). */
  maxFrameBytes?: number;
  /** Limite de tentatives de connexion et de configuration, par IP. */
  rateLimit?: { max: number; windowMs: number };
  dialogTimeoutMs?: number;
  /** Journal (une ligne par appel, jamais de secret ni de contenu de message). */
  log?: (line: string) => void;
  /** Sortie d'information destinée à l'opérateur (jeton de configuration, adresse). */
  stderr?: (text: string) => void;
}

/** Client Docker du cockpit : ce que le serveur utilise (jamais le moteur des agents, ADR 0055). */
export type CockpitDocker = Pick<
  DockerClient,
  "listLabelPrefix" | "inspect" | "rm" | "start" | "stop" | "images"
> &
  KaliContainerClient;

/** Racine des dossiers d'échange des boîtes : `<données>/boxes` (ADR 0056). Pas un réglage du navigateur. */
export const boxesRootPath = (dataDir: string): string => join(resolve(dataDir), "boxes");

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8787;

/** Lit la configuration depuis l'environnement (`REDWIDOW_*`). */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = env.REDWIDOW_PORT === undefined ? DEFAULT_PORT : Number(env.REDWIDOW_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("REDWIDOW_PORT doit être un entier entre 0 et 65535.");
  return {
    host: env.REDWIDOW_HOST?.trim() || DEFAULT_HOST,
    port,
    dataDir: resolve(env.REDWIDOW_DATA?.trim() || "./data"),
    secureCookie: env.REDWIDOW_SECURE_COOKIE === "1",
    trustProxy: env.REDWIDOW_TRUST_PROXY === "1",
    secretKey: env.REDWIDOW_SECRET_KEY,
    ...(env.REDWIDOW_WORKSPACE?.trim() ? { workspaceDir: resolve(env.REDWIDOW_WORKSPACE) } : {}),
    ...(env.REDWIDOW_ENGINE?.trim()
      ? { engine: { path: resolve(env.REDWIDOW_ENGINE), args: [defaultVscodeDir()] } }
      : {}),
  };
}

/** Dossier du paquet vscode, retrouvé par son `package.json` (exporté). */
export function defaultVscodeDir(): string {
  return dirname(createRequire(import.meta.url).resolve("@redwidow/vscode/package.json"));
}

/** `media/` du paquet vscode. */
export function defaultMediaDir(): string {
  return join(defaultVscodeDir(), "media");
}

/**
 * Moteur du chat : le paquetage `run-engine.mjs` s'il existe, sinon le moteur compilé du paquet
 * vscode (`dist/engine/main.js`). Le premier argument est le dossier qui contient `bin/`.
 */
export function defaultEngine(dir: string = defaultVscodeDir()): { path: string; args: string[] } {
  const bundled = join(dir, "run-engine.mjs");
  return {
    path: existsSync(bundled) ? bundled : join(dir, "dist", "engine", "main.js"),
    args: [dir],
  };
}

/** `public/` du paquet web, à côté de `src/` et de `dist/`. */
export const defaultPublicDir = (): string => fileURLToPath(new URL("../public/", import.meta.url));
