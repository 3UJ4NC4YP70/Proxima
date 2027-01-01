// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiProvider, AiRequest } from "./types";
import { generateReply, replyPaceTotalMs, typeOut } from "./reply";

const request: AiRequest = {
  message: "hello",
  sessionId: "s1",
  signal: new AbortController().signal,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("reply pacing", () => {
  it("gives Thinking a deliberate cadence without changing Fast", () => {
    vi.stubEnv("AI_STREAM_PACE_TOTAL_MS", "invalid");
    expect(replyPaceTotalMs("fast")).toBe(1_200);
    expect(replyPaceTotalMs("thinking")).toBe(3_000);
    expect(replyPaceTotalMs("analyze")).toBeGreaterThan(replyPaceTotalMs("fast"));
    expect(replyPaceTotalMs("thinking")).toBeGreaterThan(replyPaceTotalMs("fast"));
  });

  it("keeps the environment override, including zero", () => {
    vi.stubEnv("AI_STREAM_PACE_TOTAL_MS", "0");
    expect(replyPaceTotalMs("thinking")).toBe(0);
    vi.stubEnv("AI_STREAM_PACE_TOTAL_MS", "42");
    expect(replyPaceTotalMs("fast")).toBe(42);
  });

  it("uses the selected mode for whole-reply providers", async () => {
    vi.stubEnv("AI_STREAM_PACE_TOTAL_MS", "0");
    const provider: AiProvider = {
      id: "whole",
      label: "Whole reply",
      complete: async () => "one two three",
    };
    const deltas = [];
    for await (const delta of generateReply(provider, { ...request, mode: "thinking" })) {
      deltas.push(delta);
    }
    expect(deltas.map((delta) => delta.text).join("")).toBe("one two three");
    expect(deltas.every((delta) => delta.type === "text")).toBe(true);
  });

  it("uses the longer reveal for a whole Thinking reply", async () => {
    vi.useFakeTimers();
    const provider: AiProvider = {
      id: "whole",
      label: "Whole reply",
      complete: async () => "one two",
    };
    const iterator = generateReply(provider, { ...request, mode: "thinking" });
    expect((await iterator.next()).value).toMatchObject({ text: "one " });
    let settled = false;
    const pending = iterator.next();
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(1_499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).value).toMatchObject({ text: "two" });
    await iterator.return?.(undefined);
  });

  it("stops typing when the request is aborted", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const iterator = typeOut("one two three four", controller.signal, { totalMs: 1_000 });
    expect((await iterator.next()).value).toMatchObject({ type: "text", text: "one " });
    const pending = iterator.next();
    controller.abort();
    await vi.advanceTimersByTimeAsync(25);
    expect((await pending).done).toBe(true);
  });
});
