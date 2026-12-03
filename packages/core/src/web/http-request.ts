import { z } from "zod";
import type { AgentProfile } from "../agent-profiles.js";
import type { EngagementProvider } from "../approval/policy.js";
import { createOutputCapture } from "../docker/output-capture.js";
import { capOutput } from "../output.js";
import type { PaceController, PaceOutcome } from "../pace/controller.js";
import type { PaceRegistry } from "../pace/registry.js";
import { hostInLists, hostOfTarget } from "../program/scope.js";
import type { ProgramSheet } from "../program/sheet.js";
import type { ProgramStatus } from "../program/store.js";
import { CodedError } from "../reason.js";
import type { Recorder } from "../recorder.js";
import { stripControl } from "../sanitize.js";
import type { TestAccounts } from "../test-accounts.js";
import { webNetworkError } from "./errors.js";
import { requestRaw, type WebDependencies, webUrl } from "./network.js";
import { createProjectTargets } from "./project-targets.js";

/** Attente maximale d'un créneau de rythme avant de rendre `program.paced`. */
export const MAX_PACE_WAIT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 25_000;
const DEFAULT_USER_AGENT = "RedWidow/0.3 (http_request)";
const MAX_BODY = 1024 * 1024;

/** Accès de l'outil à la fiche programme du projet actif et à son contrôleur de rythme. */
export interface WebProgram {
  /** Fiche appliquée (approuvée) du projet actif, sinon `undefined`. */
  outputRoot?(): string | undefined;
  sheet(): ProgramSheet | undefined;
  /** Profil fixé par le moteur, jamais par les arguments de l’outil. */
  profile?(): AgentProfile;
  engagement?: EngagementProvider;
  isTarget?(host: string): boolean;
  /** Contrôleur du projet (éphémère sans projet), rythme Normal sans fiche. */
  pace(sheet?: ProgramSheet): PaceController | null;
  /** Journal du run en cours (reçoit `pace.adjusted` et `pace.halted`). */
  attach?(recorder: Recorder): void;
  /** Attente annulable (défaut : minuterie). Injectable pour les tests. */
  sleep?(ms: number, signal: AbortSignal | undefined): Promise<void>;
}

/** Fabrique un `WebProgram` à partir du lecteur de fiche et du registre de contrôleurs. */
export function createWebProgram(options: {
  program: () => ProgramStatus;
  registry: PaceRegistry;
  profile?: () => AgentProfile;
  engagement?: EngagementProvider;
  outputRoot?: () => string | undefined;
  targetsFile?: () => string | undefined;
}): WebProgram {
  const targets = createProjectTargets(options.targetsFile);
  return {
    isTarget: targets.has,
    ...(options.outputRoot && { outputRoot: options.outputRoot }),
    sheet: () => options.program().applied,
    profile: options.profile ?? (() => "out-of-box"),
    ...(options.engagement && { engagement: options.engagement }),
    pace: (sheet) => options.registry.controller(sheet),
    attach: (recorder) => {
      options.registry.attach(recorder);
      targets.attach(recorder);
    },
  };
}

function sleepAbortable(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** En-têtes que le modèle ne fixe pas : le moteur les gère (hôte, longueur, connexion, UA). */
const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "upgrade",
  "te",
  "trailer",
  "expect",
  "accept-encoding",
  "proxy-authorization",
  "proxy-connection",
]);
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

export const HTTP_REQUEST_INPUT = {
  session: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{0,15}$/)
    .optional(),
  method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]),
  url: z.string().min(1).max(4096),
  headers: z.record(z.string(), z.string().max(8192)).optional(),
  body: z.string().max(MAX_BODY).optional(),
};

/** Indices de pare-feu applicatif (WAF) dans les en-têtes de réponse. */
const WAF_HEADERS = [
  "cf-mitigated",
  "x-sucuri-id",
  "x-sucuri-block",
  "x-amzn-waf-action",
  "x-iinfo",
  "x-datadome",
  "x-akamai-edgescape-block",
];
const WAF_SERVERS = /cloudflare|akamaighost|awswaf|imperva|incapsula|sucuri|barracuda|f5|bigip/i;
const WAF_BODY =
  /attention required|access denied|request blocked|blocked by (?:the )?(?:web application firewall|waf)|web application firewall|mod_security|modsecurity|incident id|incapsula incident|sucuri website firewall|request rejected/i;

