import { afterEach, describe, expect, it, vi } from "vitest";
import { ThinkingEngine } from "./ThinkingEngine.js";
import { ThinkingEventManager } from "./ThinkingEventManager.js";
import { ThinkingExecutionTracker } from "./ThinkingExecutionTracker.js";
import { normalizeThinkingEvent } from "./ThinkingResponseBridge.js";
import { thinkingActivityFromStatus } from "./ThinkingActivityDetector.js";
import { thinkingActivityFromAgentStep } from "./ThinkingAgentBridge.js";
import { thinkingActivityForTool } from "./ThinkingToolBridge.js";
import { formatThinkingDuration } from "./ThinkingUtils.js";

const engines = [];
function makeEngine() {
  const engine = new ThinkingEngine();
  engines.push(engine);
  return engine;
}

afterEach(() => {
  while (engines.length) engines.pop().dispose();
});

describe("thinking event integration", () => {
  it("normalizes public events and never returns raw reasoning", () => {
    expect(normalizeThinkingEvent({ event: "reasoning", data: { text: "secret" } })).toEqual({
      type: "ignored",
    });
    expect(
      normalizeThinkingEvent({ event: "reasoning-summary", data: { text: "secret" } }),
    ).toEqual({ type: "ignored" });
    expect(
      normalizeThinkingEvent({ event: "thinking-summary", data: { text: "Public summary" } }),
    ).toEqual({ type: "summary", text: "Public summary" });
    expect(normalizeThinkingEvent({ event: "token", data: { text: "Answer" } })).toEqual({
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
    const engine = makeEngine();
    async function* events() {
      yield { event: "status", data: { state: "thinking", message: "$ npm test" } };
      yield { event: "thinking-summary", data: { text: "Public summary" } };
      yield {
        event: "done",
        data: { thinkingMs: 1_200, latencyMs: 9_000 },
      };
    }

    const snapshot = await engine.attach(events(), { sessionId: "run-1" });
    expect(snapshot.status).toBe("complete");
    expect(snapshot.summary).toBe("Public summary");
    expect(snapshot.activities).toHaveLength(1);
    expect(snapshot.activities[0].label).toBe("Executing tools");
    expect(snapshot.elapsedMs).toBe(1_200);
    expect(formatThinkingDuration(snapshot.elapsedMs)).toBe("1 second");
  });

  it("keeps sessions and concurrent tool calls independent and bounded", () => {
    const engine = makeEngine();
    engine.start("one");
    engine.start("two");
    const first = thinkingActivityForTool("run_command", "shared-call", "started");
    const second = thinkingActivityForTool("repository_read", "shared-call", "started");
    engine.handleEvent({ type: "activity", activity: first }, { sessionId: "one" });
    engine.handleEvent({ type: "activity", activity: first }, { sessionId: "one" });
    engine.handleEvent({ type: "activity", activity: second }, { sessionId: "one" });
    engine.handleEvent({ type: "activity", activity: first }, { sessionId: "two" });

    const one = engine.getSnapshot("one");
    const two = engine.getSnapshot("two");
    expect(one.activities).toHaveLength(2);
    expect(one.execution.activeCount).toBe(2);
    expect(two.activities).toHaveLength(1);
    expect(two.execution.activeCount).toBe(1);

    engine.cancel("one");
    expect(engine.getSnapshot("one").status).toBe("cancelled");
    expect(engine.getSnapshot("two").status).toBe("thinking");
  });

  it("deduplicates paired status and thinking-activity events", () => {
    const engine = makeEngine();
    engine.start("paired");
    const data = { message: "$ npm test", activityId: "activity-paired" };
    const activity = thinkingActivityFromStatus(data.message, data);

    engine.handleEvent({ event: "status", data }, { sessionId: "paired" });
    engine.handleEvent(
      { event: "thinking-activity", data: { activity } },
      { sessionId: "paired" },
    );

    expect(engine.getSnapshot("paired").activities).toHaveLength(1);
    expect(engine.getSnapshot("paired").activities[0].label).toBe("Executing tools");
  });

  it("deduplicates events per session and tracks tool completion", () => {
    const manager = new ThinkingEventManager();
    const activity = thinkingActivityForTool("run_command", "call-1", "started");
    const received = [];
    const unsubscribe = manager.bus.on("activity", (event) => received.push(event));

    expect(manager.publish(activity, { sessionId: "one" })).toBe(true);
    expect(manager.publish(activity, { sessionId: "one" })).toBe(false);
    expect(manager.publish(activity, { sessionId: "two" })).toBe(true);
    expect(received).toHaveLength(2);
    unsubscribe();

    const tracker = new ThinkingExecutionTracker();
    tracker.start(activity);
    expect(tracker.snapshot().activeCount).toBe(1);
    tracker.finish({ ...activity, status: "completed" });
    expect(tracker.snapshot().activeCount).toBe(0);
    tracker.dispose();
    manager.clear();
  });

  it("appends public summary chunks without losing meaningful spaces", () => {
    const engine = makeEngine();
    engine.start("chunks");
    for (const text of ["Consider", " ing", "!"]) {
      engine.handleEvent(
        { event: "thinking-summary", data: { text } },
        { sessionId: "chunks" },
      );
    }
    expect(engine.getSnapshot("chunks").summary).toBe("Consider ing!");
  });

  it("keeps agent activity ids stable and rejects arbitrary provider labels", () => {
    const started = thinkingActivityFromStatus("Step 1 of 2: private step title", {
      stepId: "step-1",
      toolCallId: "call-1",
      toolName: "repository_read",
    });
    const completed = thinkingActivityFromAgentStep({
      id: "step-1",
      status: "completed",
      toolCall: { id: "call-1", toolName: "repository_read", args: { path: "secret" } },
    });

    expect(started.id).toBe(completed.id);
    expect(completed.label).toBe("Inspecting sources");
    expect(JSON.stringify(completed)).not.toContain("secret");
    expect(thinkingActivityFromStatus("Step 1 of 3: synthetic milestone")).toBeNull();
    expect(
      normalizeThinkingEvent({
        event: "thinking-activity",
        data: {
          activity: {
            id: "unsafe",
            kind: "process",
            label: "private chain of thought",
            status: "progress",
          },
        },
      }),
    ).toBeNull();
  });

  it("stops session timers on terminal events and restarts cleanly", () => {
    vi.useFakeTimers();
    try {
      const engine = makeEngine();
      engine.start("done");
      engine.start("error");
      engine.start("cancel");
      expect(vi.getTimerCount()).toBe(3);

      engine.handleEvent(
        { event: "done", data: { thinkingMs: 1_200 } },
        { sessionId: "done" },
      );
      engine.handleEvent(
        { event: "error", data: { code: "bad_response" } },
        { sessionId: "error" },
      );
      engine.cancel("cancel");

      expect(engine.getSnapshot("done").status).toBe("complete");
      expect(engine.getSnapshot("error").status).toBe("error");
      expect(engine.getSnapshot("cancel").status).toBe("cancelled");
      expect(vi.getTimerCount()).toBe(0);

      engine.start("done");
      expect(engine.getSnapshot("done").status).toBe("thinking");
      expect(vi.getTimerCount()).toBe(1);
      engine.cancel("done");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });


  it("cancels a pending async stream and closes its iterator", async () => {
    const engine = makeEngine();
    let closed = false;
    const iterable = {
      [Symbol.asyncIterator]() {
        return {
          next: () => new Promise(() => {}),
          return: () => {
            closed = true;
            return Promise.resolve({ done: true });
          },
        };
      },
    };

    const attached = engine.attach(iterable, { sessionId: "pending" });
    engine.cancel("pending");
    const snapshot = await attached;
    expect(snapshot.status).toBe("cancelled");
    expect(closed).toBe(true);
  });

});
