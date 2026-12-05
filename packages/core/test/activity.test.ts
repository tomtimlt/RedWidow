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
        detail: null,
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
      detail: null,
    });
    expect(classifyTool("list", { pattern: "*.ts" }, P)).toEqual({
      verb: "search",
      target: { kind: "query", value: "*.ts" },
      detail: null,
    });
    expect(classifyTool("Glob", { pattern: "**/*.md" }, P).target.kind).toBe("query");
  });

  it("shell : programme et arguments, plafonnés", () => {
    expect(classifyTool("Bash", { command: "ls -la /tmp" }, P)).toEqual({
      verb: "execute",
      target: { kind: "command", value: "ls -la /tmp" },
      detail: null,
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
    ).toEqual({
      verb: "fetch",
      target: { kind: "host", value: "shop.local" },
      detail: "PUT /api/products/12",
    });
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
      detail: "GET /p",
    });
    expect(classifyTool("webfetch", {}, P).target.value).toBe("webfetch");
    expect(classifyTool("WebSearch", { query: "cve" }, P)).toEqual({
      verb: "search",
      target: { kind: "query", value: "cve" },
      detail: null,
    });
    expect(classifyTool("Task", { subagent_type: "recon", description: "d" }, P)).toEqual({
      verb: "delegate",
      target: { kind: "agent", value: "recon" },
      detail: "d",
    });
    expect(classifyTool("task", { description: "faire" }, P).target.value).toBe("faire");
    expect(classifyTool("Agent", {}, P).target.value).toBe("Agent");
    expect(classifyTool("mcp__burp__send_request", {}, P)).toEqual({
      verb: "other",
      target: { kind: "tool", value: "burp" },
      detail: "send_request",
    });
    expect(classifyTool("Truc", {}, P)).toEqual({
      verb: "other",
      target: { kind: "tool", value: "Truc" },
      detail: null,
    });
  });

  it("detail des fetch shell : méthode et chemin", () => {
    const d = (command: string) => classifyTool("Bash", { command }, P);
    const put = d("curl -X PUT https://shop.local/api/products/12 -d '{\"price\":1}'");
    expect(put).toMatchObject({ verb: "fetch", target: { value: "shop.local" } });
    expect(put.detail).toBe("PUT /api/products/12");
    expect(d("curl -XPATCH https://h/a").detail).toBe("PATCH /a");
    expect(d("curl --request=DELETE https://h/a").detail).toBe("DELETE /a");
    expect(d("curl --request delete https://h/a").detail).toBe("DELETE /a");
    expect(d("curl -d x https://h/a?b=1").detail).toBe("POST /a?b=1");
    expect(d("curl --json '{}' https://h/a").detail).toBe("POST /a");
    expect(d("curl -F f=@x https://h/a").detail).toBe("POST /a");
    expect(d("curl https://h/a#frag").detail).toBe("GET /a");
    expect(d("wget https://h/").detail).toBe("GET /");
    expect(d("wget https://h").detail).toBe("GET /");
    expect(d("wget --method=PUT https://h/x").detail).toBe("PUT /x");
    expect(d("wget --post-data=a=1 https://h/x").detail).toBe("POST /x");
    expect(d("http PUT https://h/x").detail).toBe("PUT /x");
    expect(d("curl https://h/a").detail).toBe("GET /a");
  });

  it("fetch détecté dans tous les segments et après affectations", () => {
    const a = classifyTool("Bash", { command: "cd shop && curl https://shop.local/api" }, P);
    expect(a).toMatchObject({ verb: "fetch", target: { kind: "host", value: "shop.local" } });
    expect(a.detail).toBe("GET /api");
    const b = classifyTool("Bash", { command: "FOO=1 curl -X POST https://h.io/z" }, P);
    expect(b).toMatchObject({ verb: "fetch", target: { value: "h.io" }, detail: "POST /z" });
    expect(classifyTool("Bash", { command: "ls | curl -d @- https://h.io/in" }, P).detail).toBe(
      "POST /in",
    );
    const none = classifyTool("Bash", { command: "cd x && ls" }, P);
    expect(none).toMatchObject({ verb: "execute", target: { value: "cd x" }, detail: null });
  });

  it("detail : plafonné, jamais vide, null hors fetch/MCP/délégation", () => {
    const long = classifyTool("Bash", { command: `curl https://h/${"a".repeat(500)}` }, P);
    expect(long.detail).toHaveLength(120);
    expect(classifyTool("WebFetch", {}, P).detail).toBeNull();
    expect(classifyTool("Task", { subagent_type: "recon" }, P).detail).toBeNull();
    expect(classifyTool("Task", { description: "faire" }, P).detail).toBeNull();
    expect(classifyTool("mcp__burp", {}, P).detail).toBeNull();
    expect(classifyTool("Write", { file_path: "/w/a" }, P).detail).toBeNull();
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

describe("classifyTool : cibles réseau des outils MCP (ADR 0055)", () => {
  it("nmap_scan : premier hôte en cible, les autres dans more", () => {
    expect(
      classifyTool("mcp__kali__nmap_scan", { target: "10.0.0.5 example.com", ports: "80" }, P),
    ).toEqual({
      verb: "execute",
      target: { kind: "host", value: "10.0.0.5" },
      detail: "nmap_scan",
      more: [{ kind: "host", value: "example.com" }],
    });
  });

  it("plafonne les hôtes supplémentaires à 5", () => {
    const target = Array.from({ length: 10 }, (_, i) => `10.0.0.${i + 1}`).join(" ");
    const a = classifyTool("mcp__kali__nmap_scan", { target }, P);
    expect(a.target.value).toBe("10.0.0.1");
    expect(a.more).toHaveLength(5);
  });

  it("gobuster, execute_command, exec", () => {
    expect(
      classifyTool("mcp__kali__gobuster_scan", { url: "https://shop.local/admin" }, P),
    ).toMatchObject({ target: { kind: "host", value: "shop.local" }, detail: "gobuster_scan" });
    expect(
      classifyTool(
        "mcp__kali__execute_command",
        { command: "curl -s https://api.test/x | head" },
        P,
      ),
    ).toMatchObject({
      verb: "execute",
      target: { kind: "host", value: "api.test" },
      detail: "curl -s https://api.test/x | head",
    });
    expect(
      classifyTool("mcp__exegol__exec", { container: "c", argv: ["nmap", "-sV", "10.1.1.1"] }, P),
    ).toMatchObject({
      target: { kind: "host", value: "10.1.1.1" },
      detail: "nmap -sV 10.1.1.1",
    });
  });

  it("requête HTTP MCP : verbe fetch", () => {
    expect(classifyTool("mcp__web__read_url", { url: "https://a.test/p" }, P)).toMatchObject({
      verb: "fetch",
      target: { kind: "host", value: "a.test" },
      detail: "read_url",
    });
  });

  it("outils sans hôte : cible tool inchangée", () => {
    for (const [tool, server, detail] of [
      ["mcp__kali__list_containers", "kali", "list_containers"],
      ["mcp__desk__mission_context", "desk", "mission_context"],
      ["mcp__projectfiles__read_project_file", "projectfiles", "read_project_file"],
    ] as const) {
      expect(classifyTool(tool, { path: "a.txt" }, P)).toEqual({
        verb: "other",
        target: { kind: "tool", value: server },
        detail,
      });
    }
  });

  it("seul l'hôte est retenu : identifiants d'URL absents de la cible et du détail", () => {
    const a = classifyTool("mcp__kali__gobuster_scan", { url: "https://u:p@h.test/" }, P);
    expect(a.target.value).toBe("h.test");
    const b = classifyTool(
      "mcp__kali__execute_command",
      { command: "curl https://u:secret@h.test/x" },
      P,
    );
    expect(b.target.value).toBe("h.test");
    expect(b.detail).not.toContain("secret");
  });

  it("cible non résolue (-iL) : pas d'hôte inventé, repli sur tool", () => {
    expect(
      classifyTool("mcp__kali__nmap_scan", { target: "", additional_args: "-iL hosts.txt" }, P),
    ).toEqual({
      verb: "other",
      target: { kind: "tool", value: "kali" },
      detail: "nmap_scan",
    });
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

  it("appel multi-hôtes : une action par hôte, statut partagé, compteurs comptés une fois", () => {
    let s = applyActivity(
      emptyActivity(),
      requested("m", "mcp__kali__nmap_scan", { target: "10.0.0.5 example.com" }),
      P,
    );
    expect(s.actions.map((a) => a.targetKey)).toEqual(["host:10.0.0.5", "host:example.com"]);
    expect(s.actions.every((a) => a.toolUseId === "m" && a.status === "pending")).toBe(true);
    expect(s.counts).toEqual({ total: 1, ok: 0, error: 0, denied: 0, pending: 1 });
    s = applyActivity(s, result("m", true), P);
    expect(s.actions.map((a) => a.status)).toEqual(["error", "error"]);
    expect(s.targets.map((t) => t.status)).toEqual(["error", "error"]);
    expect(s.counts).toEqual({ total: 1, ok: 0, error: 1, denied: 0, pending: 0 });

    let d = applyActivity(
      emptyActivity(),
      requested("n", "mcp__kali__nmap_scan", { target: "10.0.0.5 example.com" }),
      P,
    );
    d = applyActivity(d, decided("n", "deny"), P);
    d = applyActivity(d, result("n"), P);
    expect(d.actions.map((a) => a.status)).toEqual(["denied", "denied"]);
    expect(d.counts).toEqual({ total: 1, ok: 0, error: 0, denied: 1, pending: 0 });
  });
});
