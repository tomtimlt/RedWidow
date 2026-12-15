/** Limiteur à fenêtre glissante, par clé (adresse IP). Mémoire bornée par purge des clés expirées. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max = 10,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Enregistre une tentative. `false` si la limite est dépassée (la tentative n'est pas comptée en plus). */
  take(key: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((at) => t - at < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.purge(t);
    return true;
  }

  private purge(t: number): void {
    for (const [key, list] of this.hits)
      if (list.every((at) => t - at >= this.windowMs)) this.hits.delete(key);
  }
}
