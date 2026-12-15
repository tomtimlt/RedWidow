import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Fixture, setupAccount, startFixture } from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

/** Requête avec le chemin tel quel (fetch normaliserait `..`). */
function rawGet(
  f: Fixture,
  path: string,
  cookie: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port: f.server.port, path, method: "GET", headers: { Cookie: cookie } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("page du chat", () => {
  it("envoie la CSP en en-tête avec le nonce de la page, sans balise meta", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const res = await fetch(`${f.server.url}/view/chat`, { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = /script-src 'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    const html = await res.text();
    expect(html).toContain('<body class="rw-web-chat" ');
    expect(html).not.toContain("Content-Security-Policy");
    const scripts = [...html.matchAll(/<script nonce="([^"]+)" src="([^"]+)"/g)];
    expect(scripts.length).toBeGreaterThanOrEqual(5);
    for (const [, n] of scripts) expect(n).toBe(nonce);
    const srcs = scripts.map((s) => s[2]);
    expect(srcs.indexOf("/static/vscode-shim.js")).toBe(0);
    expect(srcs.indexOf("/static/vscode-shim.js")).toBeLessThan(srcs.indexOf("/media/chat.js"));
    expect(html).not.toMatch(/<script(?![^>]*nonce=)/);
    expect(html).toContain('href="/media/css/chat.css"');
    expect(html).toContain('href="/static/theme.css"');
  });

  it("utilise un nonce neuf à chaque rendu", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const nonces = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const res = await fetch(`${f.server.url}/view/chat`, { headers: { Cookie: cookie } });
      nonces.add(
        /nonce-([A-Za-z0-9_-]+)/.exec(res.headers.get("content-security-policy") ?? "")?.[1] ?? "",
      );
    }
    expect(nonces.size).toBe(3);
  });

  it("ajoute des en-têtes de sécurité aux pages", async () => {
    f = await startFixture();
    const res = await fetch(`${f.server.url}/login`, { redirect: "manual" });
    // Sans compte : redirection ; les en-têtes sont présents aussi.
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("/media", () => {
  it("sert les écrans avec le bon type MIME", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const js = await fetch(`${f.server.url}/media/chat.js`, { headers: { Cookie: cookie } });
    expect(js.status).toBe(200);
    expect(js.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect((await js.text()).length).toBeGreaterThan(1000);
    const css = await fetch(`${f.server.url}/media/css/chat.css`, { headers: { Cookie: cookie } });
    expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8");
    const font = await fetch(`${f.server.url}/media/fonts/geist-latin.woff2`, {
      headers: { Cookie: cookie },
    });
    expect(font.headers.get("content-type")).toBe("font/woff2");
    const svg = await fetch(`${f.server.url}/media/logo.svg`, { headers: { Cookie: cookie } });
    expect(svg.headers.get("content-type")).toBe("image/svg+xml");
    expect(svg.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("refuse la traversée de chemin", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    for (const path of [
      "/media/../package.json",
      "/media/..%2fpackage.json",
      "/media/%2e%2e/package.json",
      "/media/css/../../package.json",
      "/media/..%5cpackage.json",
      "/media/css//chat.css",
      "/media/%00chat.js",
      "/media/%zz",
      "/media/../../../../etc/passwd",
    ]) {
      const res = await rawGet(f, path, cookie);
      expect(res.status, path).toBeGreaterThanOrEqual(400);
      expect(res.body, path).not.toContain('"name"');
    }
  });

  it("refuse les extensions hors liste blanche", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    for (const path of ["/media/skills/ATTRIBUTIONS.md", "/media/skills", "/media/chat.js.map"]) {
      expect((await rawGet(f, path, cookie)).status, path).toBeGreaterThanOrEqual(400);
    }
    expect((await rawGet(f, "/media/absent.js", cookie)).status).toBe(404);
  });

  it("refuse un lien symbolique qui sort du dossier", async () => {
    const outside = mkdtempSync(join(tmpdir(), "rw-out-"));
    writeFileSync(join(outside, "secret.js"), "console.log('secret')");
    const media = mkdtempSync(join(tmpdir(), "rw-media-"));
    writeFileSync(join(media, "ok.js"), "console.log('ok')");
    symlinkSync(join(outside, "secret.js"), join(media, "evade.js"));
    mkdirSync(join(media, "dir"));
    symlinkSync(outside, join(media, "dir", "lien"));
    f = await startFixture({ mediaDir: media });
    const cookie = await setupAccount(f);
    expect((await rawGet(f, "/media/ok.js", cookie)).status).toBe(200);
    const direct = await rawGet(f, "/media/evade.js", cookie);
    expect(direct.status).toBe(403);
    expect(direct.body).not.toContain("secret");
    expect((await rawGet(f, "/media/dir/lien/secret.js", cookie)).status).toBe(403);
  });
});