/** 403 vraisemblablement émis par un WAF : en-tête, serveur ou corps typique. */
export function isWafForbidden(
  headers: Record<string, string | undefined>,
  bodyText: string,
): boolean {
  if (WAF_HEADERS.some((name) => headers[name] !== undefined)) return true;
  if (WAF_SERVERS.test(headers.server ?? "")) return true;
  return WAF_BODY.test(bodyText.slice(0, 8192));
}

/** Classe une réponse pour le contrôleur de rythme. */
export function paceOutcome(
  status: number,
  headers: Record<string, string | undefined>,
  bodyText: string,
): PaceOutcome {
  if (status === 429) return "http429";
  if (status === 403 && isWafForbidden(headers, bodyText)) return "waf403";
  return status >= 200 && status < 400 ? "ok" : "neutral";
}

function isTimeout(error: unknown, bounded: AbortSignal, parent: AbortSignal | undefined): boolean {
  if (parent?.aborted) return false;
  if (bounded.aborted) return true;
  const e = webNetworkError(error);
  return e.code === "web.timeout";
}

export interface HttpRequestSpecOptions {
  accounts?: TestAccounts;
  deps: WebDependencies;
  program: WebProgram | undefined;
}

/** Corps de l'outil `http_request` : résultat sérialisé en JSON pour le modèle. */
export async function runHttpRequest(
  raw: unknown,
  signal: AbortSignal | undefined,
  { deps, program, accounts }: HttpRequestSpecOptions,
): Promise<string> {
  const initial = z.object(HTTP_REQUEST_INPUT).strict().parse(raw);
  if (!accounts && (initial.session !== undefined || JSON.stringify(initial).includes("{{compte:")))
    throw new CodedError("account.invalid");
  const prepared = z
    .object(HTTP_REQUEST_INPUT)
    .strict()
    .safeParse(accounts ? { ...initial, ...accounts.prepareHttp(initial) } : initial);
  if (!prepared.success) throw new CodedError("web.invalidRequest");
  const args = prepared.data;
  const sheet = program?.sheet();
  if (!program || (!sheet && (program.profile?.() ?? "bug-bounty") === "bug-bounty"))
    throw new CodedError("program.required");

  if (args.body !== undefined && (args.method === "GET" || args.method === "HEAD"))
    throw new CodedError("web.invalidRequest");
  const url = webUrl(args.url);
  const host = hostOfTarget(url.hostname);
  if (host === null) throw new CodedError("web.invalidUrl");

  // En-têtes : validés, hors liste interdite ; le User-Agent fourni est complété du suffixe de la
  // fiche, qui n'est jamais retirable.
  const headers: Record<string, string> = {};
  let provided: string | undefined;
  for (const [name, value] of Object.entries(args.headers ?? {})) {
    const key = name.toLowerCase();
    if (!HEADER_NAME.test(name) || /[\r\n\0]/.test(value))
      throw new CodedError("web.invalidRequest");
    if (key === "user-agent") provided = stripControl(value).trim();
    else if (!FORBIDDEN_HEADERS.has(key)) headers[key] = value;
  }
  const suffix = sheet?.userAgentSuffix?.value.trim();
  const userAgent = [provided || DEFAULT_USER_AGENT, suffix].filter(Boolean).join(" ");

  // Rythme : attente annulable bornée, puis `program.paced`.
  const pace = program.pace(sheet);
  const sleep = program.sleep ?? sleepAbortable;
  let waited = 0;
  const checkEngagement = () => {
    if (!program.engagement) return;
    let view: ReturnType<EngagementProvider>;
    try {
      view = program.engagement();
    } catch {
      throw new CodedError("engagement.halted", { tool: "http_request" });
    }
    if (view.halted) throw new CodedError("engagement.halted", { tool: "http_request" });
    const approved = view.status.state === "approved" ? view.status.applied : undefined;
    if (approved && hostInLists(approved.outOfScope.value, [], host))
      throw new CodedError("engagement.out_of_scope", { tool: "http_request", host });
  };
  checkEngagement();
  const beforeRequest = async (_url: URL, addresses: string[]) => {
    pace?.bind?.(host, addresses);
    if (pace) {
      for (;;) {
        signal?.throwIfAborted();
        checkEngagement();
        const decision = pace.acquire(host);
        if (decision.action === "send") break;
        if (decision.action === "halted")
          throw new CodedError("program.halted", {
            host: (pace.members?.(host) ?? [host]).join(", "),
          });
        if (waited + decision.ms > MAX_PACE_WAIT_MS)
          throw new CodedError(
            pace.status(host).suspected ? "pace.edgeBanSuspected" : "program.paced",
            { host: (pace.members?.(host) ?? [host]).join(", "), retryAfterMs: decision.ms },
          );
        await sleep(decision.ms, signal);
        waited += decision.ms;
      }
    }
    checkEngagement();
  };

  const bounded = AbortSignal.any(signal ? [signal] : []);
  let transportStarted = false;
  const started = Date.now();
  let response: Awaited<ReturnType<typeof requestRaw>>;
  try {
    response = await requestRaw(
      url.href,
      {
        method: args.method,
        signal: bounded,
        headers,
        userAgent,
        beforeRequest,
        timeoutMs: REQUEST_TIMEOUT_MS,
        onTransport: () => {
          transportStarted = true;
        },
        ...(args.body !== undefined && { body: args.body }),
      },
      deps,
    );
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (
      error instanceof CodedError &&
      ["program.halted", "program.paced", "pace.edgeBanSuspected"].includes(error.code)
    )
      throw error;
    if (transportStarted && isTimeout(error, bounded, signal)) pace?.report(host, "timeout");
    else if (transportStarted) {
      const cause = error as { code?: string; cause?: { code?: string } };
      if (["ECONNRESET", "UND_ERR_SOCKET"].includes(cause.code ?? cause.cause?.code ?? ""))
        pace?.report(host, "disconnect");
    }
    if (pace?.status(host).halted)
      throw new CodedError("program.halted", { host: (pace.members?.(host) ?? [host]).join(", ") });
    if (pace?.status(host).suspected)
      throw new CodedError("pace.edgeBanSuspected", {
        host: (pace.members?.(host) ?? [host]).join(", "),
        retryAfterMs: 300_000,
      });
    if (error instanceof CodedError) throw error;
    throw webNetworkError(error, bounded.aborted);
  }
  const durationMs = Date.now() - started;
  accounts?.receiveCookies(
    args.session,
    response.url,
    response.setCookies ?? (response.headers["set-cookie"] ? [response.headers["set-cookie"]] : []),
  );
  const text = response.body.toString("utf8");
  pace?.report(host, paceOutcome(response.status, response.headers, text));

  const cleaned = stripControl(text);
  const minified =
    /(?:javascript|json)/i.test(response.headers["content-type"] ?? "") &&
    cleaned.split("\n").some((line) => line.length > 2000);
  let saved: { bodyFile?: string | undefined; splitFile?: string | undefined; note?: string } = {};
  if (response.body.length > 64 * 1024 || minified) {
    const capture = createOutputCapture(program.outputRoot?.(), {
      prefix: "redwidow-http-",
      files: { stdout: "body.txt", stderr: "body.split.txt" },
      keep: true,
    });
    capture.write("stdout", text);
    if (minified || cleaned.split("\n").some((line) => line.length > 2000)) {
      let column = 0;
      const split = cleaned.replace(/[^\n]|\n/g, (char) => {
        if (char === "\n") {
          column = 0;
          return char;
        }
        column++;
        if (column >= 200 && (/[;},]/.test(char) || column >= 2000)) {
          column = 0;
          return `${char}\n`;
        }
        return char;
      });
      capture.write("stderr", split);
    }
    const summary = capture.finish();
    saved = {
      bodyFile: summary.stdout.file,
      ...(summary.stderr.bytes > 0 && { splitFile: summary.stderr.file }),
      note: summary.stdout.file
        ? `sortie complète : ${summary.stdout.file}${response.truncated || summary.stdout.capped ? " (limitée à 32 Mio)" : ""} ; à relire avec read_output (tranche ou recherche)${summary.stderr.file && summary.stderr.bytes > 0 ? ` ; version à lignes courtes : ${summary.stderr.file}` : ""}`
        : "Sortie complète non sauvegardée : aucun dossier outputs utilisable.",
    };
  }
  const excerpt =
    saved.bodyFile && Buffer.byteLength(cleaned) > 64 * 1024
      ? `${Buffer.from(cleaned).subarray(0, 24000).toString("utf8")}\n[… corps omis …]\n${Buffer.from(cleaned).subarray(-24000).toString("utf8")}`
      : cleaned;
  const capped = capOutput(excerpt);
  const result = {
    url: response.url,
    status: response.status,
    bytes: response.body.length,
    headers: Object.fromEntries(
      Object.entries(response.headers).filter(([key]) => key.toLowerCase() !== "set-cookie"),
    ),
    body: capped.output,
    truncated: capped.truncated || response.truncated || excerpt !== cleaned,
    durationMs,
    ...(waited > 0 && { pacedMs: waited }),
    ...saved,
  };
  return JSON.stringify(result);
}
