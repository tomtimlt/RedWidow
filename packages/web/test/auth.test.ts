import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Fixture, form, PASSWORD, setupAccount, startFixture } from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

describe("configuration initiale", () => {
  it("génère un jeton d'au moins 128 bits, écrit une fois sur stderr", async () => {
    f = await startFixture();
    expect(Buffer.from(f.token, "base64url").length).toBeGreaterThanOrEqual(16);
    expect(f.stderr.join("").match(/Setup token: /g)).toHaveLength(1);
    expect(f.stderr.join("")).toContain(`Setup token: ${f.token}\n`);
    expect(f.logs.join("\n")).not.toContain(f.token);
  });

  it("refuse un mauvais jeton, sans session ni mot de passe créé", async () => {
    f = await startFixture();
    const res = await fetch(
      `${f.server.url}/setup`,
      form({ token: "mauvais", password: PASSWORD, confirm: PASSWORD }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(f.server.auth.hasPassword()).toBe(false);
  });

  it("refuse un mot de passe trop court ou différent de sa confirmation", async () => {
    f = await startFixture();
    const court = await fetch(
      `${f.server.url}/setup`,
      form({ token: f.token, password: "court", confirm: "court" }),
    );
    expect(court.status).toBe(400);
    const diff = await fetch(
      `${f.server.url}/setup`,
      form({ token: f.token, password: PASSWORD, confirm: `${PASSWORD}x` }),
    );
    expect(diff.status).toBe(400);
    expect(f.server.auth.hasPassword()).toBe(false);
  });

  it("accepte le bon jeton une seule fois et écrit un hachage scrypt en 0600", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    expect(cookie).toMatch(/^rw_session=[A-Za-z0-9_-]{40,}$/);
    const file = join(f.dir, "data", "auth.json");
    const content = readFileSync(file, "utf8");
    expect(content).toContain("scrypt$");
    expect(content).not.toContain(PASSWORD);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    // Le jeton est consommé : /setup renvoie vers la connexion.
    const again = await fetch(
      `${f.server.url}/setup`,
      form({ token: f.token, password: PASSWORD, confirm: PASSWORD }),
    );
    expect(again.status).toBe(303);
    expect(again.headers.get("location")).toBe("/login");
  });

  it("pose un cookie HttpOnly, SameSite=Strict, Path=/ (Secure sur demande)", async () => {
    f = await startFixture();
    const res = await fetch(
      `${f.server.url}/setup`,
      form({ token: f.token, password: PASSWORD, confirm: PASSWORD }),
    );
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Secure");
    await f.close();
    f = await startFixture({ secureCookie: true });
    const secure = await fetch(
      `${f.server.url}/setup`,
      form({ token: f.token, password: PASSWORD, confirm: PASSWORD }),
    );
    expect(secure.headers.get("set-cookie")).toContain("; Secure");
  });

  it("refuse un envoi dont l'origine est étrangère", async () => {
    f = await startFixture();
    const req = form({ token: f.token, password: PASSWORD, confirm: PASSWORD });
    const res = await fetch(`${f.server.url}/setup`, {
      ...req,
      headers: { ...req.headers, Origin: "http://autre.example" },
    });
    expect(res.status).toBe(403);
  });
});

describe("connexion", () => {
  it("accepte le bon mot de passe et refuse le mauvais", async () => {
    f = await startFixture();
    await setupAccount(f);
    const bad = await fetch(`${f.server.url}/login`, form({ password: "pas-le-bon-mot-de-passe" }));
    expect(bad.status).toBe(401);
    expect(bad.headers.get("set-cookie")).toBeNull();
    const good = await fetch(`${f.server.url}/login`, form({ password: PASSWORD }));
    expect(good.status).toBe(303);
    expect(good.headers.get("set-cookie")).toContain("rw_session=");
  });

  it("limite le débit des essais par IP", async () => {
    f = await startFixture({ rateLimit: { max: 3, windowMs: 60_000 } });
    await setupAccount(f); // consomme un essai de /setup, pas de /login
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++)
      statuses.push(
        (await fetch(`${f.server.url}/login`, form({ password: `faux-${i}-xxxxxxxx` }))).status,
      );
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
    // Même le bon mot de passe est refusé pendant le blocage.
    const blocked = await fetch(`${f.server.url}/login`, form({ password: PASSWORD }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("60");
  });

  it("limite aussi les essais de configuration", async () => {
    f = await startFixture({ rateLimit: { max: 2, windowMs: 60_000 } });
    const tries: number[] = [];
    for (let i = 0; i < 3; i++)
      tries.push(
        (
          await fetch(
            `${f.server.url}/setup`,
            form({ token: `x${i}`, password: PASSWORD, confirm: PASSWORD }),
          )
        ).status,
      );
    expect(tries).toEqual([403, 403, 429]);
  });
});

describe("routes protégées", () => {
  it("redirige les pages vers la connexion, répond 401 au reste", async () => {
    f = await startFixture();
    await setupAccount(f);
    for (const path of ["/", "/view/chat"]) {
      const res = await fetch(`${f.server.url}${path}`, { redirect: "manual" });
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("/login");
    }
    for (const path of [
      "/media/chat.js",
      "/static/vscode-shim.js",
      "/static/shell.js",
      "/nimporte/quoi",
    ]) {
      expect((await fetch(`${f.server.url}${path}`, { redirect: "manual" })).status).toBe(401);
    }
    // Les ressources des pages publiques restent ouvertes.
    expect((await fetch(`${f.server.url}/static/theme.css`)).status).toBe(200);
    expect((await fetch(`${f.server.url}/login`)).status).toBe(200);
  });

  it("redirige vers /setup tant qu'aucun compte n'existe", async () => {
    f = await startFixture();
    const res = await fetch(`${f.server.url}/`, { redirect: "manual" });
    expect(res.headers.get("location")).toBe("/setup");
    const login = await fetch(`${f.server.url}/login`, { redirect: "manual" });
    expect(login.headers.get("location")).toBe("/setup");
  });

  it("sert la coquille avec session, et la déconnexion invalide le cookie", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const home = await fetch(`${f.server.url}/`, { headers: { Cookie: cookie } });
    expect(home.status).toBe(200);
    const body = await home.text();
    expect(body).toContain('href="#chat"');
    expect(body).toContain("Se déconnecter");
    const out = await fetch(`${f.server.url}/logout`, {
      method: "POST",
      redirect: "manual",
      headers: { Cookie: cookie },
    });
    expect(out.status).toBe(303);
    const after = await fetch(`${f.server.url}/`, {
      headers: { Cookie: cookie },
      redirect: "manual",
    });
    expect(after.status).toBe(303);
  });

  it("annonce une vue pas encore branchée", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const res = await fetch(`${f.server.url}/view/sessions`, { headers: { Cookie: cookie } });
    expect(res.status).toBe(501);
    expect(
      (await fetch(`${f.server.url}/view/inconnue`, { headers: { Cookie: cookie } })).status,
    ).toBe(404);
  });
});
