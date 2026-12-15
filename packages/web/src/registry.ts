import type { Host } from "@redwidow/vscode/logic/host";
import { DEFAULT_PARSERS, type ViewName } from "./views.js";

export interface ViewContext {
  view: ViewName;
  host: Host;
  /** Répond à l'onglet qui a émis le message. */
  reply(message: unknown): void;
}

interface Registered {
  parse: (raw: unknown) => unknown;
  handle: (message: unknown, ctx: ViewContext) => void | Promise<void>;
}

/**
 * Registre des gestionnaires par vue. Chaque gestionnaire est lié à un validateur : aucun message
 * n'atteint un gestionnaire sans l'avoir franchi. Vide dans ce lot, hors gestionnaire de test.
 */
export class ViewRegistry {
  private readonly handlers = new Map<ViewName, Registered>();

  register<T>(
    view: ViewName,
    handle: (message: T, ctx: ViewContext) => void | Promise<void>,
    parse?: (raw: unknown) => T | null,
  ): void {
    const validator = parse ?? DEFAULT_PARSERS[view];
    if (!validator) throw new Error(`Aucun validateur de messages pour la vue « ${view} ».`);
    this.handlers.set(view, {
      parse: validator,
      handle: handle as unknown as Registered["handle"],
    });
  }

  get(view: ViewName): Registered | undefined {
    return this.handlers.get(view);
  }
}
