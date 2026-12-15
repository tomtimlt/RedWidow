import { randomBytes } from "node:crypto";
import type { ViewName } from "./views.js";

/** Un navigateur connecté en WebSocket, attaché à une vue. */
export interface HubClient {
  readonly view: ViewName;
  send(frame: string): void;
}

type RemoveListener = (client: HubClient) => void;

/** Registre des connexions ouvertes. Sert à adresser une vue ou le client le plus récemment actif. */
export class ClientHub {
  private readonly clients = new Map<HubClient, number>();
  private readonly onRemove = new Set<RemoveListener>();

  add(client: HubClient): void {
    this.clients.set(client, Date.now());
  }

  remove(client: HubClient): void {
    if (!this.clients.delete(client)) return;
    for (const listener of this.onRemove) listener(client);
  }

  touch(client: HubClient): void {
    if (this.clients.has(client)) this.clients.set(client, Date.now());
  }

  subscribeRemove(listener: RemoveListener): () => void {
    this.onRemove.add(listener);
    return () => this.onRemove.delete(listener);
  }

  size(): number {
    return this.clients.size;
  }

  /** Nombre de connexions ouvertes sur une vue. */
  count(view: ViewName): number {
    let n = 0;
    for (const client of this.clients.keys()) if (client.view === view) n++;
    return n;
  }

  /** Client le plus récemment actif (les dialogues s'affichent là où l'utilisateur travaille). */
  mostRecent(): HubClient | undefined {
    let best: HubClient | undefined;
    let bestAt = -1;
    for (const [client, at] of this.clients) {
      if (at >= bestAt) {
        best = client;
        bestAt = at;
      }
    }
    return best;
  }

  /** Envoie `{view, msg}` à toutes les connexions de la vue. Renvoie leur nombre. */
  postToView(view: ViewName, msg: unknown): number {
    const frame = JSON.stringify({ view, msg });
    let count = 0;
    for (const client of this.clients.keys()) {
      if (client.view !== view) continue;
      client.send(frame);
      count++;
    }
    return count;
  }
}

export const newId = (): string => randomBytes(9).toString("base64url");
