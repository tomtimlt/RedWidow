import type { Host } from "@redwidow/vscode/logic/host";
import type { DialogBroker } from "./dialogs.js";
import type { ClientHub } from "./hub.js";
import { dataPaths, JsonFileStore } from "./json-store.js";
import { loadSecretKey, SecretVault } from "./secret-vault.js";
import { isView } from "./views.js";

export interface WebHostOptions {
  dataDir: string;
  hub: ClientHub;
  broker: DialogBroker;
  /** `REDWIDOW_SECRET_KEY` : base64, 32 octets. Sinon la clé est générée dans `<data>/secret.key`. */
  secretKey?: string | undefined;
  /** Dossier de l'espace de travail (`REDWIDOW_WORKSPACE`), s'il y en a un. */
  workspaceDir?: string | undefined;
  dialogTimeoutMs?: number;
}

const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/**
 * Hôte web : secrets chiffrés, état et réglages en JSON atomique (0600), dialogues et messages
 * de vue par WebSocket. Aucun secret ne part vers le navigateur.
 */
export function createWebHost(options: WebHostOptions): Host & { flush(): Promise<void> } {
  const paths = dataPaths(options.dataDir);
  const vault = new SecretVault(paths.secrets, loadSecretKey(options.secretKey, paths.secretKey));
  const state = new JsonFileStore(paths.state);
  const settings = new JsonFileStore(paths.settings);
  const workspace = options.workspaceDir;
  return {
    flush: async () => {
      await Promise.all([vault.idle(), state.flush(), settings.flush()]);
    },
    secrets: {
      get: (key) => vault.get(key),
      store: (key, value) => vault.store(key, value),
      delete: (key) => vault.delete(key),
    },
    state: { get: (key) => state.get(key), update: (key, value) => state.update(key, value) },
    settings: {
      get: (key) => settings.get(key),
      update: (key, value) => settings.update(key, value),
    },
    dialogs: options.broker.dialogs(
      options.dialogTimeoutMs === undefined ? {} : { timeoutMs: options.dialogTimeoutMs },
    ),
    async openExternal(url) {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return false;
      }
      if (!EXTERNAL_PROTOCOLS.has(parsed.protocol)) return false;
      const client = options.hub.mostRecent();
      if (!client) return false;
      client.send(
        JSON.stringify({ view: client.view, msg: { type: "rw.openExternal", url: parsed.href } }),
      );
      return true;
    },
    workspaceFolder: () => workspace,
    postToView: (view, message) => isView(view) && options.hub.postToView(view, message) > 0,
  };
}
