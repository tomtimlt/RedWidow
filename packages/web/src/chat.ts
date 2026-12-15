import { createHostChat } from "@redwidow/vscode/logic/chat-host";
import type { Host } from "@redwidow/vscode/logic/host";
import { defaultEngine, type ServerConfig } from "./config.js";
import type { ClientHub } from "./hub.js";
import type { ViewRegistry } from "./registry.js";

/**
 * Branche le chat (ADR 0054, lot 2) : le gestionnaire de la vue `chat` du registre, avec le `Host`
 * web. Une session de chat unique, liée aux connexions de la vue : à la fermeture de la dernière,
 * le moteur est arrêté et le Bypass s'éteint (il n'est jamais conservé). `cwd` est le dossier de
 * travail déjà validé (neutre `<données>/chat` ou `REDWIDOW_WORKSPACE`).
 */
export function attachChat(options: {
  config: ServerConfig;
  cwd: string;
  host: Host;
  hub: ClientHub;
  registry: ViewRegistry;
  log: (line: string) => void;
}): { dispose(): void; restartForProject(): boolean; busy(): boolean } {
  const { config, cwd, host, hub, registry, log } = options;
  const engine = config.engine ?? defaultEngine();
  const chat = createHostChat({
    host,
    cwd,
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
    /**
     * À appeler quand le projet actif change (cockpit web, lot suivant) : le dossier de la gate est
     * fixé au démarrage du moteur, la session est donc arrêtée et le tour suivant en crée une neuve
     * (Bypass éteint). `false` s'il n'y avait pas de session.
     */
    restartForProject() {
      // Le Bypass vit dans la session mais peut survivre à un moteur absent : toujours l'éteindre.
      const had = chat.hasSession();
      chat.dispose();
      if (!had) return false;
      log("chat : projet actif changé, moteur arrêté (redémarré au prochain tour)");
      void host.dialogs
        .info("Le projet actif a changé : le moteur du chat est redémarré et le Bypass est éteint.")
        .catch(() => undefined);
      return true;
    },
    /** Un tour est en cours (le projet actif ne doit pas changer). */
    busy: () => chat.busy(),
    dispose() {
      stopWhenLast();
      chat.dispose();
    },
  };
}
