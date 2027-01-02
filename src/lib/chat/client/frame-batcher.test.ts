/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { FrameBatcher } from "./frame-batcher";

function setup() {
  const flushed: string[] = [];
  const frames: (() => void)[] = [];
  const batcher = new FrameBatcher(
    (t) => flushed.push(t),
    (cb) => frames.push(cb),
    () => {},
  );
  const runFrame = () => frames.splice(0).forEach((f) => f());
  return { batcher, flushed, frames, runFrame };
}

describe("FrameBatcher", () => {
  it("delivers many pieces as ONE update per tick", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    for (const piece of ["Hel", "lo\n", "wor", "ld\n"]) batcher.push(piece);
    expect(frames).toHaveLength(1); // only one tick scheduled
    expect(flushed).toEqual([]);
    runFrame();
    expect(flushed).toEqual(["Hello\nworld\n"]); // short lines pack into the tick's budget
    batcher.push("!");
    runFrame();
    expect(flushed).toEqual(["Hello\nworld\n", "!"]);
  });

  it("releases one line at a time, waiting for budget between lines", () => {
    const { batcher, flushed, runFrame } = setup();
    const l1 = "First line of the reply here.\n";
    const l2 = "Second line follows right after.\n";
    const l3 = "Third line completes the set.\n";
    batcher.push(l1 + l2 + l3);
    runFrame();
    expect(flushed).toEqual([l1]); // exactly one line on the first tick
    runFrame();
    expect(flushed).toEqual([l1, l2]);
    batcher.flush();
    expect(flushed.join("")).toBe(l1 + l2 + l3);
  });

  it("holds a complete line briefly until the budget covers it — no mid-line dump", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    const line = "x".repeat(59) + "\n"; // 60 chars: more than one tick banks
    batcher.push(line);
    runFrame();
    expect(flushed).toEqual([]); // held whole, not sliced
    expect(frames).toHaveLength(1); // still pacing
    runFrame();
    expect(flushed).toEqual([line]); // lands intact once budget covers it
  });

  it("flows a partial line promptly in paced slices", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("Hello wor");
    runFrame();
    expect(flushed).toEqual(["Hello wor"]); // fits the budget: out first tick
    batcher.push("ld, this line is done\nNext par");
    runFrame();
    // Remaining budget also flows the already-buffered partial start.
    expect(flushed).toEqual(["Hello wor", "ld, this line is done\nNext par"]);
  });

  it("flows long paragraphs in small paced slices, not whole sentences", () => {
    const { batcher, flushed, runFrame } = setup();
    const text =
      "The first sentence lands here right now. The second sentence follows right behind it. The third one keeps going. A fourth sentence rounds the paragraph out.";
    batcher.push(text);

    runFrame();
    // Appears on the first tick, paced — one small word-snapped slice.
    expect(flushed).toHaveLength(1);
    expect(flushed[0].length).toBeLessThanOrEqual(72);
    expect(flushed[0].endsWith(" ")).toBe(true);

    batcher.flush();
    expect(flushed.join("")).toBe(text);
    expect(flushed.length).toBeGreaterThan(1);
  });

  it("paces short bursts smoothly instead of dumping them", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("Short. ");
    runFrame();
    expect(flushed).toEqual(["Short. "]);
    batcher.push("A much longer sentence follows here. ");
    runFrame();
    expect(flushed).toHaveLength(2);
    expect(flushed[1].length).toBeLessThanOrEqual(72);
    expect(flushed[1].endsWith(" ")).toBe(true); // snapped at a word boundary
    batcher.flush();
    expect(flushed.join("")).toBe("Short. A much longer sentence follows here. ");
  });

  it("still makes progress on a flood of unbroken text", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    const text = "x".repeat(2000);
    batcher.push(text);
    for (let i = 0; i < 80 && frames.length; i += 1) runFrame();
    expect(flushed.join("")).toBe(text);
    expect(flushed.length).toBeGreaterThan(1);
  });

  it("drains a terminal burst over multiple updates instead of jumping", async () => {
    const flushed: string[] = [];
    const batcher = new FrameBatcher((text) => flushed.push(text));
    const text = "x".repeat(600);
    batcher.push(text);

    await batcher.drain();

    expect(flushed.join("")).toBe(text);
    expect(flushed.length).toBeGreaterThan(1);
    expect(flushed[0].length).toBeLessThan(text.length);
  });

  it("flush() sends pending text immediately (before done/error)", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    batcher.push("last bit");
    batcher.flush();
    expect(flushed).toEqual(["last bit"]);
    batcher.flush();
    expect(flushed).toHaveLength(1); // nothing duplicated
    runFrame(); // the cancelled tick must not resurrect anything
    expect(frames).toHaveLength(0);
  });

  it("dispose() drops pending text", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("gone");
    batcher.dispose();
    runFrame();
    expect(flushed).toEqual([]);
  });
});
