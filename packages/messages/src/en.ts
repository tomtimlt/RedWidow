import type { Catalog, EventStrings, Messages } from "./catalog.js";

const text = (v: string | number | undefined): string => (v === undefined ? "?" : String(v));
const providerDiagnostic = (p: Record<string, string | number>, includeMessage: boolean): string =>
  `${p.provider === undefined ? "" : `\nProvider: ${text(p.provider)}`}${p.model === undefined ? "" : `\nModel: ${text(p.model)}`}${p.tokenSource === undefined ? "" : `\nCredential source: ${p.tokenSource === "indeterminate" ? "undetermined (OpenCode)" : text(p.tokenSource)}`}${p.sourceFile === undefined ? "" : `\nOpenCode cache searched: ${text(p.sourceFile)}`}${includeMessage && p.message !== undefined ? `\nMessage: ${text(p.message)}` : ""}`;

/** Paramètres techniques rendus dans la langue de l'interface. */
const PATH_FORMS: Readonly<Record<string, string>> = {
  unc: "network path (UNC)",
  device: "device path (\\\\?\\ or \\\\.\\)",
  ads: "alternate data stream (colon in name)",
  "drive-relative": "drive-relative path (C:file)",
  "trailing-dot-space": "name ending in a dot or space",
  "reserved-name": "reserved device name (CON, NUL, COM1…)",
  "env-var": "unexpanded environment variable (%VAR%)",
  "short-name": "unresolved 8.3 short name (~1)",
  unresolvable: "path cannot be resolved safely",
};
const HAZARDS: Readonly<Record<string, string>> = {
  substitution: "command substitution",
  expansion: "expansion not resolved statically",
  redirect: "redirection",
  assignment: "leading variable assignment",
  background: "background execution",
  indirection: "executes another command (bash -c, env, xargs, find -exec…)",
};
const OPERANDS: Readonly<Record<string, string>> = {
  container: "container",
  name: "name",
  image: "image",
  target: "target",
  since: "since",
};
const ARGUMENT_REASONS: Readonly<Record<string, string>> = {
  nul: "contains a NUL character",
  tooMany: "too many items (maximum 256)",
  tooLarge: "too large (maximum 32 KiB)",
  notStrings: "array of strings expected",
  notString: "string expected",
  program: "program must not be empty or start with '-'",
  delimiter: "forbidden character in mount",
  relative: "relative or non-absolute path",
  root: "filesystem root",
  socket: "Docker socket",
  missing: "directory not found",
  unsupported: "path cannot be analysed",
  sensitive: "sensitive path",
  notDirectory: "directory expected",
};
const IMAGE_REASONS: Readonly<Record<string, string>> = {
  missing: "no image provided: use --sandbox-image or user configuration",
  absent: "image not present locally; the engine never downloads images",
  noSleep: "image must provide sleep",
  init: "image must provide mkdir and chmod",
};
const SANDBOX_ARGUMENT_REASONS: Readonly<Record<string, string>> = {
  ...ARGUMENT_REASONS,
  empty: "empty",
  notAbsolute: "absolute path expected",
  outside: "outside /work or contains '..'",
  range: "outside allowed bounds",
  format: "unsupported format",
  required: "--sandbox option required",
};
const TAR_REASONS: Readonly<Record<string, string>> = {
  symlink: "symbolic link",
  hardlink: "hard link",
  special: "unsupported entry type (device, FIFO…)",
  traversal: "path outside root (..)",
  absolute: "absolute path",
  name: "invalid entry name",
  nameTooLong: "entry name too long",
  winName: "reserved Windows name or data stream",
  tooLarge: "size exceeds limit",
  tooManyEntries: "too many entries",
  pax: "unsupported pax header",
  malformed: "malformed archive",
  checksum: "invalid checksum",
  truncated: "truncated archive",
  multiRoot: "multiple roots",
  duplicate: "duplicate entry",
  conflict: "a file is used as a parent directory",
  destExists: "destination already exists",
  destDenied: "destination outside workspace",
  sensitive: "sensitive path",
  notRegular: "neither a regular file nor a directory",
};

