import { createRecorder, type EngineEvent, type EventPayload } from "@redwidow/core";
import { describe, expect, it } from "vitest";
import { formatEvent, formatRunList, summarizeOutput } from "../src/format.js";

describe("formatEvent", () => {
  const r = createRecorder({ runId: "r" });
  const opts = { color: false, verbose: false };

  it("rend une ligne par événement", () => {
    const e = r.emit({
      kind: "tool.requested",
      toolUseId: "t",
      tool: "Bash",
      input: { command: "docker ps" },
    });
    expect(formatEvent(e, opts)).toBe("tool      Bash docker ps");
  });

  it("indente les outils demandés par un sous-agent", () => {
    const e = r.emit({
      kind: "tool.requested",
      toolUseId: "s",
      tool: "mcp__docker__ps",
      input: { all: true },
      agentToolUseId: "task1",
    });
    expect(formatEvent(e, opts)).toBe('tool      ↳ mcp__docker__ps {"all":true}');
  });

  it("rend les événements des sous-agents (proposition, accord, refus)", () => {
    const proposed = r.emit({
      kind: "subagents.proposed",
      proposalId: "p1",
      items: [
        { id: "s1", name: "Domaines", goal: "Énumérer" },
        { id: "s2", name: "API", goal: "Cartographier" },
      ],
    });
    expect(formatEvent(proposed, opts)).toBe("subagents proposition Domaines, API");
    expect(formatEvent(proposed, { ...opts, locale: "en" })).toBe(
      "subagents proposal Domaines, API",
    );
    const accepted = r.emit({
      kind: "subagents.decided",
      proposalId: "p1",
      decision: "accepted",
      selected: [{ id: "s2", description: "API" }],
    });
    expect(formatEvent(accepted, opts)).toBe("subagents acceptés API");
    const declined = r.emit({
      kind: "subagents.decided",
      proposalId: "p1",
      decision: "declined",
      selected: [],
      note: "pas\u0007 maintenant",
    });
    expect(formatEvent(declined, opts)).toBe("subagents refusés pas maintenant");
    expect(
      formatEvent(
        r.emit({ kind: "subagents.decided", proposalId: "p1", decision: "declined", selected: [] }),
        { ...opts, locale: "en" },
      ),
    ).toBe("subagents declined");
  });

  it("masque la sortie des processus sauf en verbose", () => {
    const e = r.emit({ kind: "process.output", stream: "stdout", line: "hello" });
    expect(formatEvent(e, opts)).toBeNull();
    expect(formatEvent(e, { ...opts, verbose: true })).toBe("stdout    hello");
  });

  it("colore seulement si demandé", () => {
    const e = r.emit({ kind: "error", code: "error.unknown", message: "boom" });
    expect(formatEvent(e, opts)).not.toContain("\x1b[");
    expect(formatEvent(e, { ...opts, color: true })).toContain("\x1b[31m");
  });

  it("résume tool.result sur une ligne côté CLI et signale la troncature", () => {
    const long = `première\n  ligne ${"x".repeat(300)}`;
    const e = r.emit({
      kind: "tool.result",
      toolUseId: "t",
      isError: false,
      output: long,
      truncated: true,
      bytes: 70_000,
    });
    const line = formatEvent(e, opts) as string;
    expect(line).not.toContain("\n");
    expect(line).toContain("première ligne xxx");
    expect(line).toContain("…");
    expect(line).toContain("[tronqué : 70000 octets]");
  });

  it("libelle les motifs et erreurs codés, et relit les textes d'anciens journaux", () => {
    const denied = r.emit({
      kind: "approval.decided",
      toolUseId: "t",
      decision: "deny",
      source: "policy",
      reason: { code: "path.sensitive", params: { path: "~/.ssh/id_rsa" } },
    });
    expect(formatEvent(denied, opts)).toBe("deny      [policy] chemin sensible : ~/.ssh/id_rsa");
    const old = r.emit({
      kind: "approval.decided",
      toolUseId: "t",
      decision: "allow",
      source: "user",
      reason: { code: "legacy", params: { text: "règle #1 allow Read" } },
    });
    expect(formatEvent(old, opts)).toBe("allow     [user] règle #1 allow Read");
    const err = r.emit({ kind: "error", code: "process.notFound", params: { binary: "docker" } });
    expect(formatEvent(err, opts)).toBe("error     binaire introuvable : docker");
  });

  it("summarizeOutput aplatit les blancs et coupe", () => {
    expect(summarizeOutput("a\n\n  b")).toBe("a b");
    expect(summarizeOutput("abcdef", 4)).toBe("abc…");
  });

  it("signale lignes coupées et lignes non journalisées", () => {
    const out = r.emit({ kind: "process.output", stream: "stdout", line: "abc", truncated: true });
    expect(formatEvent(out, { ...opts, verbose: true })).toBe("stdout    abc […]");
    const exit = r.emit({
      kind: "process.exited",
      code: 0,
      signal: null,
      durationMs: 4,
      droppedLines: 12,
    });
    expect(formatEvent(exit, opts)).toContain("12 lignes non journalisées");
  });

  it("rend chaque nouveau kind sur une ligne non vide", () => {
    const payloads: EventPayload[] = [
      { kind: "session.started", sessionId: "s", model: "m", tools: ["Read"] },
      { kind: "agent.thinking", text: "hmm", redacted: false },
      { kind: "agent.thinking", text: "", redacted: true },
      { kind: "permission.denied", toolUseId: "t", tool: "Write", message: "non" },
      {
        kind: "api.retry",
        attempt: 1,
        maxRetries: 3,
        delayMs: 5,
        errorStatus: 529,
        error: "overloaded",
      },
      { kind: "task.updated", taskId: "k", phase: "finished", status: "completed", summary: "ok" },
      { kind: "rate.limited", status: "rejected", limitType: "five_hour", utilization: 1 },
      { kind: "sink.error", message: "disque plein" },
      { kind: "journal.truncated", limitBytes: 10, droppedEvents: 3 },
      {
        kind: "run.finished",
        status: "success",
        turns: 1,
        costUsd: 0,
        result: null,
        unhandledMessages: { a: 2 },
      },
    ];
    for (const p of payloads) {
      const line = formatEvent(r.emit(p), opts);
      expect(line, p.kind).toBeTruthy();
      expect(line).not.toContain("\n");
    }
    expect(formatEvent(r.emit(payloads[3] as EventPayload), opts)).toContain("sdk-deny");
    expect(formatEvent(r.emit(payloads[9] as EventPayload), opts)).toContain(
      "2 messages non traduits",
    );
  });
});

