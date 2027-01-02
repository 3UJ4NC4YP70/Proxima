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
  it("delivers many pieces as ONE update per tick, one complete line at a time", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    for (const piece of ["Hel", "lo\n", "wor", "ld\n"]) batcher.push(piece);
    expect(frames).toHaveLength(1); // only one tick scheduled
    expect(flushed).toEqual([]);
    runFrame();
    expect(flushed).toEqual(["Hello\n"]); // exactly one line, not both
    runFrame();
    expect(flushed).toEqual(["Hello\n", "world\n"]);
    // A tiny partial drip is held briefly instead of committing per word.
    batcher.push("!");
    runFrame();
    expect(flushed).toEqual(["Hello\n", "world\n"]);
    batcher.flush();
    expect(flushed).toEqual(["Hello\n", "world\n", "!"]);
  });

  it("releases exactly one line per tick", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("One\nTwo\nThree\n");
    runFrame();
    expect(flushed).toEqual(["One\n"]);
    runFrame();
    expect(flushed).toEqual(["One\n", "Two\n"]);
    runFrame();
    expect(flushed).toEqual(["One\n", "Two\n", "Three\n"]);
  });

  it("holds a partial line only until a readable amount buffers, then flows", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("Hello wor");
    runFrame();
    expect(flushed).toEqual([]);
    batcher.push("ld, this line is done\nNext par");
    runFrame();
    expect(flushed).toEqual(["Hello world, this line is done\n"]);
  });

  it("flows a long paragraph promptly in small slices, not whole sentences", () => {
    const { batcher, flushed, runFrame } = setup();
    const text =
      "The first sentence lands here right now. The second sentence follows right behind it. The third one keeps going. A fourth sentence rounds the paragraph out.";
    batcher.push(text);

    runFrame();
    // Appears on the first tick (no sentence-sized hold), as one small slice.
    expect(flushed).toHaveLength(1);
    expect(flushed[0].length).toBeLessThanOrEqual(120);
    // Either the whole short paragraph fits one slice, or the slice snapped at a word boundary.
    expect(flushed[0] === text || flushed[0].endsWith(" ")).toBe(true);

    batcher.flush();
    expect(flushed.join("")).toBe(text);
    expect(flushed.length).toBeGreaterThan(1);
  });

  it("holds only tiny drips briefly, then releases", () => {
    const { batcher, flushed, runFrame } = setup();
    batcher.push("Short. ");
    runFrame();
    expect(flushed).toEqual([]);
    batcher.push("A much longer sentence follows here. ");
    runFrame();
    expect(flushed).toEqual(["Short. A much longer sentence follows here. "]);
  });

  it("still makes progress on a flood of unbroken text", () => {
    const { batcher, flushed, frames, runFrame } = setup();
    const text = "x".repeat(2000);
    batcher.push(text);
    for (let i = 0; i < 60 && frames.length; i += 1) runFrame();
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
