import { stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import type {
  HostConfirmOptions,
  HostDialogs,
  HostInputOptions,
  HostPathOptions,
  HostPickItem,
  HostQuickPickOptions,
} from "@redwidow/vscode/logic/host";
import { type ClientHub, type HubClient, newId } from "./hub.js";

/** Délai par défaut d'une réponse de l'utilisateur. */
export const DEFAULT_DIALOG_TIMEOUT_MS = 5 * 60_000;
const MAX_TEXT = 10_000;
const MAX_PATH = 4096;

type Kind = "quickPick" | "inputBox" | "confirm" | "message" | "pickPath";

interface Pending {
  readonly client: HubClient;
  readonly check: (value: unknown) => unknown;
  readonly settle: (value: unknown) => void;
}

export interface AskOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Dialogues asynchrones avec le navigateur : `{type:"rw.dialog", id, kind, …}` vers le client,
 * `{type:"rw.dialogResult", id, value}` en retour. La réponse est validée selon le genre de
 * dialogue ; délai dépassé, annulation, déconnexion ou réponse invalide valent annulation.
 */
export class DialogBroker {
  private readonly pending = new Map<string, Pending>();

  constructor(
    private readonly hub: ClientHub,
    private readonly defaultTimeoutMs = DEFAULT_DIALOG_TIMEOUT_MS,
  ) {
    hub.subscribeRemove((client) => {
      for (const entry of [...this.pending.values()])
        if (entry.client === client) entry.settle(undefined);
    });
  }

  /** Nombre de dialogues en attente (tests). */
  get size(): number {
    return this.pending.size;
  }

  /** Pose une question au client actif. `undefined` : annulé, délai dépassé ou aucun client. */
  ask(
    kind: Kind,
    payload: Record<string, unknown>,
    check: (value: unknown) => unknown,
    options: AskOptions = {},
  ): Promise<unknown> {
    const client = this.hub.mostRecent();
    if (!client || options.signal?.aborted) return Promise.resolve(undefined);
    const id = newId();
    return new Promise((resolveValue) => {
      let timer: NodeJS.Timeout | undefined;
      const onAbort = () => settle(undefined);
      const settle = (value: unknown) => {
        if (!this.pending.delete(id)) return;
        if (timer) clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
        // Referme la modale côté navigateur si la fin ne vient pas de lui.
        if (value === undefined) {
          try {
            client.send(
              JSON.stringify({ view: client.view, msg: { type: "rw.dialogCancel", id } }),
            );
          } catch {
            // Connexion déjà fermée.
          }
        }
        resolveValue(value);
      };
      this.pending.set(id, { client, check, settle });
      timer = setTimeout(() => settle(undefined), options.timeoutMs ?? this.defaultTimeoutMs);
      options.signal?.addEventListener("abort", onAbort, { once: true });
      client.send(
        JSON.stringify({ view: client.view, msg: { type: "rw.dialog", id, kind, ...payload } }),
      );
    });
  }

  /** Réponse du navigateur. Ignorée si l'identifiant est inconnu ou vient d'un autre client. */
  handleResult(client: HubClient, msg: unknown): void {
    if (typeof msg !== "object" || msg === null) return;
    const { id, value } = msg as { id?: unknown; value?: unknown };
    if (typeof id !== "string") return;
    const entry = this.pending.get(id);
    if (!entry || entry.client !== client) return;
    let checked: unknown;
    try {
      checked = entry.check(value);
    } catch {
      checked = undefined;
    }
    entry.settle(checked);
  }

  /** Interface `HostDialogs` au-dessus du broker. */
  dialogs(options: { timeoutMs?: number } = {}): HostDialogs {
    const timeout = options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs };
    const text = (value: unknown, max = MAX_TEXT): string | undefined =>
      typeof value === "string" && value.length <= max ? value : undefined;
    const index = (count: number) => (value: unknown) =>
      Number.isInteger(value) && (value as number) >= 0 && (value as number) < count
        ? (value as number)
        : undefined;
    const message = async (level: "info" | "warning", msg: string, actions: string[]) => {
      const i = await this.ask(
        "message",
        { level, message: msg, actions },
        index(actions.length),
        timeout,
      );
      return typeof i === "number" ? actions[i] : undefined;
    };
    return {
      quickPick: async <T extends HostPickItem>(
        items: readonly T[],
        opts: HostQuickPickOptions = {},
      ): Promise<T | undefined> => {
        const wire = items.map(({ label, description, detail }) => ({
          label,
          description,
          detail,
        }));
        const i = await this.ask(
          "quickPick",
          { items: wire, ...opts },
          index(items.length),
          timeout,
        );
        return typeof i === "number" ? items[i] : undefined;
      },
      inputBox: async (opts: HostInputOptions = {}) =>
        (await this.ask("inputBox", { ...opts }, (v) => text(v), timeout)) as string | undefined,
      confirm: async (msg: string, opts: HostConfirmOptions = {}) =>
        (await this.ask(
          "confirm",
          { message: msg, ...opts },
          (v) => (v === true ? true : undefined),
          timeout,
        )) === true,
      info: (msg, ...actions) => message("info", msg, actions),
      warning: (msg, ...actions) => message("warning", msg, actions),
      pickPath: async (opts: HostPathOptions = {}) => {
        const files = opts.canSelectFiles ?? true;
        const folders = opts.canSelectFolders ?? false;
        const raw = (await this.ask(
          "pickPath",
          { ...opts, canSelectFiles: files, canSelectFolders: folders },
          (v) => {
            const path = text(v, MAX_PATH);
            return path && path.trim() !== "" && !path.includes("\0") ? path.trim() : undefined;
          },
          timeout,
        )) as string | undefined;
        if (raw === undefined || !isAbsolute(raw)) return undefined;
        // L'existence et le type sont vérifiés côté serveur : le navigateur ne décide de rien.
        try {
          const info = await stat(resolve(raw));
          if ((info.isDirectory() && folders) || (info.isFile() && files)) return resolve(raw);
        } catch {
          // Chemin introuvable.
        }
        return undefined;
      },
    };
  }
}
