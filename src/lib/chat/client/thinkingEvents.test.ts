/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  appendActivityEvent,
  appendThinkingText,
  completeActivityEvents,
  setThinkingDuration,
  thinkingActivityFromStatus,
  thinkingEventsFromMessage,
  upsertThinkingEvent,
} from "./thinkingEvents";

describe("thinkingEvents", () => {
  it("streams public summary fragments into one chronological thought", () => {
    let events = appendThinkingText([], "Consider");
    events = appendThinkingText(events, " the options");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "thinking",
      text: "Consider the options",
      status: "streaming",
    });
  });

  it("keeps search and tool updates in order without duplicating a keyed row", () => {
    let events = appendThinkingText([], "Public summary");
    events = appendActivityEvent(events, {
      key: "search-1",
      kind: "search",
      label: 'Searched for "potato"',
      status: "streaming",
    });
    expect(events.map((event) => event.kind)).toEqual(["thinking", "search"]);
    expect(events[0]?.status).toBe("complete");

    events = upsertThinkingEvent(events, {
      key: "search-1",
      kind: "search",
      label: 'Searched for "potato"',
      status: "complete",
      durationMs: 250,
    });
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ status: "complete", durationMs: 250 });

    events = appendActivityEvent(events, {
      key: "tool-1",
      kind: "tool",
      label: "Tool: read_file",
      status: "streaming",
    });
    expect(events.map((event) => event.kind)).toEqual([
      "thinking",
      "search",
      "tool",
    ]);
  });

  it("assigns first-answer timing only to the active thought", () => {
    const events = [
      {
        id: "old",
        kind: "thinking" as const,
        label: "Thinking...",
        text: "Earlier",
        status: "complete" as const,
      },
      {
        id: "new",
        kind: "thinking" as const,
        label: "Thinking...",
        text: "Current",
        status: "streaming" as const,
      },
    ];
    const timed = setThinkingDuration(events, 1200);
    expect(timed[0]?.durationMs).toBeUndefined();
    expect(timed[1]?.durationMs).toBe(1200);
  });

  it("closes active entries on cancellation without inventing text", () => {
    const events = appendThinkingText([], "Public summary");
    const stopped = completeActivityEvents(events, "stopped", 900);
    expect(stopped[0]).toMatchObject({
      status: "stopped",
      durationMs: 900,
      text: "Public summary",
    });
  });

  it("accepts real command/file statuses but ignores generic progress", () => {
    expect(thinkingActivityFromStatus("$ npm test")?.kind).toBe("tool");
    expect(
      thinkingActivityFromStatus("Writing file 2 of 3: src/app.js")?.kind,
    ).toBe("tool");
    expect(thinkingActivityFromStatus("Planning task steps…")).toBeUndefined();
    expect(thinkingActivityFromStatus("Step 1 of 4: Inspect")).toBeUndefined();
    expect(
      thinkingActivityFromStatus("Continuing the project…"),
    ).toBeUndefined();
    const legacy = thinkingEventsFromMessage({
      status: "streaming",
      statusMessage: "Planning task steps…",
    });
    expect(legacy).toHaveLength(1);
    expect(legacy[0]).toMatchObject({ kind: "thinking", text: "" });
  });

  it("adapts only public legacy fields and never raw reasoning", () => {
    const events = thinkingEventsFromMessage({
      status: "streaming",
      reasoningSummary: "Public summary",
      reasoning: "Private chain",
    } as Parameters<typeof thinkingEventsFromMessage>[0]);
    expect(events[0]?.text).toBe("Public summary");
    expect(JSON.stringify(events)).not.toContain("Private chain");
  });
});
