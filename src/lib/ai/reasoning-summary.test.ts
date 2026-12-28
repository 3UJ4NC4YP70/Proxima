/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ReasoningSummaryAccumulator, readReasoningSummaryEntries } from "./reasoning-summary";

const chatChunk = (details: unknown[]) => ({
  choices: [{ delta: { reasoning_details: details }, finish_reason: null }],
});

describe("readReasoningSummaryEntries", () => {
  it("reads only explicit public summary details", () => {
    const entries = readReasoningSummaryEntries(
      chatChunk([
        { type: "reasoning.summary", summary: "Consider the options", index: 0 },
        { type: "reasoning.text", text: "private chain", index: 1 },
        { type: "reasoning.encrypted", data: "encrypted", index: 2 },
      ]),
    );
    expect(entries).toEqual([{ key: "index:0", text: "Consider the options" }]);
  });

  it("never treats raw reasoning fields as a public summary", () => {
    const raw = {
      choices: [
        {
          delta: {
            reasoning: "private raw reasoning",
            reasoning_content: "private raw reasoning",
            reasoning_details: [{ type: "reasoning.text", text: "also private" }],
          },
        },
      ],
    };
    expect(readReasoningSummaryEntries(raw)).toEqual([]);
  });

  it("accepts Responses summary deltas but not duplicate done snapshots", () => {
    expect(
      readReasoningSummaryEntries({
        type: "response.reasoning_summary_text.delta",
        item_id: "reasoning-1",
        summary_index: 0,
        delta: "A public ",
      }),
    ).toEqual([{ key: "response:reasoning-1:0", text: "A public " }]);
    expect(
      readReasoningSummaryEntries({
        type: "response.reasoning_summary_text.done",
        item_id: "reasoning-1",
        summary_index: 0,
        text: "A public summary",
      }),
    ).toEqual([]);
  });
});

describe("ReasoningSummaryAccumulator", () => {
  it("concatenates fragments and emits only the suffix of repeated snapshots", () => {
    const accumulator = new ReasoningSummaryAccumulator();
    expect(accumulator.push({ key: "index:0", text: "Consider" })).toBe("Consider");
    expect(accumulator.push({ key: "index:0", text: "ing the options" })).toBe("ing the options");
    expect(accumulator.push({ key: "index:0", text: "Considering the options" })).toBe("");
    expect(accumulator.push({ key: "index:0", text: "Considering the options carefully" })).toBe(
      " carefully",
    );
  });

  it("keeps separate summary parts independent", () => {
    const accumulator = new ReasoningSummaryAccumulator();
    expect(accumulator.push({ key: "index:0", text: "First" })).toBe("First");
    expect(accumulator.push({ key: "index:1", text: "Second" })).toBe("Second");
    expect(accumulator.push({ key: "index:0", text: "First " })).toBe(" ");
  });
});
