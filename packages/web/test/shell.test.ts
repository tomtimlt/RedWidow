import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { type Fixture, setupAccount, startFixture } from "./helpers.js";

let f: Fixture;
afterEach(async () => {
  await f?.close();
});

const home = async (): Promise<Response> => {
  f = await startFixture();
  const cookie = await setupAccount(f);
  return fetch(`${f.server.url}/`, { headers: { Cookie: cookie } });
};

describe("coquille", () => {
  it("envoie une CSP par nonce avec cadres de même origine, sans unsafe-inline", async () => {
    const res = await home();
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = /script-src 'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("frame-src 'self'");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain("unsafe-inline");
    // La coquille elle-même n'est jamais cadrable.
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const html = await res.text();
    expect(html).toContain(`<script nonce="${nonce}" src="/static/shell.js"></script>`);
    expect(html).not.toMatch(/<script(?![^>]*nonce=)/);
    expect(html).not.toMatch(/\sstyle=|\sonclick=/);
  });

  it("n'offre un lien qu'au chat et au cockpit et n'affiche aucune vue « bientôt »", async () => {
    const html = await (await home()).text();
    expect(html.match(/<a [^>]*href=/g)).toHaveLength(3); // lien d'évitement + chat + cockpit
    expect(html).toContain('<a href="#chat" data-view="chat">Chat</a>');
    expect(html).toContain('<a href="#cockpit" data-view="cockpit">Cockpit</a>');
    for (const label of [
      "Sessions",
      "Programme",
      "Engagement",
      "Studio",
      "Visionneuse",
      "Réglages",
    ])
      expect(html).not.toContain(label);
    expect(html).not.toContain("bientôt");
    expect(html).not.toContain("rw-soon");
    // Seul le groupe qui contient une vue disponible reste, titre compris.
    expect(html).toContain("<h2>Travail</h2>");
    for (const group of ["Mission", "Application"]) expect(html).not.toContain(`<h2>${group}</h2>`);
    expect(html).toContain("Aller au contenu");
    expect(html).toContain('action="/logout"');
  });

  it("sert shell.js avec session et laisse les vues cadrables seulement par la même origine", async () => {
    f = await startFixture();
    const cookie = await setupAccount(f);
    const js = await fetch(`${f.server.url}/static/shell.js`, { headers: { Cookie: cookie } });
    expect(js.status).toBe(200);
    expect(js.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    const view = await fetch(`${f.server.url}/view/chat`, { headers: { Cookie: cookie } });
    expect(view.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    expect(view.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    const login = await fetch(`${f.server.url}/login`, { redirect: "manual" });
    expect(login.headers.get("x-frame-options")).toBe("DENY");
  });
});

interface Logic {
  resolveView(hash: string, available: string[], fallback: string): string;
  acceptAttention(
    event: unknown,
    origin: string,
    available: string[],
    windows: Record<string, unknown>,
  ): string | null;
}

/** Charge shell.js hors coquille : seule la logique pure est exposée. */
const loadLogic = (): Logic => {
  const here = dirname(fileURLToPath(import.meta.url));
  const code = readFileSync(join(here, "..", "public", "shell.js"), "utf8");
  const sandbox: { document: unknown; rwShellLogic?: Logic } = {
    document: { getElementById: () => null },
  };
  runInNewContext(code, { ...sandbox, globalThis: sandbox }, { filename: "shell.js" });
  if (!sandbox.rwShellLogic) throw new Error("logique absente");
  return sandbox.rwShellLogic;
};

describe("logique de shell.js", () => {
  const logic = loadLogic();
  const available = ["chat", "cockpit"];

  it("retombe sur le chat pour un fragment absent, inconnu ou « bientôt »", () => {
    expect(logic.resolveView("#chat", available, "chat")).toBe("chat");
    expect(logic.resolveView("#cockpit", available, "chat")).toBe("cockpit");
    for (const hash of ["", "#", "#sessions", "#inconnue", "#constructor", "#chat/../x"])
      expect(logic.resolveView(hash, available, "chat"), hash).toBe("chat");
  });

  it("accepte rw.attention d'un cadre de la même origine", () => {
    const frame = {};
    const event = {
      origin: "http://h",
      source: frame,
      data: { type: "rw.attention", view: "chat" },
    };
    expect(logic.acceptAttention(event, "http://h", available, { chat: frame })).toBe("chat");
  });

  it("ignore une autre origine, une source inconnue, un autre type ou une vue non disponible", () => {
    const frame = {};
    const ok = { origin: "http://h", source: frame, data: { type: "rw.attention", view: "chat" } };
    const windows = { chat: frame, cockpit: {} };
    const attempts = [
      { ...ok, origin: "http://evil" },
      { ...ok, source: {} },
      { ...ok, source: null },
      { ...ok, data: { type: "rw.dialog", view: "chat" } },
      { ...ok, data: { type: "rw.attention", view: "cockpit" } },
      { ...ok, data: { type: "rw.attention", view: 3 } },
      { ...ok, data: "rw.attention" },
      { ...ok, data: null },
    ];
    for (const event of attempts)
      expect(logic.acceptAttention(event, "http://h", available, windows)).toBeNull();
  });
});
