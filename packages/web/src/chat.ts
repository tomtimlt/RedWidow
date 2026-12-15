import { createHostChat } from "@redwidow/vscode/logic/chat-host";
import type { Host } from "@redwidow/vscode/logic/host";
import { defaultEngine, type ServerConfig } from "./config.js";
import type { ClientHub } from "./hub.js";
import type { ViewRegistry } from "./registry.js";

/**
 * Branche le chat (ADR 0054, lot 2) : le gestionnaire de la vue `chat` du registre, avec le `Host`
 * web. Une session de chat unique, liée aux connexions de la vue : à la fermeture de la dernière,
 * le moteur est arrêté et le Bypass s'éteint (il n'est jamais conservé).
 */
export function attachChat(options: {
  config: ServerConfig;
  host: Host;
  hub: ClientHub;
  registry: ViewRegistry;
  log: (line: string) => void;
}): { dispose(): void } {
  const { config, host, hub, registry, log } = options;
  const engine = config.engine ?? defaultEngine();
  const chat = createHostChat({
    host,
    cwd: config.workspaceDir ?? process.cwd(),
    enginePath: engine.path,
    engineArgs: engine.args,
    dataDir: config.dataDir,
    // Sortie d'erreur du moteur, déjà masquée ; tronquée dans le journal du serveur.
    onLog: (text) => log(`chat : moteur : ${text.trim().slice(0, 300)}`),
    ...(config.createController === undefined ? {} : { createController: config.createController }),
  });
  registry.register("chat", (message, ctx) => chat.handle(message, ctx.reply));
  const stopWhenLast = hub.subscribeRemove((client) => {
    if (client.view !== "chat" || hub.count("chat") > 0 || !chat.hasSession()) return;
    chat.dispose();
    log("chat : dernier onglet fermé, moteur arrêté");
  });
  return {
    dispose() {
      stopWhenLast();
      chat.dispose();
    },
  };
}