/** Catalogue anglais complet, vérifié contre `REASON_CODES`. */
export const reasons: Catalog = {
  "account.invalid": () => "Invalid test account: check the label, host and required fields.",
  "integration.invalidConfig": () => "Invalid local MCP configuration.",
  "integration.invalidResponse": () =>
    "Local MCP response rejected: invalid origin, size or format.",
  "integration.unavailable": () =>
    "Local MCP service unavailable. Check its state before retrying an action.",
  "integration.timeout": () =>
    "MCP timed out; an action may still be running. Check its state before retrying.",
  "burp.invalidConfig": () =>
    "Invalid Burp MCP configuration: local port and SSE or HTTP transport required.",
  "burp.invalidResponse": () => "Burp MCP response rejected: invalid origin, format or size.",
  "burp.unavailable": () =>
    "Burp MCP connection failed or was interrupted. Check Burp and its local MCP extension. An action may still be running; check its state before retrying.",
  "burp.timeout": () =>
    "Burp MCP timed out. An action may still be running; check its state in Burp before retrying.",
  "opencode.httpFailed": (p) =>
    `OpenCode request failed: ${text(p.operation)} (HTTP ${text(p.status)})`,
  "kali.taskRequired": () =>
    "Full-port scan not started: use mcp__kali__task_start with nmap argv, then task_status. Synchronous scans are not tracked by task_list and may keep running after an MCP timeout.",
  "task.invalidResponse": () => "invalid task response; check existing tasks before starting again",
  "output.invalidPath": () =>
    "output path refused: relative to the outputs folder, no '..', no outgoing link",
  "output.notFound": () => "output file not found or not a regular file in the outputs folder",
  "output.patternInvalid": (p) => `search pattern refused (${text(p.reason)})`,
  "policy.rule": (p) => `rule #${text(p.index)} ${text(p.decision)} ${text(p.target)}`,
  "policy.rule.custom": (p) => text(p.text),
  "policy.default": (p) => `no rule for tool ${text(p.tool)}`,
  "bash.unparseable": (_p, c) => `unparseable command: ${c.cause ?? "?"}`,
  "bash.empty": () => "empty command",
  "bash.missingCommand": () => "missing command",
  "bash.noRule": (p) => `no rule for "${text(p.command)}"`,
  "process.commandTooLong": (p) =>
    `command line too long for the system (${text(p.length)} characters)`,
  "sandbox.tampered": (p) =>
    `sandbox tampered with (${text(p.field)}): execution denied, never remembered`,
  "sandbox.interpreter": (p) =>
    `interpreter or wrapper in the sandbox (${text(p.program)}): the actual command cannot be verified, approval required`,
  "sandbox.tarRejected": (p) =>
    `tar archive rejected (${TAR_REASONS[text(p.reason)] ?? text(p.reason)})${p.entry === undefined ? "" : `: ${text(p.entry)}`}, nothing written`,
  "sandbox.unavailable": () => "sandbox unavailable",
  "sandbox.networkUnsafe": (p) =>
    p.reason === "adapterServer"
      ? "bridge network refused: adapter local server reachable from the container"
      : `bridge network refused: Docker API exposed on 127.0.0.1:${text(p.port)}`,
  "sandbox.execTimeout": (p) =>
    `timeout of ${text(p.seconds)} s exceeded: sandbox ${p.restarted === 1 ? "restarted" : "out of service"}. Partial output:\n${text(p.output)}`,
  "sandbox.execAborted": (p) =>
    `execution cancelled: sandbox ${p.restarted === 1 ? "restarted" : "out of service"}. Partial output:\n${text(p.output)}`,
  "sandbox.unknownContainer": () => "container not in the sandbox registry: denied",
  "policy.invalid.commandWildcard": (p) =>
    `invalid policy: rules[${text(p.index)}].command, "*" must be a whole token (no partial wildcard)`,
  "docker.hostAccess": (p) => `container with host access (${text(p.flag)}): do it by hand`,
  "docker.invalidArgument": (p) =>
    `invalid argument (${text(p.field)}): ${ARGUMENT_REASONS[text(p.reason)] ?? text(p.reason)}`,
  "docker.invalidBinary": (p) =>
    `invalid docker binary: "${text(p.binary)}" (bare name or absolute path expected)`,
  "binary.shimUnsupported": (p) =>
    `the ${text(p.shim)} script (.cmd/.bat shim) is never run: pass the absolute path of the ${text(p.binary)} .exe`,
  "docker.unexpectedOutput": (p) =>
    `unexpected docker ${text(p.command)} output${p.line === undefined ? "" : ` (line ${text(p.line)})`}: docker only, podman is not supported`,
  "project.notFound": (p) => `container not found: ${text(p.name)}`,
  "project.notExegol": (p) => `not an Exegol container: ${text(p.name)}`,
  "project.notRunning": (p) => `container not running: ${text(p.name)}`,
  "project.noWorkspace": (p) => `container without /workspace mount: ${text(p.name)}`,
  "finding.busy": () => "Project findings are busy. Retry after the current operation completes.",
  "web.invalidUrl": () => "Web tools require a public HTTP(S) URL without credentials.",
  "web.unavailable": (p) =>
    `The web request failed${p.status ? ` (HTTP ${p.status})` : ""}. Retry or check the connection.`,
  "web.timeout": (p) => `The web request exceeded ${text(p.seconds)} seconds.`,
  "web.dnsFailed": (p) =>
    `Web DNS resolution failed (${text(p.code)}). Check the network or proxy.`,
  "web.tlsFailed": (p) =>
    `HTTPS certificate verification failed (${text(p.code)}). Check trusted certificates and the proxy.`,
  "web.connectionFailed": (p) =>
    `Web connection failed (${text(p.code)}). Check the network or proxy.`,
  "web.rateLimited": () => "The web service is rate limited (HTTP 429). Retry later.",
  "web.tooLarge": () => "The page exceeds the 1 MiB read limit.",
  "web.unsupportedType": () => "This web content type is not supported.",
  "web.reference_source": (p) => `read allowed: reference source (${text(p.host)}), HTTPS only`,
  "web.query_sensitive": (p) =>
    `${text(p.tool)}: the query or URL could leak to a third party (finding: ${text(p.finding)}; secret, masked value or private address), approval required on every call`,
  "web.redirectOffList": (p) =>
    `redirect to ${text(p.host)}, outside the reference sources: read stopped; call read_url on the target to submit it for approval`,
  "research.techUnsearched": (p) =>
    `${text(p.tech)}${p.version === undefined ? "" : ` ${text(p.version)}`} identified without a web search: look up the component and its version before concluding`,
  "research.repeatedError": (p) =>
    `same error ${text(p.count)} times (${text(p.tool)}): search the component's error message before retrying`,
  "research.blocked": (p) =>
    `${text(p.count)} 403 or WAF refusals: search documented bypasses for the component (no target identifier in the query)`,
  "research.noSearch": () => "no web search in this run although web tools are exposed",
  "mission.noContainer": () => "No attached container: shell tools unavailable.",
  "mission.sourceUnknown": () =>
    "unknown source: cite the tool call or a file produced in this run",
  "coverage.testRefUnknown": (p) =>
    `unknown test reference in this run: ${text(p.id)} is not an audit.test event`,
  "coverage.testRefRequired": (p) =>
    `cell "${text(p.surface)}" in state ${text(p.state)}: at least one testRefs entry (audit.test event of the run) is required`,
  "coverage.singleProbe": (p) =>
    `${text(p.count)} cell(s): only one probe: specify the variants tried or keep untested`,
  "coverage.untested": (p) =>
    `${text(p.count)} coverage cell(s) still untested (${text(p.examples)}): test them, or mark them blocked / prerequisite with a justification, before concluding`,
  "supervision.checkpoint": (p) =>
    `${text(p.calls)} tool calls since the last decision: call record_decision (objective, exit criterion, next action) before continuing`,
  "web.relayRefused": () =>
    "Third-party relay refused for a target of an approved program: use exec or http_request.",
  "web.relayDiscouraged": () =>
    "Third-party relays are discouraged for targets: use exec or http_request to keep traffic direct.",
  "web.targetRead": () =>
    "read_url removes JavaScript, comments and hidden fields: to test the target, use the container (exec) or http_request",
  "web.invalidRequest": () => "invalid http_request (incompatible method, headers or body)",
  "web.searchFailed": () => "The search service returned no usable response.",
  "kali.nmapUnavailable": () =>
    "Nmap cannot execute in this container. Check its Linux capabilities and Docker restrictions.",
  "finding.notFound": () => "Finding not found in the active project.",
  "finding.invalidLinks": () => "Invalid finding links: unknown reference or causal cycle.",
  "finding.parentUnknown": (p) =>
    `unknown finding parent: ${text(p.ids)}; re-read ids with list_notes (an old note may have been evicted) and retry with existing ids.`,
  "finding.pathNotSubset": (p) =>
    `pathFrom must be a subset of the finding's from parents: ${text(p.ids)} is not one; re-read list_notes.`,
  "finding.invalidInput": (p) => `invalid input for ${text(p.field)}: fix this field and retry.`,
  "finding.labelInvalid": (p) =>
    `invalid finding label: use a title of 1 to ${text(p.max)} characters; keep details in the results file and retry note with a short title.`,
  "project.invalid": () => "invalid project: unreadable or incomplete project.json",
  "program.unreadable": (p) =>
    p.part === "sheet"
      ? "unreadable program sheet: approval required on every network call to a known host"
      : p.part === "approval"
        ? "program sheet: unreadable approval, sheet not applied"
        : "program sheet: unreadable draft, sheet not applied",
  "program.invalid": (p) =>
    `invalid program sheet${p.field ? ` (field: ${text(p.field)})` : ""}: expected host patterns, URL, date, suffix and pace`,
  "program.absent": () => "no program sheet to handle for this project",
  "program.out_of_scope": (p) =>
    `${text(p.tool)}: host outside the program scope (${text(p.host)}), approval required; a session approval only covers that host`,
  "program.host_unresolved": (p) =>
    `${text(p.tool)}: host cannot be determined (variable, list, substitution or missing target), approval required on every call`,
  "program.flag_missing": (p) =>
    `${text(p.binary)}: flag expected by the program sheet is missing or incompatible (${text(p.flag)}), approval required; a session approval only covers that binary`,
  "program.in_scope": (p) =>
    `${text(p.tool)}: host inside the approved program scope (${text(p.host)})`,
  "program.digestRequired": () =>
    "hash required: re-read 'program show', then run 'program approve --digest <hash>'",
  "program.digestMismatch": (p) =>
    `the current draft changed (hash ${text(p.actual)}, expected ${text(p.expected)}): re-read 'program show' before approving`,
  "program.required": () =>
    "The Bug bounty profile requires an approved program sheet for the active project ('program show', then 'program approve')",
  "pace.edgeBanSuspected": (p) =>
    `Suspected edge ban: stop every request to ${p.host} for at least five minutes. Switch to a passive source or another network group.`,
  "program.paced": (p) =>
    `program pace: the request to ${text(p.host)} must wait ${text(p.retryAfterMs)} ms, beyond the bounded wait; retry later`,
  "program.halted": (p) =>
    `host ${text(p.host)} halted by the pace controller (repeated throttling signals): a human resumes it with 'program resume ${text(p.host)}'`,
  "engagement.unreadable": (p) =>
    p.part === "approval"
      ? "engagement sheet: unreadable approval, sheet not applied"
      : p.part === "halt"
        ? "emergency halt: unreadable file, halt treated as active"
        : "engagement sheet: unreadable draft, sheet not applied",
  "engagement.invalid": (p) =>
    `invalid engagement sheet${p.field ? ` (field: ${text(p.field)})` : ""}: expected authorization, window, scope, infrastructure distinct from scope, exclusions, rules, white team and OSINT policy, each cited`,
  "engagement.required": () => "The Red Team profile requires an approved engagement sheet.",
  "engagement.absent": () => "no engagement sheet to handle for this project",
  "engagement.digestRequired": () =>
    "hash required: re-read 'engagement show', then run 'engagement approve --digest <hash>'",
  "engagement.digestMismatch": (p) =>
    `the current draft changed (hash ${text(p.actual)}, expected ${text(p.expected)}): re-read 'engagement show' before approving`,
  "engagement.halted": () =>
    "emergency halt active for this project: a human resumes it with 'engagement resume'",
  "engagement.out_of_scope": (p) =>
    `${text(p.tool)}: host outside the engagement scope and infrastructure (${text(p.host)}), approval required; a session approval only covers that host`,
  "engagement.infrastructure": (p) =>
    `${text(p.tool)}: host in the declared engagement infrastructure (${text(p.host)}), allowed and logged`,
  "campaign.unreadable": (p) =>
    p.part === "approval"
      ? "campaign plan: unreadable approval, plan not applied"
      : p.part === "steps"
        ? "campaign plan: unreadable progress, no step considered executed"
        : p.part === "teardown"
          ? "teardown: unreadable progress, no item considered done"
          : "campaign plan: unreadable draft, plan not applied",
  "campaign.invalid": (p) =>
    `invalid campaign plan${p.field ? ` (field: ${text(p.field)})` : ""}: expected a cited threat summary, objectives, ordered steps (unique ids, optional TA00xx tactic and Txxxx technique, existing objective) and a teardown list`,
  "campaign.absent": () => "no campaign plan to handle for this project",
  "campaign.digestRequired": () =>
    "hash required: re-read 'campaign show', then run 'campaign approve --digest <hash>'",
  "campaign.digestMismatch": (p) =>
    `the current draft changed (hash ${text(p.actual)}, expected ${text(p.expected)}): re-read 'campaign show' before approving`,
  "campaign.notApproved": (p) =>
    `no approved campaign plan for this project (state: ${text(p.state)}): a human approves it with 'campaign approve --digest'`,
  "campaign.stepUnknown": (p) =>
    `step ${text(p.stepId)} is not in the approved campaign plan: a step outside the plan cannot be recorded`,
  "campaign.evidenceRequired": (p) =>
    `step ${text(p.stepId)}: a success or partial result requires at least one evidence reference (evidenceIds)`,
  "campaign.evidenceUnknown": (p) => `unknown evidence reference in this run: ${text(p.id)}`,
  "teardown.itemUnknown": (p) =>
    `teardown item ${text(p.itemId)} is not in the approved campaign plan list`,
  "teardown.closeBlocked": (p) =>
    `closure blocked: ${text(p.count)} teardown items remaining (artifacts, accounts, infrastructure); tick them with record_teardown and a proof`,
  "project.workspaceNotMounted": (p) =>
    `Container ${text(p.container)} shares ${text(p.mounted)}, which does not contain project ${text(p.project)}. The agent and container would not see the same files.`,
  "project.absent": () => "no active project",
  "project.readFailed": () => "could not read the active project this turn",
  "cours.absent": () => "no course installed (course folder missing)",
  "exegol.containerDenied": (p) =>
    p.unlinked
      ? `${text(p.name)} is not linked to the project: an @ mention is not enough; link it in the cockpit.`
      : `container not allowed for this message: ${text(p.name)} (choose a linked container, named with @ or designated by #)`,
  "kali.unavailable": (p) => {
    const name = text(p.name);
    if (p.reason === "unsupportedImage")
      return `Cannot prepare ${name}: a Kali image with APT is required to install the missing server`;
    if (p.stage === "installing")
      return `Kali server installation failed in ${name}: see RedWidow output`;
    if (p.stage === "checking")
      return `Kali prerequisite check failed in ${name}: see RedWidow output`;
    return `Kali server unavailable in the container: ${name}`;
  },
  "shell.unanalyzable": (p) =>
    `shell cannot be analysed safely (${text(p.tool)}): never auto-approved nor remembered`,
  "sdk.unexpectedTool": (p) =>
    `unexpected shell tool announced by the SDK (${text(p.tool)}): run stopped`,
  "path.sensitive": (p) => `sensitive path: ${text(p.path)}`,
  "path.outside": (p) => `path outside the workspace: ${text(p.path)}`,
  "path.unsupported": (p) =>
    `path cannot be analysed safely, denied (${PATH_FORMS[text(p.form)] ?? text(p.form)}): ${text(p.path)}`,
  "approval.noAsker": (_p, c) => `${c.cause ?? "?"} (no interactive approver)`,
  "approval.interrupted": (_p, c) => `approval interrupted: ${c.cause ?? "?"}`,
  "approval.timeout": (p, c) => `no answer within ${text(p.seconds)} s: denied (${c.cause ?? "?"})`,
  "approval.remembered": (_p, c) => `allowed for the session (${c.cause ?? "?"})`,
  "approval.bypassed": (_p, c) => `auto-approved by the bypass (${c.cause ?? "?"})`,
  "approval.override": (_p, c) =>
    `refusal overridden by the bypass, under the user's responsibility (${c.cause ?? "?"})`,
  "bypass.enabled": () => "approval bypass enabled",
  "bypass.disabled": () => "approval bypass disabled",
  "bypass.expired": () => "approval bypass expired",
  "auth.missingApiKey": () => "--auth api-key requires ANTHROPIC_API_KEY, which is not set",
  "budget.exceeded": (p) => `spending limit exceeded: $${text(p.spent)} spent of $${text(p.limit)}`,
  "opencode.noModel": () =>
    'no model: pass --model provider/model (or set "model" in the OpenCode configuration)',
  "opencode.invalidVariant": () =>
    "reasoning variant unavailable for the selected OpenCode model: select Auto or refresh the catalog",
  "opencode.unsupportedEffort": () =>
    "Claude effort levels are not supported by OpenCode: select a catalog variant",
  "extension.binaryMismatch": () =>
    "claude binary missing or tampered with (SHA-256 mismatch): denied",
  "ipc.invalidMessage": (p) => `invalid engine message (${text(p.field)}): ignored`,
  "ipc.unsupportedVersion": (p) =>
    `unsupported protocol version (${text(p.version)}, expected ${text(p.known)})`,
  "ipc.startTimeout": (p) => `engine did not start within ${text(p.seconds)} s`,
  "ipc.engineExited": (p) =>
    `engine exited (${p.signal === undefined ? `code ${text(p.code)}` : `signal ${text(p.signal)}`})`,
  "shell.unclosedQuote": (p) => `unclosed quote ${text(p.quote)}`,
  "shell.trailingBackslash": () => "trailing backslash",
  "server.originMissing": () =>
    "REDWIDOW_PUBLIC_ORIGIN is required (e.g. https://hunt.example.com): startup refused",
  "server.originInvalid": () =>
    "REDWIDOW_PUBLIC_ORIGIN must be a valid http(s) origin (e.g. https://hunt.example.com)",
  "server.passwordHashMissing": () =>
    "no password configured: set REDWIDOW_PASSWORD_HASH or run `redwidow-server set-password`",
  "server.passwordHashInvalid": () =>
    "the password hash is invalid: regenerate it with `redwidow-server set-password`",
  "server.passwordTooShort": (p) => `password too short: at least ${text(p.min)} characters`,
  "server.passwordMismatch": () => "the two password entries differ",
  "server.passwordNeedsStdin": () =>
    "no interactive terminal: provide the password on standard input with --stdin",
  "server.secretKeyMissing": () =>
    "REDWIDOW_SECRET_KEY is required (at least 32 characters): startup refused",
  "server.secretKeyTooShort": (p) =>
    `REDWIDOW_SECRET_KEY is too short: at least ${text(p.min)} characters`,
  "server.secretKeyWrong": () =>
    "REDWIDOW_SECRET_KEY does not match the existing secrets vault: startup refused",
  "server.secretsCorrupt": () => "the secrets vault file is unreadable or invalid",
  "server.secretEntryInvalid": () =>
    "a secrets vault entry has been tampered with (authentication failed)",
  "server.secretNameInvalid": () => "invalid or reserved secret name",
  "auth.required": () => "authentication required",
  "auth.invalidCredentials": () => "invalid credentials",
  "auth.rateLimited": (p) => `too many attempts: retry in ${text(p.seconds)} s`,
  "auth.originDenied": () => "origin denied",
  "docker.unavailable": () => "Docker daemon unreachable",
  "terminal.invalidContainer": () => "invalid container name or id",
  "terminal.notManaged": () => "container not managed by RedWidow: terminal denied",
  "terminal.notRunning": () => "the container is not running",
  "terminal.limit": () => "too many open terminals",
  "terminal.inputTooLarge": () => "input too large for the terminal",
  "terminal.failed": () => "terminal failure",
  "container.invalidName": () => "invalid container name",
  "container.exists": () => "a container already has this name",
  "container.failed": () => "container operation failed",
  "container.folderExists": () =>
    "a shared folder already has this name: choose another container name",
  "project.noContainer": () =>
    "create a container first in Containers: a project lives in a container",
  "project.unlinked": () => "project to link: choose the container to move it to before using it",
  "project.containerUnknown": () => "unknown container, or one without a shared folder",
  "project.moveFailed": () => "moving the project failed; nothing was deleted",
  "project.destExists": () => "the destination folder already exists; nothing was overwritten",
  "exegol.notInstalled": () => "Exegol is not installed in this image",
  "exegol.createFailed": (p) =>
    `creating the Exegol container failed${p.exitCode === undefined ? "" : ` (code ${text(p.exitCode)})`}${p.output === undefined || p.output === "" ? ": Exegol printed nothing" : `. Exegol output: ${text(p.output)}`}`,
  "exegol.vpnMissing": () => "choose a VPN configuration first",
  "exegol.needsNat": () => "the VPN and the web desktop require the NAT network",
  "exegol.folderMissing": () => "choose the shared folder first",
  "cockpit.busy": (p) =>
    `An operation is already running: ${text(p.stage)} (for ${text(p.minutes)} min). Wait for it or cancel it.`,
  "cockpit.invalidMessage": (p) =>
    p.field === undefined || p.field === ""
      ? "invalid cockpit request: it was rejected"
      : `invalid cockpit request: the field "${text(p.field)}" was rejected`,
  "exegol.stalled": (p) =>
    `Exegol is waiting for an interactive answer (subscription, update, image choice…) and printed nothing more: the operation was stopped. Run "exegol start" in a server terminal to answer the prompt, then retry.${p.output === undefined || p.output === "" ? "" : ` Last output lines: ${text(p.output)}`}`,
  "image.busy": () =>
    "an image installation is already running: wait for it to finish or cancel it",
  "image.invalidTag": () =>
    'invalid image tag (lowercase letters, digits, ".", "_" or "-", at most 64 characters)',
  "image.rateLimited": () =>
    "Docker Hub is rate limiting downloads (error 429): wait a few minutes, or sign the Docker daemon in to a Docker Hub account, then retry",
  "image.notFound": () => "image not found on the registry (unknown tag or access denied)",
  "image.inUse": () => "the image is used by a container: remove it before rebuilding",
  "exegol.eulaRequired": () =>
    'accept the Exegol license agreement first ("Accept the agreement" button)',
  "exegol.eulaFailed": () => "recording the Exegol license acceptance failed",
  "vpn.invalid": () => "invalid VPN configuration (a plain-text .ovpn file is expected)",
  "folder.none": () => "no folder to share: create a project first",
  "folder.invalid": () => "this folder cannot be shared",
  "folder.name": () =>
    "invalid folder name (letters, digits, dot, dash or underscore; 64 characters at most, no leading dot)",
  "import.tooLarge": () => "this file is too large for a sheet",
  "import.badFile": () => "unreadable file (UTF-8 text expected)",
  "auth.badRequest": () => "invalid request",
  "hostui.uploadForbidden": () => "no upload dialog is waiting for this file",
  "hostui.uploadTooLarge": (p) => `file too large (maximum ${text(p.max)} bytes)`,
  "hostui.uploadBadType": () => "file type not accepted",
  "hostui.downloadGone": () => "download not found, already done or expired",
  "fs.noProject": () => "no usable active project (folder missing or outside the containers root)",
  "fs.invalidPath": () => "invalid path",
  "fs.notFound": () => "file or folder not found",
  "fs.exists": () => "a file or folder already has this name",
  "fs.symlink": () => "symbolic link refused: never followed",
  "fs.protected": () => "protected location (.git, node_modules)",
  "fs.notFile": () => "not a file",
  "fs.notDir": () => "not a folder",
  "fs.notText": () => "binary file: cannot be read as text",
  "fs.tooLarge": (p) => `file too large (maximum ${text(p.max)} bytes)`,
  "fs.badType": () => "file type not accepted",
  "fs.empty": () => "empty content",
  "fs.failed": () => "file operation failed",
  "fs.permission": () =>
    "insufficient permissions: these files are probably owned by root (created by the container)",
  "fs.rootOwned": (p) =>
    p.container === undefined
      ? "Files created by the container (root): change them from its terminal"
      : `Files created by the container (root): start the container ${text(p.container)}, or delete them from its terminal`,
  "fs.rootRemoveFailed": (p) =>
    p.code === undefined
      ? "deleting as root in the container failed"
      : `deleting as root in the container failed (code ${text(p.code)})`,

  "error.unknown": (p) => (p.message === undefined ? "unknown error" : text(p.message)),

  "bash.hazard": (p) =>
    `cannot be auto-approved: ${text(p.hazards)
      .split(",")
      .map((h) => HAZARDS[h] ?? h)
      .join(", ")}`,
  "guard.unrouted": (p) =>
    `call not routed through the guard (canUseTool called without a PreToolUse decision: ${text(p.tool)}, ${text(p.toolUseId)})`,
  "auth.failed": () =>
    "authentication failed: run 'claude' then /login (or 'claude setup-token' and export CLAUDE_CODE_OAUTH_TOKEN), or set ANTHROPIC_API_KEY",
  "auth.orgNotAllowed": () =>
    "the signed-in account's organization is not allowed: sign in again with /login (allowed account) or set ANTHROPIC_API_KEY",
  "provider.authFailed": (p) =>
    `authentication rejected by provider ${text(p.provider)}: run 'opencode auth login' or pass its key with --pass-env <VARIABLE>${providerDiagnostic(p, true)}`,
  "provider.error": (p) =>
    `model provider error (${text(p.name)}): ${text(p.message)}${p.status === undefined ? "" : ` [HTTP ${text(p.status)}]`}${providerDiagnostic(p, false)}`,
  "opencode.unsafeConfig": (p) =>
    `OpenCode configuration is too permissive (${text(p.setting)}): RedWidow requires 'ask' or 'deny' for every tool`,
  "opencode.invalidModel": (p) =>
    `invalid model: '${text(p.value)}' (expected format: provider/model)`,
  "opencode.serverFailed": (p) => `OpenCode server failed to start: ${text(p.detail)}`,
  "opencode.serverTimeout": (p) => `OpenCode server did not respond within ${text(p.seconds)} s`,
  "opencode.sessionNotFound": (p) => `OpenCode session not found: ${text(p.id)}`,
  "opencode.pathUnknown": (p) =>
    `path for tool ${text(p.tool)} not found: denied because safeguards cannot be applied`,
  "opencode.replyFailed": (p) =>
    `OpenCode permission reply rejected by the server (HTTP ${text(p.status)}): session interrupted`,
  "policy.invalid.object": () => "invalid policy: object expected",
  "policy.invalid.default": (p) => `invalid policy: default '${text(p.value)}'`,
  "policy.invalid.rules": () => "invalid policy: rules must be an array",
  "policy.invalid.ruleObject": (p) => `invalid policy: rules[${text(p.index)}] object expected`,
  "policy.invalid.ruleField": (p) => `invalid policy: rules[${text(p.index)}].${text(p.field)}`,
  "policy.repo.untrusted": (p) =>
    `repository policy ignored (not trusted): ${text(p.path)} [sha256 ${text(p.digest)}]. After review: redwidow policy trust`,
  "policy.repo.changedBeforeTrust": (p) =>
    `repository policy changed before approval, nothing was trusted: ${text(p.path)}`,
  "policy.repo.modified": (p) =>
    `repository policy ignored (changed since approval): ${text(p.path)} [sha256 ${text(p.digest)}]. After review: redwidow policy trust`,
  "docker.failed": (p) =>
    `${text(p.binary)} ${text(p.command)} failed (code ${text(p.exitCode)}): ${p.stderr === undefined || p.stderr === "" ? "no details returned by Docker" : text(p.stderr)}`,
  "docker.pathNotShared": (p) =>
    `Docker Desktop does not share the folder ${p.path === undefined ? "requested" : text(p.path)}: add it (or its parent folder) in Docker Desktop, Settings > Resources > File sharing, then "Apply & restart" and try again.`,
  "docker.invalidOperand": (p) =>
    `invalid ${OPERANDS[text(p.label)] ?? text(p.label)}: '${text(p.value)}'`,
  "docker.invalidTail": (p) => `invalid tail: ${text(p.value)}`,
  "docker.invalidPort": (p) => `invalid port: '${text(p.value)}'`,
  "docker.invalidEnvKey": (p) => `invalid variable: '${text(p.key)}'`,
  "process.emptyArgv": () => "empty argv",
  "process.notFound": (p) => `binary not found: ${text(p.binary)}`,
  "sandbox.imageUnsupported": (p) =>
    `unusable sandbox image (${IMAGE_REASONS[text(p.reason)] ?? text(p.reason)})`,
  "sandbox.invalidArgument": (p) =>
    `invalid argument (${text(p.field)}): ${SANDBOX_ARGUMENT_REASONS[text(p.reason)] ?? text(p.reason)}`,
  "journal.invalidJson": (p) => `invalid JSON: ${text(p.message)}`,
  "event.notObject": () => "object expected",
  "event.unknownKind": (p) => `unknown kind: ${text(p.kind)}`,
  "event.invalidVersion": () => "invalid v",
  "event.unsupportedVersion": (p) =>
    `unsupported schema version ${text(p.version)} (known: ${text(p.known)})`,
  "event.missingField": (p) => `${text(p.field)} missing`,
  "event.invalidField": (p) => `invalid ${text(p.field)}`,
  legacy: (p) => text(p.text),
};

export const events: EventStrings = {
  run: "run",
  user: "user",
  thinking: "thinking",
  thinkingMasked: "thinking (hidden)",
  deniedBySdk: "denied by the SDK",
  retry: "retry",
  task: "task",
  rateLimit: "usage limit",
  rotated: "key rotation",
  paceAdjusted: "pace adjusted",
  paceHalted: "host halted",
  session: "session",
  tools: "tools",
  turns: "turns",
  journalTruncated: "journal truncated",
  lostEvents: "events lost",
  lines: "l.",
  authSubscription: "subscription",
  authApiKey: "API key",
  authCloud: "cloud provider",
  authUnknown: "unknown",
  authentication: "authentication",
  authenticating: "authenticating",
  approvalRequested: "approval requested",
  bypass: "bypass",
  programSheet: "program sheet",
  engagementSheet: "engagement sheet",
  engagementHalt: "emergency halt",
  campaignPlan: "campaign plan",
  campaignStep: "step",
  teardown: "teardown",
  turn: "turn",
  context: "context",
  sandbox: "sandbox",
  terminal: "terminal",
};

export const en: Messages = { reasons, events };
