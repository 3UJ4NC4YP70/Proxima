/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./stream-chat";
import { CognitionOrchestrator } from "@/lib/cognition/CognitionOrchestrator";
import type { ThinkingSnapshot } from "./chat-state";

const sse = (...events: [string, unknown][]) =>
  new Response(
    events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } },
  );

afterEach(() => vi.unstubAllGlobals());

describe("use-chat thinking wiring e2e", () => {
  it("accumulates thinking-summary text into the cognition snapshot", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          ["thinking-summary", { text: "Consider" }],
          ["thinking-summary", { text: " the options" }],
          ["token", { text: "Answer" }],
          ["done", { messageId: "m1", latencyMs: 120, source: "mock" }],
        ),
      ),
    );

    const orchestrator = new CognitionOrchestrator();
    const assistantId = "msg-1";
    orchestrator.start(assistantId);

    const snapshots: ThinkingSnapshot[] = [];
    orchestrator.subscribe(assistantId, (s: ThinkingSnapshot) => snapshots.push(s));

    await streamChat(
      { message: "Hi" },
      {
        signal: undefined,
        // stream-chat calls onThinkingEvent for every SSE event, including
        // thinking-summary, so only this handler is wired (matching use-chat).
        onThinkingEvent: (event) => orchestrator.handleEvent(event, { sessionId: assistantId }),
        onText: vi.fn(),
        onDone: vi.fn(),
        onError: vi.fn(),
        onAbort: vi.fn(),
      },
    );

    orchestrator.dispose();

    const last = snapshots[snapshots.length - 1];
    expect(last.summary).toBe("Consider the options");
    expect(last.status).toBe("complete");
    // The summary must appear in a snapshot before completion.
    const sawSummary = snapshots.some((s: ThinkingSnapshot) => s.summary === "Consider the options");
    expect(sawSummary).toBe(true);
  });

  it("accumulates reasoning text as a fallback when no summary is available", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          ["thinking-reasoning", { text: "Analyzing" }],
          ["thinking-reasoning", { text: " the request" }],
          ["token", { text: "Answer" }],
          ["done", { messageId: "m2", latencyMs: 100, source: "mock" }],
        ),
      ),
    );

    const orchestrator = new CognitionOrchestrator();
    const assistantId = "msg-2";
    orchestrator.start(assistantId);

    const snapshots: ThinkingSnapshot[] = [];
    orchestrator.subscribe(assistantId, (s: ThinkingSnapshot) => snapshots.push(s));

    await streamChat(
      { message: "Hi" },
      {
        signal: undefined,
        onThinkingEvent: (event) => orchestrator.handleEvent(event, { sessionId: assistantId }),
        onText: vi.fn(),
        onDone: vi.fn(),
        onError: vi.fn(),
        onAbort: vi.fn(),
      },
    );

    orchestrator.dispose();

    const last = snapshots[snapshots.length - 1];
    // No summary was sent, so reasoning text fills the viewport.
    expect(last.summary).toBe("");
    expect(last.reasoning).toBe("Analyzing the request");
    expect(last.status).toBe("complete");
  });

  it("clears reasoning text when a summary arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          ["thinking-reasoning", { text: "Raw thought" }],
          ["thinking-summary", { text: "Clean summary" }],
          ["token", { text: "Answer" }],
          ["done", { messageId: "m3", latencyMs: 100, source: "mock" }],
        ),
      ),
    );

    const orchestrator = new CognitionOrchestrator();
    const assistantId = "msg-3";
    orchestrator.start(assistantId);

    const snapshots: ThinkingSnapshot[] = [];
    orchestrator.subscribe(assistantId, (s: ThinkingSnapshot) => snapshots.push(s));

    await streamChat(
      { message: "Hi" },
      {
        signal: undefined,
        onThinkingEvent: (event) => orchestrator.handleEvent(event, { sessionId: assistantId }),
        onText: vi.fn(),
        onDone: vi.fn(),
        onError: vi.fn(),
        onAbort: vi.fn(),
      },
    );

    orchestrator.dispose();

    const last = snapshots[snapshots.length - 1];
    // Summary takes priority; reasoning is cleared once summary is present.
    expect(last.summary).toBe("Clean summary");
    expect(last.reasoning).toBe("");
  });
});
