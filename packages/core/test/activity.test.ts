import { describe, expect, it } from "vitest";
import {
  ACTIVITY_MAX_ACTIONS,
  applyActivity,
  classifyTool,
  type EngineEvent,
  emptyActivity,
  foldActivity,
} from "../src/index.js";

const P = "linux" as const;

describe("classifyTool", () => {
  it("lecture, recherche et écriture de fichiers (noms Claude et OpenCode)", () => {
    for (const name of ["Read", "read", "NotebookRead"]) {
      expect(classifyTool(name, { file_path: "/w/a.ts" }, P)).toEqual({
        verb: "read",
        target: { kind: "file", value: "/w/a.ts" },
      });
    }
    expect(classifyTool("read", { filePath: "/w/b.ts" }, P).target.value).toBe("/w/b.ts");
    for (const name of ["Write", "edit", "MultiEdit", "NotebookEdit"]) {
      expect(
        classifyTool(name, { file_path: "/w/a.ts", notebook_path: "/w/a.ts" }, P),
      ).toMatchObject({
        verb: "write",
        target: { kind: "file", value: "/w/a.ts" },
      });
    }
    expect(classifyTool("Grep", { path: "/w/src", pattern: "x" }, P)).toEqual({
      verb: "search",
      target: { kind: "file", value: "/w/src" },
    });
    expect(classifyTool("list", { pattern: "*.ts" }, P)).toEqual({
      verb: "search",
      target: { kind: "query", value: "*.ts" },
    });
    expect(classifyTool("Glob", { pattern: "**/*.md" }, P).target.kind).toBe("query");
  });

  it("shell : programme et arguments, plafonnés", () => {
    expect(classifyTool("Bash", { command: "ls -la /tmp" }, P)).toEqual({
      verb: "execute",
      target: { kind: "command", value: "ls -la /tmp" },
    });
    expect(classifyTool("bash", { command: "/usr/bin/git status" }, P).target.value).toBe(
      "git status",
    );
    const long = classifyTool("PowerShell", { command: `echo ${"a".repeat(500)}` }, P);
    expect(long.verb).toBe("execute");
    expect(long.target.value).toHaveLength(120);
  });

  it("curl/wget/http avec URL → fetch/host", () => {
    expect(
      classifyTool("Bash", { command: "curl -X PUT https://shop.local/api/products/12" }, P),
    ).toEqual({ verb: "fetch", target: { kind: "host", value: "shop.local" } });
    expect(classifyTool("bash", { command: "wget http://a.test:8080/x" }, P).target.value).toBe(
      "a.test:8080",
    );
    expect(classifyTool("Bash", { command: "http GET https://h.io/z" }, P).verb).toBe("fetch");
    expect(classifyTool("Bash", { command: "curl --help" }, P).verb).toBe("execute");
    expect(classifyTool("Bash", { command: "curl http://" }, P).verb).toBe("execute");
  });

  it("web, délégation, MCP et outils inconnus", () => {
    expect(classifyTool("WebFetch", { url: "https://x.org/p" }, P)).toEqual({
      verb: "fetch",
      target: { kind: "host", value: "x.org" },
    });
    expect(classifyTool("webfetch", {}, P).target.value).toBe("webfetch");
    expect(classifyTool("WebSearch", { query: "cve" }, P)).toEqual({
      verb: "search",
      target: { kind: "query", value: "cve" },
    });
    expect(classifyTool("Task", { subagent_type: "recon", description: "d" }, P)).toEqual({
      verb: "delegate",
      target: { kind: "agent", value: "recon" },
    });
    expect(classifyTool("task", { description: "faire" }, P).target.value).toBe("faire");
    expect(classifyTool("Agent", {}, P).target.value).toBe("Agent");
    expect(classifyTool("mcp__burp__send_request", {}, P)).toEqual({
      verb: "other",
      target: { kind: "tool", value: "burp" },
    });
    expect(classifyTool("Truc", {}, P)).toEqual({
      verb: "other",
      target: { kind: "tool", value: "Truc" },
    });
  });

  it("entrée malformée : jamais d'exception, valeurs non vides", () => {
    const bad = [
      null,
      undefined,
      42,
      "x",
      [],
      { command: 5 },
      { file_path: {} },
    ] as unknown as Record<string, unknown>[];
    for (const tool of ["Read", "Bash", "WebFetch", "Grep", "Task", "mcp__s__t", ""]) {
      for (const input of bad) {
        const a = classifyTool(tool, input as Record<string, unknown>, P);
        expect(a.target.value.length).toBeGreaterThan(0);
        expect(a.target.value.length).toBeLessThanOrEqual(120);
      }
    }
  });
});