describe("formatRunList", () => {
  it("liste un run par ligne avec son statut", () => {
    const mk = (runId: string, prompt: string, done: boolean) => {
      const rec = createRecorder({ runId });
      const out: EngineEvent[] = [];
      rec.subscribe((e) => out.push(e));
      rec.emit({ kind: "run.started", prompt, cwd: "/" });
      if (done)
        rec.emit({ kind: "run.finished", status: "success", turns: 1, costUsd: 0, result: null });
      return out;
    };
    const lines = formatRunList(
      new Map([
        ["A", mk("A", "premier", true)],
        ["B", mk("B", "second", false)],
      ]),
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^A\t.*\tsuccess\t2 événements\tpremier$/);
    expect(lines[1]).toMatch(/^B\t.*\tincomplet\t1 événements\tsecond$/);
  });
});

describe("interface anglaise", () => {
  const r = createRecorder({ runId: "en", redact: false });
  const opts = { color: false, verbose: true, locale: "en" as const };

  it("traduit motifs et annotations en conservant les données", () => {
    expect(
      formatEvent(
        r.emit({ kind: "error", code: "process.notFound", params: { binary: "français" } }),
        opts,
      ),
    ).toBe("error     binary not found: français");
    expect(
      formatEvent(
        r.emit({
          kind: "tool.result",
          toolUseId: "t",
          isError: false,
          output: "sortie française",
          truncated: true,
          bytes: 123,
        }),
        opts,
      ),
    ).toBe("result    sortie française [truncated: 123 bytes]");
    expect(
      formatEvent(
        r.emit({
          kind: "process.exited",
          code: null,
          signal: "SIGTERM",
          durationMs: 10,
          termination: "timeout",
          droppedLines: 2,
        }),
        opts,
      ),
    ).toContain("timed out · 2 lines not logged");
    expect(
      formatEvent(r.emit({ kind: "journal.truncated", limitBytes: 50, droppedEvents: 2 }), opts),
    ).toBe("journal   truncated at 50 bytes · 2 events lost");
  });

  it("traduit les listes de runs", () => {
    const e = r.emit({ kind: "run.started", prompt: "consigne conservée", cwd: "/" });
    expect(formatRunList(new Map([["en", [e]]]), "en")[0]).toMatch(
      /incomplete\t1 events\tconsigne conservée$/,
    );
  });
});
