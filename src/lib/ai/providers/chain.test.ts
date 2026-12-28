/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { AiDelta, AiProvider } from "../types";
import { createFallbackProvider, summarizeTtft } from "./chain";

const request = {
  message: "hello",
  sessionId: "s1",
  signal: new AbortController().signal,
};

const collect = async (iterable: AsyncIterable<AiDelta>) => {
  const out: AiDelta[] = [];
  for await (const d of iterable) out.push(d);
  return out;
};

const provider = (
  id: string,
  behaviour: "ok" | "fail" | "fail-after-text" | "complete-ok",
  log?: string[],
): AiProvider => ({
  id,
  label: id,
  ...(behaviour === "complete-ok"
    ? {
        async complete() {
          log?.push(`${id}:complete`);
          return "whole reply";
        },
      }
    : {
        async *stream() {
          log?.push(`${id}:stream`);
          if (behaviour === "fail") throw new Error("down");
          yield { type: "reasoning" as const, text: "thinking" };
          yield { type: "text" as const, text: `${id} says hi` };
          if (behaviour === "fail-after-text") throw new Error("dropped");
        },
      }),
});

describe("createFallbackProvider", () => {
  it("uses the primary when it works", async () => {
    const log: string[] = [];
    const chain = createFallbackProvider({
      primary: provider("nvidia", "ok", log),
      fallback: provider("fallback", "complete-ok", log),
    });
    const deltas = await collect(chain.stream!(request));
    expect(deltas.map((d) => d.text).join("")).toContain("nvidia says hi");
    expect(log).toEqual(["nvidia:stream"]);
  });

  it("falls back when the primary fails before answering", async () => {
    const log: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const chain = createFallbackProvider({
      primary: provider("nvidia", "fail", log),
      fallback: provider("fallback", "complete-ok", log),
    });
    const deltas = await collect(chain.stream!(request));
    expect(deltas.map((d) => d.text).join("")).toBe("whole reply");
    // The fallback provider (id "fallback") answers via its complete() method.
    expect(log).toEqual(["nvidia:stream", "fallback:complete"]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("falls back when the primary only produced reasoning", async () => {
    const primary: AiProvider = {
      id: "nvidia",
      label: "nvidia",
      async *stream() {
        yield { type: "reasoning", text: "hmm" };
        throw new Error("timeout");
      },
    };
    const chain = createFallbackProvider({
      primary,
      fallback: provider("fallback", "complete-ok"),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const deltas = await collect(chain.stream!(request));
    expect(
      deltas
        .filter((d) => d.type === "text")
        .map((d) => d.text)
        .join(""),
    ).toBe("whole reply");
    warn.mockRestore();
  });

  it("falls back when the primary ends without producing any text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onFallback = vi.fn();
    const primary: AiProvider = {
      id: "nvidia",
      label: "nvidia",
      async *stream() {
        yield { type: "reasoning", text: "hmm" };
      },
    };
    const chain = createFallbackProvider({
      primary,
      fallback: provider("fallback", "complete-ok"),
      onFallback,
    });
    const deltas = await collect(chain.stream!(request));
    expect(
      deltas
        .filter((d) => d.type === "text")
        .map((d) => d.text)
        .join(""),
    ).toBe("whole reply");
    expect(onFallback).toHaveBeenCalledWith("nvidia returned an empty answer");
    warn.mockRestore();
  });

  it("never mixes two answers after text has been shown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const chain = createFallbackProvider({
      primary: provider("nvidia", "fail-after-text"),
      fallback: provider("fallback", "complete-ok"),
    });
    await expect(collect(chain.stream!(request))).rejects.toThrow("dropped");
    warn.mockRestore();
  });

  it("does not cut off an answer that keeps streaming past the first-token deadline", async () => {
    const primary: AiProvider = {
      id: "nvidia",
      label: "nvidia",
      async *stream({ signal }) {
        yield { type: "text", text: "long " };
        // A real model can spend a while between tokens on a big code block.
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 80);
          signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(signal.reason ?? new Error("aborted"));
            },
            { once: true },
          );
        });
        yield { type: "text", text: "answer" };
      },
    };
    const chain = createFallbackProvider({
      primary,
      fallback: provider("fallback", "complete-ok"),
      primaryTimeoutMs: 20,
    });
    const deltas = await collect(chain.stream!(request));
    expect(deltas.map((d) => d.text).join("")).toBe("long answer");
  });

  it("still falls back when the primary is silent past the first-token deadline", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onFallback = vi.fn();
    const primary: AiProvider = {
      id: "nvidia",
      label: "nvidia",
      async *stream({ signal }) {
        await new Promise<never>((_, reject) => {
          if (signal.aborted) reject(signal.reason);
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      },
    };
    const chain = createFallbackProvider({
      primary,
      fallback: provider("fallback", "complete-ok"),
      primaryTimeoutMs: 20,
      onFallback,
    });
    const deltas = await collect(chain.stream!(request));
    expect(deltas.map((d) => d.text).join("")).toBe("whole reply");
    expect(onFallback).toHaveBeenCalledWith("nvidia failed (unavailable)");
    warn.mockRestore();
  });

  it("does not fall back when the user pressed Stop", async () => {
    const controller = new AbortController();
    controller.abort();
    const chain = createFallbackProvider({
      primary: {
        id: "nvidia",
        label: "nvidia",
        async *stream({ signal }) {
          if (signal.aborted) throw new Error("aborted");
          yield { type: "text", text: "never" };
        },
      },
      fallback: provider("fallback", "complete-ok"),
    });
    await expect(collect(chain.stream!({ ...request, signal: controller.signal }))).rejects.toThrow(
      "aborted",
    );
  });
});

