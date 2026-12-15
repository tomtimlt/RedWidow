import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import {
  defaultConfigDir,
  ensureChatWorkspace,
  errorInfo,
  validateProjectFolder,
} from "@redwidow/core";
import type { Host } from "@redwidow/vscode/logic/host";
import { makeNonce } from "@redwidow/vscode/logic/html";
import { type RawData, WebSocket, WebSocketServer } from "ws";
import { AuthService } from "./auth.js";
import { ensureBoxesRoot } from "./boxes.js";
import { attachChat } from "./chat.js";
import { clientIp } from "./client-ip.js";
import { attachCockpit } from "./cockpit.js";
import { defaultEngine, defaultMediaDir, defaultPublicDir, type ServerConfig } from "./config.js";
import { DialogBroker } from "./dialogs.js";
import { ensureDataDir } from "./files.js";
import { createWebHost } from "./host.js";
import { ClientHub, type HubClient } from "./hub.js";
import { dataPaths } from "./json-store.js";
import { resolveMedia, sendFile } from "./media.js";
import { loginPage, notFoundPage, setupPage, shellPage, unavailablePage } from "./pages.js";
import { RateLimiter } from "./rate-limit.js";
import { ViewRegistry } from "./registry.js";
import { TaskManager } from "./tasks.js";
import { renderChat, renderCockpit, viewCsp } from "./view-html.js";
import { isView, type ViewName } from "./views.js";

const COOKIE = "rw_session";
const MAX_FORM_BYTES = 8 * 1024;
/** Plafond dur de ws ; la limite logique (`maxFrameBytes`) est vérifiée trame par trame. */
const HARD_FRAME_BYTES = 16 * 1024 * 1024;
const DEFAULT_FRAME_BYTES = 4 * 1024 * 1024;
const MAX_SOCKETS = 32;
const HEARTBEAT_MS = 30_000;

/** CSP des pages sans script (connexion, configuration). */
const PLAIN_CSP =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/** CSP de la coquille : un seul script (nonce), des cadres de la même origine, jamais cadrée elle-même. */
const shellCsp = (nonce: string): string =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "frame-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

export interface WebServer {
  /** Adresse d'écoute réelle. */
  url: string;
  port: number;
  host: Host;
  registry: ViewRegistry;
  hub: ClientHub;
  broker: DialogBroker;
  auth: AuthService;
  /** Jeton de configuration, tant qu'aucun mot de passe n'existe. */
  setupToken: string | undefined;
  /** Dossier de travail du chat (neutre `<données>/chat` ou `REDWIDOW_WORKSPACE`). */
  chatCwd: string;
  /** Tasks d'agent indépendantes du chat (ADR 0058) : une session d'agent par task. */
  tasks: TaskManager;
  /** Arrête la session du chat après un changement de projet actif ; `false` si aucune. */
  restartChatForProject(): boolean;
  close(): Promise<void>;
}

interface Socket extends HubClient {
  readonly ws: WebSocket;
  readonly session: string;
}

// « same-origin » et non « no-referrer » : avec ce dernier, Chrome envoie `Origin: null` sur les formulaires.
const securityHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  ...extra,
});

function parseCookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** `Origin` doit désigner le même hôte que la requête. Absent : accepté seulement si `allowMissing`. */
function sameOrigin(req: IncomingMessage, allowMissing: boolean): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return allowMissing;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readForm(req: IncomingMessage): Promise<URLSearchParams | "too-large" | "bad-type"> {
  if (!(req.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded"))
    return "bad-type";
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_FORM_BYTES) return "too-large";
    chunks.push(chunk as Buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

/** Démarre le serveur HTTP + WebSocket. Seul le chat est branché sur la logique métier à ce stade. */
export async function startWebServer(config: ServerConfig): Promise<WebServer> {
  const log =
    config.log ?? ((line: string) => process.stderr.write(`${new Date().toISOString()} ${line}\n`));
  const note = config.stderr ?? ((text: string) => void process.stderr.write(text));
  const mediaDir = config.mediaDir ?? defaultMediaDir();
  const publicDir = config.publicDir ?? defaultPublicDir();
  const maxFrame = config.maxFrameBytes ?? DEFAULT_FRAME_BYTES;
  const limiter = new RateLimiter(
    config.rateLimit?.max ?? 10,
    config.rateLimit?.windowMs ?? 60_000,
  );

  ensureDataDir(config.dataDir);
  // Dossier de travail du chat : `REDWIDOW_WORKSPACE` s'il est défini, sinon le dossier neutre.
  const chatCwd =
    config.workspaceDir === undefined
      ? await ensureChatWorkspace(config.dataDir)
      : await validateProjectFolder(config.workspaceDir);
  const { auth, setupToken } = AuthService.open(dataPaths(config.dataDir).auth);
  const hub = new ClientHub();
  const broker = new DialogBroker(hub, config.dialogTimeoutMs);
  const host = createWebHost({
    dataDir: config.dataDir,
    hub,
    broker,
    secretKey: config.secretKey,
    workspaceDir: chatCwd,
    ...(config.dialogTimeoutMs === undefined ? {} : { dialogTimeoutMs: config.dialogTimeoutMs }),
  });
  const registry = new ViewRegistry();
  const chat = attachChat({ config, cwd: chatCwd, host, hub, registry, log });
  attachCockpit({
    config,
    host,
    registry,
    boxesRoot: await ensureBoxesRoot(config.dataDir),
    chat,
    log,
  });
  // Tasks d'agent (ADR 0058) : balayage de `<données>/tasks`, une session d'agent par task active.
  // Pas encore de vue ni de message WebSocket : le lot produit suivant les branchera.
  const tasks = new TaskManager({
    dataDir: config.dataDir,
    configDir: config.cockpit?.configDir ?? defaultConfigDir(),
    host,
    engine: config.engine ?? defaultEngine(),
    ...(config.createController === undefined ? {} : { createController: config.createController }),
    log,
  });
  // Un dossier `tasks` inutilisable (lien symbolique, droits) n'empêche pas le serveur de démarrer.
  await tasks
    .start()
    .catch((error: unknown) => log(`tasks : démarrage impossible (${errorInfo(error).code})`));
  const sockets = new Set<Socket>();

  const sessionCookie = (token: string, maxAge: number): string =>
    `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${config.secureCookie ? "; Secure" : ""}`;

  const html = (
    res: ServerResponse,
    status: number,
    body: string,
    headers: Record<string, string> = {},
  ): void => {
    res.writeHead(
      status,
      securityHeaders({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": PLAIN_CSP,
        ...headers,
      }),
    );
    res.end(body);
  };
  const redirect = (
    res: ServerResponse,
    location: string,
    headers: Record<string, string> = {},
  ) => {
    res.writeHead(
      303,
      securityHeaders({ Location: location, "Cache-Control": "no-store", ...headers }),
    );
    res.end();
  };
  const plain = (
    res: ServerResponse,
    status: number,
    text: string,
    headers: Record<string, string> = {},
  ) => {
    res.writeHead(
      status,
      securityHeaders({
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        ...headers,
      }),
    );
    res.end(text);
  };
  const ipOf = (req: IncomingMessage): string =>
    clientIp(req.socket.remoteAddress, req.headers["x-forwarded-for"], config.trustProxy === true);

  // ---- Authentification --------------------------------------------------------------------

  async function handleSetup(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (auth.hasPassword()) return redirect(res, "/login");
    if (req.method === "GET") return html(res, 200, setupPage());
    if (req.method !== "POST")
      return plain(res, 405, "Méthode non autorisée.", { Allow: "GET, POST" });
    if (!sameOrigin(req, true)) return plain(res, 403, "Origine refusée.");
    if (!limiter.take(`setup:${ipOf(req)}`)) {
      log("configuration : trop de tentatives");
      return html(res, 429, setupPage("Trop de tentatives. Réessayez dans une minute."), {
        "Retry-After": "60",
      });
    }
    const form = await readForm(req);
    if (form === "too-large")
      return plain(res, 413, "Requête trop grande.", { Connection: "close" });
    if (form === "bad-type") return plain(res, 415, "Type de contenu non pris en charge.");
    const password = form.get("password") ?? "";
    if (password !== (form.get("confirm") ?? ""))
      return html(res, 400, setupPage("Les deux mots de passe ne correspondent pas."));
    const result = await auth.setup(form.get("token") ?? "", password);
    if (result === "ok") {
      log("configuration : mot de passe défini");
      return redirect(res, "/", {
        "Set-Cookie": sessionCookie(auth.createSession(), auth.sessionTtlSeconds),
      });
    }
    if (result === "already-configured") return redirect(res, "/login");
    log(`configuration refusée (${result})`);
    if (result === "bad-token")
      return html(res, 403, setupPage("Jeton de configuration invalide."));
    return html(res, 400, setupPage("Le mot de passe doit contenir entre 12 et 1024 caractères."));
  }

  async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!auth.hasPassword()) return redirect(res, "/setup");
    if (req.method === "GET") return html(res, 200, loginPage());
    if (req.method !== "POST")
      return plain(res, 405, "Méthode non autorisée.", { Allow: "GET, POST" });
    if (!sameOrigin(req, true)) return plain(res, 403, "Origine refusée.");
    if (!limiter.take(`login:${ipOf(req)}`)) {
      log("connexion : trop de tentatives");
      return html(res, 429, loginPage("Trop de tentatives. Réessayez dans une minute."), {
        "Retry-After": "60",
      });
    }
    const form = await readForm(req);
    if (form === "too-large")
      return plain(res, 413, "Requête trop grande.", { Connection: "close" });
    if (form === "bad-type") return plain(res, 415, "Type de contenu non pris en charge.");
    if (!(await auth.verify(form.get("password") ?? ""))) {
      log("connexion refusée");
      return html(res, 401, loginPage("Mot de passe incorrect."));
    }
    log("connexion acceptée");
    redirect(res, "/", {
      "Set-Cookie": sessionCookie(auth.createSession(), auth.sessionTtlSeconds),
    });
  }

  function handleLogout(req: IncomingMessage, res: ServerResponse): void {
    if (req.method !== "POST") {
      plain(res, 405, "Méthode non autorisée.", { Allow: "POST" });
    } else if (!sameOrigin(req, true)) {
      plain(res, 403, "Origine refusée.");
    } else {
      const token = parseCookie(req, COOKIE);
      auth.destroySession(token);
      // Les onglets ouverts perdent leur pont avec la session.
      for (const socket of sockets)
        if (socket.session === token) socket.ws.close(4401, "session terminée");
      redirect(res, "/login", { "Set-Cookie": sessionCookie("", 0) });
    }
  }

  // ---- Ressources et pages protégées -----------------------------------------------------------

  const STATIC: Record<string, { file: string; type: string; open: boolean }> = {
    "/static/theme.css": { file: "theme.css", type: "text/css; charset=utf-8", open: true },
    "/static/shell.js": { file: "shell.js", type: "text/javascript; charset=utf-8", open: false },
    "/static/vscode-shim.js": {
      file: "vscode-shim.js",
      type: "text/javascript; charset=utf-8",
      open: false,
    },
  };

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    const method = req.method ?? "GET";

    // Pas d'icône : réponse vide (sans erreur dans la console du navigateur).
    if (pathname === "/favicon.ico") {
      res.writeHead(204, securityHeaders({ "Cache-Control": "max-age=86400" }));
      return void res.end();
    }
    if (pathname === "/setup") return handleSetup(req, res);
    if (pathname === "/login") return handleLogin(req, res);
    const asset = STATIC[pathname];
    const authed = auth.validateSession(parseCookie(req, COOKIE));
    if (asset && (asset.open || authed)) {
      if (method !== "GET") return plain(res, 405, "Méthode non autorisée.", { Allow: "GET" });
      return sendFile(res, join(publicDir, asset.file), asset.type, securityHeaders());
    }
    if (pathname === "/logout") {
      handleLogout(req, res);
      return;
    }

    if (!authed) {
      // Pages : redirection vers la connexion ; tout le reste : 401.
      if (
        (method === "GET" || method === "HEAD") &&
        (pathname === "/" || pathname.startsWith("/view/"))
      )
        return redirect(res, auth.hasPassword() ? "/login" : "/setup");
      return plain(res, 401, "Authentification requise.");
    }
    if (method !== "GET" && method !== "HEAD")
      return plain(res, 405, "Méthode non autorisée.", { Allow: "GET, HEAD" });

    if (pathname === "/") {
      const nonce = makeNonce();
      return html(res, 200, shellPage(nonce), { "Content-Security-Policy": shellCsp(nonce) });
    }
    if (pathname.startsWith("/view/")) {
      const name = pathname.slice("/view/".length);
      if (!isView(name)) return html(res, 404, notFoundPage());
      const render = name === "chat" ? renderChat : name === "cockpit" ? renderCockpit : undefined;
      if (!render) return html(res, 501, unavailablePage(name));
      // Seules les vues sont cadrables, et seulement par la coquille de la même origine.
      const { html: body, nonce } = render();
      res.writeHead(
        200,
        securityHeaders({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": viewCsp(nonce),
          "X-Frame-Options": "SAMEORIGIN",
        }),
      );
      return void res.end(body);
    }
    if (pathname.startsWith("/media/")) {
      const found = await resolveMedia(mediaDir, pathname.slice("/media/".length));
      if (found === "forbidden") return plain(res, 403, "Accès refusé.");
      if (found === "not-found") return plain(res, 404, "Introuvable.");
      return sendFile(
        res,
        found.file,
        found.type,
        securityHeaders({ "Content-Security-Policy": "default-src 'none'; sandbox" }),
      );
    }
    html(res, 404, notFoundPage());
  }

  const server: Server = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      log(`erreur interne : ${error instanceof Error ? error.name : "inconnue"}`);
      if (!res.headersSent) plain(res, 500, "Erreur interne.");
      else res.destroy();
    });
  });

  // ---- WebSocket ----------------------------------------------------------------------------

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: HARD_FRAME_BYTES,
    perMessageDeflate: false,
  });

  const reject = (socket: Duplex, status: string): void => {
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") return reject(socket, "404 Not Found");
    // Origine obligatoire et identique à l'hôte : un autre site ne peut pas ouvrir le pont.
    if (!sameOrigin(req, false)) {
      log("websocket refusé (origine)");
      return reject(socket, "403 Forbidden");
    }
    const session = parseCookie(req, COOKIE);
    if (!auth.validateSession(session)) {
      log("websocket refusé (session)");
      return reject(socket, "401 Unauthorized");
    }
    const view = url.searchParams.get("view");
    if (!isView(view)) return reject(socket, "400 Bad Request");
    if (sockets.size >= MAX_SOCKETS) return reject(socket, "503 Service Unavailable");
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, view, session as string));
  });

  function attach(ws: WebSocket, view: ViewName, session: string): void {
    const client: Socket = {
      ws,
      view,
      session,
      send: (frame) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(frame);
      },
    };
    sockets.add(client);
    hub.add(client);
    let alive = true;
    ws.on("pong", () => {
      alive = true;
    });
    const beat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, HEARTBEAT_MS);
    ws.on("message", (data, isBinary) => {
      if (!auth.validateSession(session)) return ws.close(4401, "session expirée");
      hub.touch(client);
      void handleFrame(client, data, isBinary).catch((error: unknown) =>
        log(
          `vue ${view} : erreur du gestionnaire (${error instanceof Error ? error.name : "inconnue"})`,
        ),
      );
    });
    const done = () => {
      clearInterval(beat);
      sockets.delete(client);
      hub.remove(client);
    };
    ws.on("close", done);
    ws.on("error", done);
  }

  const toBuffer = (data: RawData): Buffer =>
    Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);

  /** Une trame invalide est ignorée et journalisée sans son contenu. */
  async function handleFrame(client: Socket, data: RawData, isBinary: boolean): Promise<void> {
    const raw = toBuffer(data);
    if (isBinary) return log(`vue ${client.view} : trame binaire ignorée`);
    if (raw.length > maxFrame)
      return log(`vue ${client.view} : trame trop grande ignorée (${raw.length} octets)`);
    let frame: unknown;
    try {
      frame = JSON.parse(raw.toString("utf8"));
    } catch {
      return log(`vue ${client.view} : trame non JSON ignorée`);
    }
    if (typeof frame !== "object" || frame === null || Array.isArray(frame))
      return log(`vue ${client.view} : trame de forme invalide ignorée`);
    const keys = Object.keys(frame);
    if (keys.length !== 2 || !keys.includes("view") || !keys.includes("msg"))
      return log(`vue ${client.view} : trame de forme invalide ignorée`);
    const { view, msg } = frame as { view: unknown; msg: unknown };
    if (!isView(view)) return log(`vue ${client.view} : vue inconnue ignorée`);
    if (view !== client.view)
      return log(`vue ${client.view} : trame adressée à une autre vue ignorée`);
    if (
      typeof msg === "object" &&
      msg !== null &&
      (msg as { type?: unknown }).type === "rw.dialogResult"
    )
      return broker.handleResult(client, msg);
    const handler = registry.get(view);
    if (!handler) return log(`vue ${view} : aucun gestionnaire, message ignoré`);
    const parsed = handler.parse(msg);
    if (parsed === null || parsed === undefined)
      return log(`vue ${view} : message invalide ignoré`);
    await handler.handle(parsed, {
      view,
      host,
      reply: (message) => client.send(JSON.stringify({ view, msg: message })),
    });
  }

  // ---- Démarrage ----------------------------------------------------------------------------

  await new Promise<void>((done, fail) => {
    server.once("error", fail);
    server.listen(config.port, config.host, () => {
      server.off("error", fail);
      done();
    });
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  const shownHost = config.host.includes(":") ? `[${config.host}]` : config.host;
  const url = `http://${shownHost}:${port}`;
  note(`RedWidow web : ${url}\n`);
  if (setupToken) {
    note(
      `Configuration initiale : ouvrez ${url}/setup et collez le jeton ci-dessous (affiché une seule fois).\n`,
    );
    note(`Setup token: ${setupToken}\n`);
  }

  return {
    url,
    port,
    host,
    registry,
    hub,
    broker,
    auth,
    setupToken,
    chatCwd,
    tasks,
    restartChatForProject: () => chat.restartForProject(),
    async close() {
      for (const socket of sockets) socket.ws.terminate();
      chat.dispose();
      await tasks.close();
      wss.close();
      // Écritures d'état lancées sans attente (chat, tasks) : terminées avant de rendre la main.
      await host.flush();
      await new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      });
    },
  };
}
