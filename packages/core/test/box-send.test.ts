import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, mkdtemp, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOX_SEND_TOOL,
  boxToolSpecs,
  createExegolTargets,
  DEFAULT_POLICY,
  evaluatePolicy,
  isRememberable,
  type LabelPrefixContainer,
  SEND_MAX_BYTES,
  sendFileToBox,
} from "../src/index.js";

const posix = process.platform !== "win32";

async function setup() {
  const base = await mkdtemp(join(tmpdir(), "redwidow-send-"));
  const project = join(base, "projet");
  const exchange = join(base, "echange");
  await mkdir(join(project, "docs"), { recursive: true });
  await mkdir(exchange);
  await writeFile(join(project, "docs", "note.txt"), "bonjour");
  return { base, project, exchange };
}

const send = (
  s: { project: string; exchange: string },
  path: string,
  name?: string,
  workspace: string | undefined = s.exchange,
) => sendFileToBox({ projectRoot: s.project, path, name, box: "kali-1", workspace });

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe("sendFileToBox", () => {
  it("copie un fichier dans <échange>/inputs sous le nom d'origine", async () => {
    const s = await setup();
    const sent = send(s, "docs/note.txt");
    expect(sent).toEqual({ guestPath: "/workspace/inputs/note.txt", size: 7 });
    const target = join(s.exchange, "inputs", "note.txt");
    expect(readFileSync(target, "utf8")).toBe("bonjour");
    if (posix) expect(statSync(target).mode & 0o777).toBe(0o600);
    if (posix) expect(statSync(join(s.exchange, "inputs")).mode & 0o777).toBe(0o700);
  });

  it("utilise le nom demandé", async () => {
    const s = await setup();
    expect(send(s, "docs/note.txt", "autre.txt").guestPath).toBe("/workspace/inputs/autre.txt");
  });

  it("refuse un chemin absolu et `..`", async () => {
    const s = await setup();
    expect(codeOf(() => send(s, join(s.project, "docs", "note.txt")))).toBe("path.outside");
    expect(codeOf(() => send(s, "../echange/x"))).toBe("path.outside");
    expect(codeOf(() => send(s, "docs/../../x"))).toBe("path.outside");
    expect(codeOf(() => send(s, "docs/\0note.txt"))).toBe("path.unsupported");
    expect(existsSync(join(s.exchange, "inputs", "note.txt"))).toBe(false);
  });

  it.skipIf(!posix)("refuse un lien symbolique, y compris vers /etc/passwd", async () => {
    const s = await setup();
    await symlink("/etc/passwd", join(s.project, "docs", "lien"));
    await symlink(join(s.project, "docs", "note.txt"), join(s.project, "docs", "interne"));
    expect(codeOf(() => send(s, "docs/lien"))).toBe("box.sendNotFile");
    expect(codeOf(() => send(s, "docs/interne"))).toBe("box.sendNotFile");
  });

  it.skipIf(!posix)("refuse un dossier-lien sortant", async () => {
    const s = await setup();
    await symlink("/etc", join(s.project, "etc"));
    expect(codeOf(() => send(s, "etc/passwd"))).toBe("path.outside");
  });

  it("refuse un dossier et un fichier absent", async () => {
    const s = await setup();
    expect(codeOf(() => send(s, "docs"))).toBe("box.sendNotFile");
    expect(codeOf(() => send(s, "docs/absent.txt"))).toBe("path.unsupported");
  });

  it("refuse les fichiers sensibles", async () => {
    const s = await setup();
    await mkdir(join(s.project, ".git"));
    await writeFile(join(s.project, ".env"), "K=v");
    await writeFile(join(s.project, ".env.local"), "K=v");
    await writeFile(join(s.project, ".git", "config"), "x");
    await writeFile(join(s.project, "docs", "cle.pem"), "x");
    for (const path of [".env", ".env.local", ".git/config", "docs/cle.pem"])
      expect(codeOf(() => send(s, path))).toBe("box.sendRefused");
    expect(existsSync(join(s.exchange, "inputs"))).toBe(false);
  });

  it("refuse plus de 32 Mio", async () => {
    const s = await setup();
    await writeFile(join(s.project, "gros.bin"), "");
    await truncate(join(s.project, "gros.bin"), SEND_MAX_BYTES + 1);
    expect(codeOf(() => send(s, "gros.bin"))).toBe("box.sendTooLarge");
    expect(existsSync(join(s.exchange, "inputs", "gros.bin"))).toBe(false);
  });

  it("n'écrase jamais une destination existante", async () => {
    const s = await setup();
    send(s, "docs/note.txt");
    await writeFile(join(s.project, "docs", "note.txt"), "autre contenu");
    expect(codeOf(() => send(s, "docs/note.txt"))).toBe("box.sendExists");
    expect(readFileSync(join(s.exchange, "inputs", "note.txt"), "utf8")).toBe("bonjour");
  });

  it("refuse une boîte sans dossier d'échange", async () => {
    const s = await setup();
    expect(
      codeOf(() =>
        sendFileToBox({
          projectRoot: s.project,
          path: "docs/note.txt",
          box: "kali-1",
          workspace: undefined,
        }),
      ),
    ).toBe("box.noExchange");
  });

  it("refuse un nom de destination invalide", async () => {
    const s = await setup();
    for (const name of ["a/b", "a\\b", "..", ".", "", "a\0b", "x".repeat(256)])
      expect(codeOf(() => send(s, "docs/note.txt", name))).toBe("box.nameInvalid");
  });

  it.skipIf(!posix)("refuse un dossier inputs qui est un lien", async () => {
    const s = await setup();
    await mkdir(join(s.base, "ailleurs"));
    await symlink(join(s.base, "ailleurs"), join(s.exchange, "inputs"));
    expect(codeOf(() => send(s, "docs/note.txt"))).toBe("box.noExchange");
    expect(existsSync(join(s.base, "ailleurs", "note.txt"))).toBe(false);
  });
});

