import { afterEach, describe, expect, it } from "vitest";
import { clientIp } from "../src/client-ip.js";
import { configFromEnv } from "../src/config.js";
import { type Fixture, form, setupAccount, startFixture } from "./helpers.js";

describe("clientIp", () => {
  it("ignore X-Forwarded-For par défaut", () => {
    expect(clientIp("10.0.0.2", "203.0.113.9", false)).toBe("10.0.0.2");
    expect(clientIp(undefined, "203.0.113.9", false)).toBe("inconnue");
  });

  it("prend le dernier élément (ajouté par le proxy) quand il est de confiance", () => {
    expect(clientIp("10.0.0.2", "10.0.0.1, 203.0.113.9", true)).toBe("203.0.113.9");
    expect(clientIp("10.0.0.2", "10.0.0.1 ,2001:db8::1 ", true)).toBe("2001:db8::1");
    expect(clientIp("10.0.0.2", ["10.0.0.1", "198.51.100.4"], true)).toBe("198.51.100.4");
    // Un client qui forge le début de l'en-tête ne choisit pas son adresse.
    expect(clientIp("10.0.0.2", "1.1.1.1, 203.0.113.9", true)).toBe("203.0.113.9");
  });

  it("se replie sur le socket si l'en-tête est absent ou invalide", () => {
    expect(clientIp("10.0.0.2", undefined, true)).toBe("10.0.0.2");
    for (const forged of ["", "pas-une-ip", "999.1.1.1", "1.2.3.4:80", "<script>", "1.2.3.4, "])
      expect(clientIp("10.0.0.2", forged, true)).toBe("10.0.0.2");
  });
});

describe("REDWIDOW_TRUST_PROXY", () => {
  it("n'est activé que par la valeur 1", () => {
    expect(configFromEnv({}).trustProxy).toBe(false);
    expect(configFromEnv({ REDWIDOW_TRUST_PROXY: "true" }).trustProxy).toBe(false);
    expect(configFromEnv({ REDWIDOW_TRUST_PROXY: "1" }).trustProxy).toBe(true);
  });
});

describe("limitation du débit selon X-Forwarded-For", () => {
  let f: Fixture | undefined;
  afterEach(async () => {
    await f?.close();
    f = undefined;
  });

  const attempt = async (url: string, xff: string | undefined, i: number) => {
    const init = form({ password: `faux-${i}-xxxxxxxx` });
    const headers: Record<string, string> = { ...init.headers };
    if (xff !== undefined) headers["X-Forwarded-For"] = xff;
    return (await fetch(`${url}/login`, { ...init, headers })).status;
  };

  it("désactivé : un en-tête forgé ne change pas la clé de limitation", async () => {
    f = await startFixture({ rateLimit: { max: 2, windowMs: 60_000 } });
    await setupAccount(f);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push(await attempt(f.server.url, `203.0.113.${i + 1}`, i));
    expect(statuses).toEqual([401, 401, 429, 429]);
  });

  it("activé : chaque client transmis a son propre compteur", async () => {
    f = await startFixture({ trustProxy: true, rateLimit: { max: 2, windowMs: 60_000 } });
    await setupAccount(f);
    const a = [];
    for (let i = 0; i < 3; i++) a.push(await attempt(f.server.url, "203.0.113.1", i));
    expect(a).toEqual([401, 401, 429]);
    // Un autre client derrière le même proxy n'est pas bloqué.
    expect(await attempt(f.server.url, "203.0.113.2, 10.0.0.1", 9)).toBe(401);
  });

  it("activé : un en-tête invalide retombe sur l'adresse du socket", async () => {
    f = await startFixture({ trustProxy: true, rateLimit: { max: 2, windowMs: 60_000 } });
    await setupAccount(f);
    const statuses = [];
    for (const xff of ["n-importe-quoi", "aussi-faux", "encore"])
      statuses.push(await attempt(f.server.url, xff, statuses.length));
    expect(statuses).toEqual([401, 401, 429]);
  });
});
