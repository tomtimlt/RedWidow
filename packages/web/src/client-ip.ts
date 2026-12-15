import { isIP } from "node:net";

/**
 * Adresse du client pour la limitation de débit. Par défaut, celle du socket : l'en-tête
 * `X-Forwarded-For` est ignoré (un client ne peut pas se choisir son adresse). Avec `trustProxy`
 * (derrière un proxy inverse de confiance, ADR 0057), on prend le premier élément de l'en-tête
 * s'il est une adresse IP syntaxiquement valide ; sinon repli sur l'adresse du socket.
 */
export function clientIp(
  socketAddress: string | undefined,
  forwardedFor: string | string[] | undefined,
  trustProxy: boolean,
): string {
  const fallback = socketAddress ?? "inconnue";
  if (!trustProxy || forwardedFor === undefined) return fallback;
  const raw = Array.isArray(forwardedFor) ? forwardedFor.join(",") : forwardedFor;
  const first = raw.split(",")[0]?.trim() ?? "";
  return isIP(first) !== 0 ? first : fallback;
}