describe("outil send_file", () => {
  const rows: LabelPrefixContainer[] = [
    { state: "running", name: "kali-1", image: "kali", workspace: "", family: "kali" },
    { state: "stopped", name: "kali-2", image: "kali", family: "kali" },
  ];
  const ctx = { parentId: null, correlation: undefined, signal: undefined };

  async function tool(allowed: string[], workspace: string) {
    const s = await setup();
    const targets = createExegolTargets({ outputRoot: () => join(s.project, "outputs") });
    targets.note("x", allowed, "p");
    const docker = {
      listLabelPrefix: async () => [
        { ...rows[0], workspace } as LabelPrefixContainer,
        rows[1] as LabelPrefixContainer,
      ],
    };
    // biome-ignore lint/suspicious/noExplicitAny: faux client limité à la liste des boîtes.
    const spec = boxToolSpecs(docker as any, targets)[0];
    return { s, spec };
  }

  it("envoie vers une boîte liée et lancée", async () => {
    const ws = (await setup()).exchange;
    const t = await tool(["kali-1"], ws);
    await writeFile(join(t.s.project, "a.txt"), "abc");
    await expect(t.spec?.run({ box: "kali-1", path: "a.txt" }, ctx)).resolves.toBe(
      "fichier envoyé : /workspace/inputs/a.txt (3 octets)",
    );
    expect(readFileSync(join(ws, "inputs", "a.txt"), "utf8")).toBe("abc");
  });

  it("refuse une boîte non liée, arrêtée ou inconnue, et une entrée invalide", async () => {
    const s0 = await setup();
    const t = await tool(["kali-2"], s0.exchange);
    await writeFile(join(t.s.project, "a.txt"), "abc");
    for (const box of ["kali-1", "kali-2", "inconnue"])
      await expect(t.spec?.run({ box, path: "a.txt" }, ctx)).rejects.toMatchObject({
        code: expect.stringMatching(/^(exegol\.containerDenied|box\.notRunning)$/),
      });
    await expect(t.spec?.run({ box: "kali-2" }, ctx)).rejects.toMatchObject({
      code: "finding.invalidInput",
    });
  });

  it("n'est pas exposé sans dossier de projet", () => {
    expect(boxToolSpecs({} as never, createExegolTargets())).toEqual([]);
  });
});

describe("politique de send_file", () => {
  it("est toujours demandé et jamais mémorisable", () => {
    expect(BOX_SEND_TOOL).toBe("mcp__box__send_file");
    const input = { box: "kali-1", path: "a.txt" };
    for (const policy of [
      DEFAULT_POLICY,
      { default: "allow" as const, rules: [{ tool: "*", decision: "allow" as const }] },
    ]) {
      const verdict = evaluatePolicy(policy, BOX_SEND_TOOL, input);
      expect(verdict.decision).toBe("ask");
      expect(isRememberable({ toolUseId: "t", tool: BOX_SEND_TOOL, input }, verdict)).toBe(false);
    }
  });
});
