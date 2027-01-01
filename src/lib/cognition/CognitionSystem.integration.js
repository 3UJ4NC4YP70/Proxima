/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { afterEach, describe, expect, it } from "vitest";
import { CognitionOrchestrator } from "./CognitionOrchestrator.js";
import { normalizeCognitionEvent } from "./ActivityResolver.js";
import { thinkingActivityFromStatus } from "./ActivityResolver.js";
import { thinkingActivityForTool } from "./ToolConnector.js";
import { thinkingActivityFromAgentStep } from "./AgentConnector.js";
import { formatCognitionDuration, sanitizePublicCognitionActivity } from "./SharedHelpers.js";

const orchestrators = [];
function makeOrchestrator() {
  const orchestrator = new CognitionOrchestrator();
  orchestrators.push(orchestrator);
  return orchestrator;
}

afterEach(() => {
  while (orchestrators.length) orchestrators.pop().dispose();
});

describe("cognition system integration", () => {
  it("normalizes public events and never returns raw reasoning", () => {
    expect(normalizeCognitionEvent({ event: "reasoning", data: { text: "secret" } })).toEqual({
      type: "ignored",
    });
    expect(
      normalizeCognitionEvent({ event: "reasoning-summary", data: { text: "secret" } }),
    ).toEqual({ type: "ignored" });
    expect(
      normalizeCognitionEvent({ event: "thinking-summary", data: { text: "Public summary" } }),
    ).toEqual({ type: "summary", text: "Public summary" });
    expect(normalizeCognitionEvent({ event: "token", data: { text: "Answer" } })).toEqual({
      type: "respond",
    });
  });

  it("turns real status and tool events into argument-free labels", () => {
    const status = thinkingActivityFromStatus("$ npm test --secret-token", {
      toolId: "command-1",
    });
    expect(status.label).toBe("Executing tools");
    expect(status.label).not.toContain("npm");
    expect(status.label).not.toContain("secret");

    const tool = thinkingActivityForTool("repository_read", "call-1", "started");
    expect(tool).toMatchObject({
      kind: "source",
      label: "Inspecting sources",
      toolId: "call-1",
    });
    expect(JSON.stringify(tool)).not.toContain("private");
  });

  it("consumes a real async event iterable through completion", async () => {
    const orchestrator = makeOrchestrator();
    async function* events() {
      yield { event: "status", data: { state: "thinking", message: "$ npm test" } };
      yield { event: "thinking-summary", data: { text: "Public summary" } };
      yield { event: "done", data: { thinkingMs: 1_200, latencyMs: 9_000 } };
    }

    const snapshot = await orchestrator.attach(events(), { sessionId: "run-1" });
    expect(snapshot.status).toBe("complete");
    expect(snapshot.summary).toBe("Public summary");
    expect(snapshot.activities).toHaveLength(1);
    expect(snapshot.activities[0].label).toBe("Executing tools");
    expect(snapshot.elapsedMs).toBe(1_200);
    expect(formatCognitionDuration(snapshot.elapsedMs)).toBe("1 second");
  });

  it("accumulates streaming thinking-summary chunks into the snapshot", () => {
    const orchestrator = makeOrchestrator();
    orchestrator.start("run");
    // Exactly the shape stream-chat passes to onThinkingSummary → orchestrator.
    orchestrator.handleEvent(
      { event: "thinking-summary", data: { text: "First part " } },
      { sessionId: "run" },
    );
    orchestrator.handleEvent(
      { event: "thinking-summary", data: { text: "and the rest" } },
      { sessionId: "run" },
    );
    const snapshot = orchestrator.getSnapshot("run");
    expect(snapshot.summary).toBe("First part and the rest");
    expect(snapshot.status).toBe("thinking");
  });

  it("keeps sessions and concurrent tool calls independent and bounded", () => {
    const orchestrator = makeOrchestrator();
    orchestrator.start("one");
    orchestrator.start("two");
    const first = thinkingActivityForTool("run_command", "shared-call", "started");
    const second = thinkingActivityForTool("repository_read", "shared-call", "started");
    orchestrator.handleEvent({ event: "thinking-activity", data: { activity: first } }, { sessionId: "one" });
    orchestrator.handleEvent({ event: "thinking-activity", data: { activity: second } }, { sessionId: "two" });

    const one = orchestrator.getSnapshot("one");
    const two = orchestrator.getSnapshot("two");
    expect(one.activities).toHaveLength(1);
    expect(two.activities).toHaveLength(1);
    expect(one.activities[0].toolId).toBe("shared-call");
    expect(two.activities[0].toolId).toBe("shared-call");
    expect(one.activeToolIds).toEqual(["shared-call"]);
  });

  it("maps real agent steps to safe activities without step titles", () => {
    const step = {
      id: "s1",
      title: "Inspect the repository",
      status: "completed",
      toolCall: { id: "call-1", toolName: "repository_read", args: {} },
    };
    const activity = thinkingActivityFromAgentStep(step, 0);
    expect(activity).toMatchObject({ kind: "source", label: "Inspecting sources", status: "completed" });
    // The sanitized form (what crosses to the browser) never carries the tool name.
    expect(JSON.stringify(sanitizePublicCognitionActivity(activity))).not.toContain("repository");
  });

  it("cancels an in-flight session cleanly", () => {
    const orchestrator = makeOrchestrator();
    orchestrator.start("run");
    orchestrator.handleEvent({ event: "thinking-activity", data: { activity: thinkingActivityForTool("run_command", "c1", "started") } }, { sessionId: "run" });
    const snapshot = orchestrator.cancel("run");
    expect(snapshot.status).toBe("cancelled");
  });
});
