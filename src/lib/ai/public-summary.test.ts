// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PublicSummaryAccumulator, readPublicSummary } from "./public-summary";

const chatChunk = (delta: Record<string, unknown>) => ({
  choices: [{ delta, finish_reason: null }],
});

describe("public reasoning summaries", () => {
  it("accepts only explicitly public summary fields", () => {
    const chunks = readPublicSummary(
      chatChunk({
        reasoning_content: "private raw reasoning",
        reasoning_details: [
          { type: "reasoning.summary", summary: "Consider", index: 0 },
          { type: "reasoning.text", text: "private detail", index: 1 },
          { type: "reasoning.encrypted", data: "private encrypted detail", index: 2 },
        ],
      }),
    );
    expect(chunks).toEqual([{ key: "index:0", text: "Consider" }]);
  });

  it("reconciles fragments and repeated snapshots", () => {
    const accumulator = new PublicSummaryAccumulator();
    expect(accumulator.push({ key: "index:0", text: "Consider" })).toBe("Consider");
    expect(accumulator.push({ key: "index:0", text: "Consider" })).toBe("");
    expect(accumulator.push({ key: "index:0", text: "Considering the options" })).toBe(
      "ing the options",
    );
    const fragments = new PublicSummaryAccumulator();
    expect(fragments.push({ key: "index:0", text: "Consider" })).toBe("Consider");
    expect(fragments.push({ key: "index:0", text: "ing" })).toBe("ing");
    expect(fragments.push({ key: "index:0", text: " the options" })).toBe(" the options");
  });

  it("reads Responses API summary deltas without reading raw reasoning", () => {
    expect(
      readPublicSummary({
        type: "response.reasoning_summary_text.delta",
        item_id: "item-1",
        summary_index: 0,
        delta: "Public summary",
      }),
    ).toEqual([{ key: "response:item-1:0", text: "Public summary" }]);
    expect(
      readPublicSummary({ type: "response.reasoning_text.delta", delta: "private" }),
    ).toEqual([]);
  });
});