let seq = 0;
function ev<T extends Record<string, unknown>>(e: T): EngineEvent {
  seq += 1;
  return {
    id: `e${seq}`,
    seq,
    ts: "t",
    runId: "r",
    parentId: null,
    ...e,
  } as unknown as EngineEvent;
}
const requested = (id: string, tool: string, input: Record<string, unknown>, extra = {}) =>
  ev({ kind: "tool.requested", toolUseId: id, tool, input, ...extra });
const result = (id: string, isError = false) =>
  ev({ kind: "tool.result", toolUseId: id, isError, output: "", truncated: false, bytes: 0 });
const decided = (id: string, decision: "allow" | "deny") =>
  ev({
    kind: "approval.decided",
    toolUseId: id,
    decision,
    source: "policy",
    reason: { code: "x", params: {} },
  });

describe("applyActivity", () => {
  it("requested puis result : pending → ok", () => {
    let s = applyActivity(emptyActivity(), requested("a", "Read", { file_path: "/w/a" }), P);
    expect(s.counts).toEqual({ total: 1, ok: 0, error: 0, denied: 0, pending: 1 });
    expect(s.actions[0]).toMatchObject({ status: "pending", phase: "recon", agentId: null });
    s = applyActivity(s, result("a"), P);
    expect(s.counts).toEqual({ total: 1, ok: 1, error: 0, denied: 0, pending: 0 });
    expect(s.targets[0]).toMatchObject({ key: "file:/w/a", reads: 1, writes: 0, status: "ok" });
    s = applyActivity(s, requested("b", "Bash", { command: "false" }, { agentId: "ag" }), P);
    s = applyActivity(s, result("b", true), P);
    expect(s.actions[1]).toMatchObject({ status: "error", phase: "action", agentId: "ag" });
    expect(s.counts.error).toBe(1);
  });

  it("allow ne change rien ; deny reste denied malgré le result", () => {
    let s = applyActivity(emptyActivity(), requested("a", "Write", { file_path: "/w/a" }), P);
    const before = s;
    expect(applyActivity(s, decided("a", "allow"), P)).toBe(before);
    s = applyActivity(s, decided("a", "deny"), P);
    expect(s.actions[0]?.status).toBe("denied");
    s = applyActivity(s, result("a"), P);
    expect(s.actions[0]?.status).toBe("denied");
    expect(s.counts).toEqual({ total: 1, ok: 0, error: 0, denied: 1, pending: 0 });
    expect(s.targets[0]?.status).toBe("denied");
  });

  it("lecture d'une cible déjà écrite → verify", () => {
    const s = foldActivity(
      [
        requested("w", "Edit", { file_path: "/w/a" }),
        result("w"),
        requested("r", "Read", { file_path: "/w/a" }),
        requested("r2", "Read", { file_path: "/w/b" }),
      ],
      P,
    );
    expect(s.actions.map((a) => a.phase)).toEqual(["action", "verify", "recon"]);
    expect(s.targets[0]).toMatchObject({ writes: 1, reads: 1, firstSeq: s.actions[0]?.seq });
    expect(applyActivity(emptyActivity(), requested("o", "Truc", {}), P).actions[0]?.phase).toBe(
      "other",
    );
  });

  it("run.started vide ; id inconnu et autres événements ignorés", () => {
    let s = foldActivity([requested("a", "Read", { file_path: "/w/a" })], P);
    expect(applyActivity(s, result("zzz"), P)).toBe(s);
    expect(applyActivity(s, decided("zzz", "deny"), P)).toBe(s);
    expect(applyActivity(s, ev({ kind: "agent.text", text: "hi" }), P)).toBe(s);
    s = applyActivity(s, ev({ kind: "run.started", prompt: "p", cwd: "/" }), P);
    expect(s).toEqual(emptyActivity());
  });

  it("plafonne à 2000 actions, compteurs inchangés", () => {
    let s = emptyActivity();
    const n = ACTIVITY_MAX_ACTIONS + 5;
    for (let i = 0; i < n; i++) s = applyActivity(s, requested(`t${i}`, "Truc", {}), P);
    expect(s.actions).toHaveLength(ACTIVITY_MAX_ACTIONS);
    expect(s.actions[0]?.toolUseId).toBe("t5");
    expect(s.counts.total).toBe(n);
    expect(s.counts.pending).toBe(n);
  });

  it("est déterministe et ne modifie pas l'état d'entrée", () => {
    const events = [requested("a", "Read", { file_path: "/w/a" }), result("a")];
    const s0 = applyActivity(emptyActivity(), events[0] as EngineEvent, P);
    const snap = JSON.stringify(s0);
    applyActivity(s0, events[1] as EngineEvent, P);
    expect(JSON.stringify(s0)).toBe(snap);
    expect(foldActivity(events, P)).toEqual(foldActivity(events, P));
  });
});