describe("circuit breaker", () => {
  const counting = (
    id: string,
    behaviour: () => "ok" | "fail",
    calls: { primary: number; fallback: number },
  ): { primary: AiProvider; fallback: AiProvider } => ({
    primary: {
      id,
      label: id,
      async *stream() {
        calls.primary += 1;
        if (behaviour() === "fail") throw new Error("down");
        yield { type: "text" as const, text: "primary answer" };
      },
    },
    fallback: {
      id: "fallback",
      label: "fallback",
      async *stream() {
        calls.fallback += 1;
        yield { type: "text" as const, text: "fallback answer" };
      },
    },
  });

  it("opens after the failure threshold and stops calling the primary", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => "fail", calls);
    const chain = createFallbackProvider({ primary, fallback, failureThreshold: 3, cooldownMs: 60_000 });
    for (let i = 0; i < 3; i++) await collect(chain.stream!(request));
    expect(calls).toEqual({ primary: 3, fallback: 3 });
    // Circuit now open: the 4th request must not touch the primary.
    const deltas = await collect(chain.stream!(request));
    expect(calls).toEqual({ primary: 3, fallback: 4 });
    expect(deltas.map((d) => d.text).join("")).toBe("fallback answer");
    warn.mockRestore();
  });

  it("probes half-open after the cooldown and closes on success", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let nowMs = 0;
    let healthy = false;
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => (healthy ? "ok" : "fail"), calls);
    const chain = createFallbackProvider({
      primary,
      fallback,
      failureThreshold: 2,
      cooldownMs: 1000,
      now: () => nowMs,
    });
    await collect(chain.stream!(request));
    await collect(chain.stream!(request));
    expect(calls.primary).toBe(2);
    // Still cooling down: primary untouched.
    await collect(chain.stream!(request));
    expect(calls.primary).toBe(2);
    // Cooldown over: probe goes to the primary, succeeds, circuit closes.
    nowMs = 1001;
    healthy = true;
    const deltas = await collect(chain.stream!(request));
    expect(deltas.map((d) => d.text).join("")).toBe("primary answer");
    expect(calls.primary).toBe(3);
    await collect(chain.stream!(request));
    expect(calls.primary).toBe(4);
    warn.mockRestore();
  });

  it("a failed half-open probe reopens the circuit immediately", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let nowMs = 0;
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => "fail", calls);
    const chain = createFallbackProvider({
      primary,
      fallback,
      failureThreshold: 2,
      cooldownMs: 1000,
      now: () => nowMs,
    });
    await collect(chain.stream!(request));
    await collect(chain.stream!(request));
    nowMs = 2000;
    await collect(chain.stream!(request)); // probe fails -> reopen
    expect(calls.primary).toBe(3);
    await collect(chain.stream!(request)); // open again: no probe
    expect(calls.primary).toBe(3);
    warn.mockRestore();
  });

it("reports a health snapshot that tracks the circuit", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let nowMs = 0;
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => "fail", calls);
    const chain = createFallbackProvider({
      primary,
      fallback,
      failureThreshold: 2,
      cooldownMs: 1000,
      now: () => nowMs,
    });
    expect(chain.health?.()).toEqual({
      state: "closed",
      consecutiveFailures: 0,
      cooldownRemainingMs: 0,
      counters: {
        requests: 0,
        primarySuccesses: 0,
        primaryFailures: 0,
        fallbacks: 0,
        circuitOpens: 0,
        ttft: { samples: 0, p50Ms: null, p95Ms: null },
      },
    });

    await collect(chain.stream!(request));
    expect(chain.health?.()).toMatchObject({ state: "closed", consecutiveFailures: 1 });

    await collect(chain.stream!(request));
    expect(chain.health?.()).toEqual({
      state: "open",
      consecutiveFailures: 2,
      cooldownRemainingMs: 1000,
      counters: {
        requests: 2,
        primarySuccesses: 0,
        primaryFailures: 2,
        fallbacks: 2,
        circuitOpens: 1,
        ttft: { samples: 0, p50Ms: null, p95Ms: null },
      },
    });

    // Cooldown elapsed: reported closed again even before the probe runs.
    nowMs = 1001;
    expect(chain.health?.().state).toBe("closed");
    warn.mockRestore();
  });

  it("counts requests, successes, failures, fallbacks and circuit openings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let healthy = true;
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => (healthy ? "ok" : "fail"), calls);
    const chain = createFallbackProvider({
      primary,
      fallback,
      failureThreshold: 2,
      cooldownMs: 1000,
      now: () => 0,
    });
    await collect(chain.stream!(request)); // primary success
    healthy = false;
    await collect(chain.stream!(request)); // fail -> fallback
    await collect(chain.stream!(request)); // fail -> circuit opens -> fallback
    await collect(chain.stream!(request)); // circuit open -> direct fallback
    expect(chain.health?.().counters).toEqual({
      requests: 4,
      primarySuccesses: 1,
      primaryFailures: 2,
      fallbacks: 3,
      circuitOpens: 1,
      // Only the successful first attempt produced a delta (sample 0ms on
      // the frozen test clock); pre-delta failures sample nothing.
      ttft: { samples: 1, p50Ms: 0, p95Ms: 0 },
    });
    warn.mockRestore();
  });

  it("records time-to-first-delta samples and summarises percentiles", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let nowMs = 0;
    const delays = [100, 200, 300, 400];
    let call = 0;
    const primary: AiProvider = {
      id: "nvidia",
      label: "nvidia",
      async *stream() {
        nowMs += delays[call++]!;
        yield { type: "text" as const, text: "hi" };
      },
    };
    const chain = createFallbackProvider({
      primary,
      fallback: provider("fallback", "ok"),
      now: () => nowMs,
    });
    for (let i = 0; i < 4; i += 1) await collect(chain.stream!(request));
    // Each attempt starts at the accumulated clock, so samples are the delays.
    expect(chain.health?.().counters?.ttft).toEqual({ samples: 4, p50Ms: 200, p95Ms: 400 });
    warn.mockRestore();
  });

  it("does not sample TTFT for attempts that fail before any delta", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => "fail", calls);
    const chain = createFallbackProvider({ primary, fallback, now: () => 0 });
    await collect(chain.stream!(request));
    await collect(chain.stream!(request));
    expect(chain.health?.().counters?.ttft).toEqual({ samples: 0, p50Ms: null, p95Ms: null });
    warn.mockRestore();
  });

  it("success resets the consecutive-failure count", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let healthy = false;
    const calls = { primary: 0, fallback: 0 };
    const { primary, fallback } = counting("nvidia", () => (healthy ? "ok" : "fail"), calls);
    const chain = createFallbackProvider({ primary, fallback, failureThreshold: 3 });
    await collect(chain.stream!(request)); // fail 1
    await collect(chain.stream!(request)); // fail 2
    healthy = true;
    await collect(chain.stream!(request)); // success -> reset
    healthy = false;
    await collect(chain.stream!(request)); // fail 1
    await collect(chain.stream!(request)); // fail 2
    // Never reached 3 consecutive: primary still attempted every time.
    expect(calls.primary).toBe(5);
    warn.mockRestore();
  });
});

describe("summarizeTtft", () => {
  it("reports nulls with no samples", () => {
    expect(summarizeTtft([])).toEqual({ samples: 0, p50Ms: null, p95Ms: null });
  });

  it("uses nearest-rank percentiles over sorted samples", () => {
    expect(summarizeTtft([42])).toEqual({ samples: 1, p50Ms: 42, p95Ms: 42 });
    expect(summarizeTtft([300, 100, 200])).toEqual({ samples: 3, p50Ms: 200, p95Ms: 300 });
    expect(summarizeTtft([100, 200, 300, 400])).toEqual({ samples: 4, p50Ms: 200, p95Ms: 400 });
  });
});
