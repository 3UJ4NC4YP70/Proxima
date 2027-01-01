/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { EFFORT_BUDGETS } from "../modes";
import { buildMessages, SYSTEM_PROMPT } from "../prompt";
import { createNvidiaProvider, reasoningStyle, supportsVision, type VisionRead } from "./nvidia";
import type { AiDelta, AiImage } from "../types";

/** A fake OpenAI client whose stream is the given chunks. */
function setup(
  chunks: unknown[],
  overrides: {
    enableThinking?: boolean;
    model?: string;
    fastModel?: string;
    visionModel?: string;
    reasoningBudget?: number;
    maxTokens?: number;
  } = {},
  describeImages?: (client: OpenAI, input: VisionRead) => Promise<string>,
) {
  let body: Record<string, unknown> | undefined;
  const createStream = vi.fn(async (_client: OpenAI, sent: unknown) => {
    body = sent as Record<string, unknown>;
    return (async function* () {
      yield* chunks;
    })();
  });
  const provider = createNvidiaProvider({
    client: {} as OpenAI,
    createStream: createStream as never,
    settings: {
      apiKey: "nvapi-test",
      model: overrides.model ?? "nvidia/test-model",
      fastModel: overrides.fastModel ?? "",
      visionModel: overrides.visionModel ?? "",
      maxTokens: overrides.maxTokens ?? 2048,
      enableThinking: overrides.enableThinking ?? true,
      reasoningBudget: overrides.reasoningBudget ?? 2048,
      firstTokenTimeoutMs: 1000,
    },
    describeImages,
  });
  return { provider, createStream, body: () => body };
}

const chunk = (
  delta: { content?: string; reasoning_content?: string; reasoning_details?: unknown[] },
  finishReason = "stop",
) => ({
  choices: [{ delta, finish_reason: finishReason }],
});

const collect = async (iterable: AsyncIterable<AiDelta>) => {
  const out: AiDelta[] = [];
  for await (const d of iterable) out.push(d);
  return out;
};

const request = {
  message: "Explain a Map in one sentence",
  sessionId: "s1",
  signal: new AbortController().signal,
  history: [
    { role: "user" as const, content: "first question" },
    { role: "assistant" as const, content: "first answer" },
  ],
};

describe("supportsVision", () => {
  it("recognises Omni, vision and VL models, and leaves text models alone", () => {
    expect(supportsVision("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", {})).toBe(true);
    expect(supportsVision("meta/llama-3.2-90b-vision-instruct", {})).toBe(true);
    expect(supportsVision("nvidia/nemotron-3-ultra-550b-a55b", {})).toBe(false);
  });

  it("lets NVIDIA_VISION override the name", () => {
    expect(supportsVision("nvidia/nemotron-3-ultra-550b-a55b", { NVIDIA_VISION: "true" })).toBe(true);
    expect(supportsVision("meta/llama-3.2-90b-vision-instruct", { NVIDIA_VISION: "off" })).toBe(false);
  });
});

describe("reasoningStyle", () => {
  it("uses native reasoning_effort for Super VL and token budgets for others", () => {
    expect(reasoningStyle("nvidia/nemotron-3.5-super-vl-120b-a12b", {})).toBe("effort");
    expect(reasoningStyle("nvidia/nemotron-3.5-lightning-30b-a3b", {})).toBe("budget");
    expect(reasoningStyle("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", {})).toBe("budget");
    expect(reasoningStyle("nvidia/nemotron-3.5-super-vl-120b-a12b", { NVIDIA_REASONING_STYLE: "budget" })).toBe(
      "budget",
    );
  });
});

describe("NVIDIA provider", () => {
  it("sends the system prompt, history and the newest message", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })]);
    await collect(provider.stream!(request));

    const sent = body()!;
    expect(sent.model).toBe("nvidia/test-model");
    expect(sent.stream).toBe(true);
    // Default mode ("thinking") uses its own tuning, capped by the env value.
    expect(sent.temperature).toBe(0.7);
    expect(sent.top_p).toBe(0.95);
    expect(sent.max_tokens).toBe(2048);
    // Budget is capped at 60% of max_tokens (2048 here) so the answer isn't starved.
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: true, reasoning_budget: 1228 });

    const messages = sent.messages as { role: string; content: string }[];
    expect(messages[0]).toEqual({ role: "system", content: SYSTEM_PROMPT });
    expect(messages.slice(1)).toEqual([
      { role: "user", content: "first question" },
      { role: "assistant", content: "first answer" },
      { role: "user", content: "Explain a Map in one sentence" },
    ]);
  });

  it("keeps reasoning_content separate from the answer", async () => {
    const { provider } = setup([
      chunk({ reasoning_content: "The user wants a one-liner." }, ""),
      chunk({ content: "A Map stores key → value pairs." }),
    ]);
    const deltas = await collect(provider.stream!(request));
    expect(deltas).toEqual([
      { type: "reasoning", text: "The user wants a one-liner." },
      { type: "text", text: "A Map stores key → value pairs." },
    ]);
  });

  it("forwards explicit public summaries without exposing private reasoning", async () => {
    const { provider } = setup([
      chunk(
        {
          reasoning_content: "private raw reasoning",
          reasoning_details: [
            { type: "reasoning.summary", summary: "Consider", index: 0 },
            { type: "reasoning.text", text: "private detail", index: 1 },
          ],
        },
        "",
      ),
      chunk(
        { reasoning_details: [{ type: "reasoning.summary", summary: "Considering", index: 0 }] },
        "",
      ),
      chunk({ content: "Done" }),
    ]);
    const deltas = await collect(provider.stream!(request));
    expect(
      deltas.filter((delta) => delta.type === "reasoning-summary").map((delta) => delta.text).join(""),
    ).toBe("Considering");
    expect(deltas.filter((delta) => delta.type === "reasoning").map((delta) => delta.text)).toEqual([
      "private raw reasoning",
    ]);
    expect(deltas.some((delta) => delta.text.includes("private detail"))).toBe(false);
    expect(deltas.at(-1)).toEqual({ type: "text", text: "Done" });
  });

  it("finishes at the provider finish reason without waiting for the upstream to close", async () => {
    const close = vi.fn(async () => ({ done: true as const, value: undefined }));
    let reads = 0;
    const createStream = vi.fn(async () => ({
      [Symbol.asyncIterator]() {
        return {
          next() {
            return ++reads === 1
              ? Promise.resolve({ done: false as const, value: chunk({ content: "finished" }) })
              : new Promise<IteratorResult<unknown>>(() => {});
          },
          return: close,
        };
      },
    }));
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream,
      settings: {
        apiKey: "fake",
        model: "nvidia/test-model",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });
    expect((await collect(provider.stream!(request))).map((d) => d.text).join("")).toBe("finished");
    expect(reads).toBe(1);
    expect(close).toHaveBeenCalledOnce();
  });

  it("can switch thinking off", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], { enableThinking: false });
    await collect(provider.stream!(request));
    // Explicit, not omitted: a missing flag lets the chat template fall back
    // to its default (thinking) — the bug behind reasoning traces in Fast mode.
    expect(body()!.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("lets an explicit reasoning mode override the global default", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], {
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      enableThinking: false,
    });
    await collect(provider.stream!({ ...request, mode: "thinking", thinking: true, effort: "high" }));
    expect(body()!.reasoning_effort).toBe("high");
    expect(body()!.chat_template_kwargs).toEqual({ enable_thinking: true });
  });

  it("does not bypass model capability when reasoning is explicitly requested", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], {
      model: "meta/llama-3.2-90b-vision-instruct",
    });
    await collect(provider.stream!({ ...request, mode: "thinking", thinking: true }));
    expect(body()!.reasoning_effort).toBeUndefined();
    expect(body()!.chat_template_kwargs).toBeUndefined();
  });

  it("honours a per-request thinking effort as the reasoning budget", async () => {
    const budgets: number[] = [];
    for (const effort of ["low", "medium", "high"] as const) {
      const run = setup([chunk({ content: "ok" })], { maxTokens: 16_384 });
      await collect(run.provider.stream!({ ...request, effort }));
      expect(run.body()!.chat_template_kwargs).toEqual({
        enable_thinking: true,
        reasoning_budget: EFFORT_BUDGETS[effort],
      });
      budgets.push(EFFORT_BUDGETS[effort]);
    }
    expect(budgets[0]).toBeLessThan(budgets[1]!);
    expect(budgets[1]).toBeLessThan(budgets[2]!);
    // High effort must still leave room for the answer.
    expect(budgets[2]).toBeLessThan(16_384);
  });

  it("keeps Thinking on the full reasoning model with a real reasoning budget", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], {
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      fastModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
      maxTokens: 16_384,
    });
    await collect(provider.stream!({ ...request, mode: "thinking", effort: "high" }));
    const sent = body()!;
    expect(sent.model).toBe("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(sent.reasoning_effort).toBe("high");
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(sent.max_tokens).toBe(16_384);
  });

  it("fast mode turns private thinking off and shortens the answer", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })]);
    await collect(provider.stream!({ ...request, mode: "fast" }));
    const sent = body()!;
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(sent.reasoning_budget).toBeUndefined();
    expect(sent.temperature).toBe(0.3);
    expect(sent.max_tokens).toBe(768);
    // 6 turns of context instead of 20.
    expect((sent.messages as unknown[]).length).toBeLessThanOrEqual(1 + 6 + 1);
  });

  it("widens fast mode's cap for code-build intent, clamped to the provider ceiling", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], { maxTokens: 16_384 });
    await collect(provider.stream!({ ...request, mode: "fast", maxTokens: 65_536 }));
    const sent = body()!;
    // Persona untouched: still Fast temperature, thinking still off...
    expect(sent.temperature).toBe(0.3);
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: false });
    // ...but the artifact budget widens to the provider ceiling, never past it.
    expect(sent.max_tokens).toBe(16_384);
  });

  it("never lets the code-build floor exceed a small provider ceiling", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })]); // ceiling 2048
    await collect(provider.stream!({ ...request, mode: "fast", maxTokens: 65_536 }));
    expect(body()!.max_tokens).toBe(2048);
    // And without the floor, Fast keeps its 768 conversational cap.
    await collect(provider.stream!({ ...request, mode: "fast" }));
    expect(body()!.max_tokens).toBe(768);
  });

  it("coding reserves its output budget while analyze mode still uses private thinking", async () => {
    for (const [mode, expectedThinking] of [
      ["coding", false],
      ["analyze", true],
    ] as const) {
      const { provider, body } = setup([chunk({ content: "ok" })]);
      await collect(provider.stream!({ ...request, mode }));
      const sent = body()!;
      expect(sent.chat_template_kwargs).toEqual(
        expectedThinking
          ? { enable_thinking: true, reasoning_budget: 1228 }
          : { enable_thinking: false },
      );
      // Never above NVIDIA_MAX_TOKENS (2048 in these tests).
      expect(sent.max_tokens).toBe(2048);
    }
  });

  it("continues a coding answer that hit the length limit, without repeating it", async () => {
    const bodies: Record<string, unknown>[] = [];
    let call = 0;
    const createStream = vi.fn(async (_client: OpenAI, sent: unknown) => {
      bodies.push(sent as Record<string, unknown>);
      call += 1;
      const first = call === 1;
      return (async function* () {
        yield first
          ? chunk({ content: "```ts\nexport function f() {" }, "length")
          : chunk({ content: "\n}\n```" }, "stop");
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });

    const deltas = await collect(provider.stream!({ ...request, mode: "coding" }));

    expect(deltas.map((delta) => delta.text).join("")).toBe("```ts\nexport function f() {\n}\n```");
    expect(bodies).toHaveLength(2);
    // The follow-up does not think again; its whole budget goes to the rest.
    expect(bodies[1].chat_template_kwargs).toEqual({ enable_thinking: false });
    const messages = bodies[1].messages as { role: string; content: string }[];
    expect(messages.at(-2)).toEqual({ role: "assistant", content: "```ts\nexport function f() {" });
    expect(messages.at(-1)?.content).toContain("Continue with only the missing suffix");
  });

  it("signals activity during a buffered continuation without exposing duplicate text", async () => {
    let call = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const createStream = vi.fn(async () => {
      const first = call++ === 0;
      return (async function* () {
        if (first) yield chunk({ content: "long prefix here" }, "length");
        else {
          yield chunk({ content: "long prefix here and" }, "");
          await gate;
          yield chunk({ content: " more" }, "stop");
        }
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream,
      settings: {
        apiKey: "fake",
        model: "nvidia/test",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });
    const iterator = provider.stream!({ ...request, mode: "coding" })[Symbol.asyncIterator]();
    expect((await iterator.next()).value).toEqual({ type: "text", text: "long prefix here" });
    expect((await iterator.next()).value).toEqual({ type: "activity", text: "" });
    release();
    const rest = [];
    for await (const item of { [Symbol.asyncIterator]: () => iterator }) rest.push(item);
    expect(
      rest
        .filter((item) => item.type === "text")
        .map((item) => item.text)
        .join(""),
    ).toBe(" and more");
  });

  it("continues through more than two output-limit chunks", async () => {
    const replies = ["first ", "second ", "third ", "last"];
    let call = 0;
    const createStream = vi.fn(async () => {
      const index = call++;
      return (async function* () {
        yield chunk({ content: replies[index] }, index === replies.length - 1 ? "stop" : "length");
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });

    const deltas = await collect(provider.stream!({ ...request, mode: "coding" }));

    expect(deltas.map((delta) => delta.text).join("")).toBe("first second third last");
    expect(createStream).toHaveBeenCalledTimes(4);
  });

  it("removes a repeated overlap at the start of a continuation", async () => {
    let call = 0;
    const createStream = vi.fn(async () => {
      const first = call++ === 0;
      return (async function* () {
        yield first
          ? chunk({ content: "const x = 1;\n// Keep this long duplicate marker exactly once." }, "length")
          : chunk({ content: "// Keep this long duplicate marker exactly once.\nconst y = 2;" }, "stop");
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    const deltas = await collect(provider.stream!({ ...request, mode: "coding" }));

    expect(deltas.map((delta) => delta.text).join("")).toBe(
      "const x = 1;\n// Keep this long duplicate marker exactly once.\nconst y = 2;",
    );
  });

  it("continues a transiently interrupted stream without repeating its saved prefix", async () => {
    let call = 0;
    const retryWait = vi.fn(async () => {});
    const createStream = vi.fn(async () => {
      const attempt = call++;
      return (async function* () {
        if (attempt === 0) {
          yield chunk({ content: "The stable sentence." }, "");
          throw Object.assign(new Error("upstream reset"), { status: 503 });
        }
        yield chunk({ content: "The stable sentence. And the rest." });
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      retryWait,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/test-model",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    const deltas = await collect(provider.stream!(request));

    expect(deltas.map((delta) => delta.text).join("")).toBe("The stable sentence. And the rest.");
    expect(createStream).toHaveBeenCalledTimes(2);
    expect(retryWait).toHaveBeenCalledOnce();
  });

  it("reports request deadlines as retryable timeouts", async () => {
    const controller = new AbortController();
    controller.abort(Object.assign(new Error("deadline"), { name: "TimeoutError" }));
    const createStream = vi.fn(async (...args: [OpenAI, unknown, AbortSignal]) => {
      const signal = args[2];
      if (signal.aborted) throw signal.reason;
      return (async function* () {})();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/test-model",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    await expect(collect(provider.stream!({ ...request, signal: controller.signal }))).rejects.toMatchObject({
      code: "timeout",
    });
  });

  it("retries rate limits and respects Retry-After", async () => {
    let call = 0;
    const retryWait = vi.fn(async (milliseconds: number, signal: AbortSignal) => {
      void milliseconds;
      void signal;
    });
    const rateLimit = Object.assign(new Error("rate limited"), {
      status: 429,
      headers: new Headers({ "retry-after": "3" }),
    });
    const createStream = vi.fn(async () => {
      if (call++ === 0) throw rateLimit;
      return (async function* () {
        yield chunk({ content: "recovered" });
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      retryWait,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/test-model",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    expect((await collect(provider.stream!(request))).map((delta) => delta.text).join("")).toBe("recovered");
    expect(createStream).toHaveBeenCalledTimes(2);
    expect(retryWait.mock.calls[0]?.[0]).toBe(3000);
  });

  it("fails explicitly rather than accepting output that exceeds its continuation safety limit", async () => {
    let call = 0;
    const createStream = vi.fn(async () => {
      const current = call++;
      return (async function* () {
        yield chunk({ content: `part ${current} ` }, "length");
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/test-model",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    await expect(collect(provider.stream!(request))).rejects.toMatchObject({ code: "upstream" });
    expect(createStream).toHaveBeenCalledTimes(9);
  });

  it("surfaces a failed continuation instead of reporting a partial answer as complete", async () => {
    let call = 0;
    const createStream = vi.fn(async () => {
      call += 1;
      if (call === 2) throw new Error("bad request");
      return (async function* () {
        yield chunk({ content: "half of a file" }, "length");
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });
    const deltas: AiDelta[] = [];

    await expect(async () => {
      for await (const delta of provider.stream!({ ...request, mode: "coding" })) deltas.push(delta);
    }).rejects.toMatchObject({ code: "unavailable" });

    expect(deltas.map((delta) => delta.text).join("")).toBe("half of a file");
    expect(createStream).toHaveBeenCalledTimes(2);
  });

  it("ignores an unknown mode instead of failing", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })]);
    await collect(provider.stream!({ ...request, mode: "nonsense" as never }));
    expect(body()!.temperature).toBe(0.7);
  });

  it("ignores empty or malformed chunks", async () => {
    const { provider } = setup([{}, null, { choices: [] }, chunk({ content: "hi" })]);
    expect(await collect(provider.stream!(request))).toEqual([{ type: "text", text: "hi" }]);
  });

  it("translates native tool calls into the agent JSON protocol", async () => {
    const toolCallChunk = {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: { name: "calculate", arguments: '{"expression":"2+2"}' },
              },
            ],
          },
        },
      ],
    };
    const finishChunk = { choices: [{ delta: {}, finish_reason: "tool_calls" }] };
    const { provider } = setup([toolCallChunk, finishChunk]);

    const deltas = await collect(provider.stream!(request));
    expect(deltas).toEqual([{ type: "text", text: '{"tool":"calculate","args":{"expression":"2+2"}}' }]);
  });

  it("accumulates fragmented native tool-call arguments before translating", async () => {
    const part1 = {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "c1",
                type: "function",
                function: { name: "calculate", arguments: '{"expression"' },
              },
            ],
          },
        },
      ],
    };
    const part2 = {
      choices: [
        {
          delta: {
            tool_calls: [
              { index: 0, id: "c1", type: "function", function: { name: "calculate", arguments: ':"2+2"}' } },
            ],
          },
        },
      ],
    };
    const finishChunk = { choices: [{ delta: {}, finish_reason: "tool_calls" }] };
    const { provider } = setup([part1, part2, finishChunk]);

    const deltas = await collect(provider.stream!(request));
    expect(deltas).toEqual([{ type: "text", text: '{"tool":"calculate","args":{"expression":"2+2"}}' }]);
  });

  it("prefers streamed content when a tool-call finish arrives with text", async () => {
    const finishChunk = { choices: [{ delta: {}, finish_reason: "tool_calls" }] };
    const { provider } = setup([chunk({ content: "done" }), finishChunk]);

    const deltas = await collect(provider.stream!(request));
    expect(deltas).toEqual([{ type: "text", text: "done" }]);
  });

  it("keeps the streamed answer when an unusual finish reason arrives with content", async () => {
    const finishChunk = { choices: [{ delta: {}, finish_reason: "content_filter" }] };
    const { provider } = setup([chunk({ content: "partial answer" }), finishChunk]);

    const deltas = await collect(provider.stream!(request));
    expect(deltas).toEqual([{ type: "text", text: "partial answer" }]);
  });

  it("still fails when an unusual finish reason arrives with no content", async () => {
    const { provider } = setup([{ choices: [{ delta: {}, finish_reason: "content_filter" }] }]);

    await expect(async () => {
      for await (const delta of provider.stream!(request)) void delta;
    }).rejects.toMatchObject({ code: "bad_response" });
  });

  it("honors the per-request thinking override", async () => {
    const { provider, body } = setup([chunk({ content: "ok" })], {
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    });
    await collect(provider.stream!({ ...request, thinking: false }));
    expect(body()!.reasoning_effort).toBe("none");
  });

  it("lets a text-only model see pictures through a vision reader", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const describeImages = vi.fn(async (client: OpenAI, input: VisionRead) => {
      expect(client).toBeDefined();
      expect(input.images).toHaveLength(1);
      return 'A login form with the error "Invalid password".';
    });
    const { provider, body } = setup(
      [chunk({ content: "The form says invalid password." })],
      {
        visionModel: "meta/vision-test",
      },
      describeImages,
    );

    const deltas = await collect(provider.stream!({ ...request, images }));

    expect(describeImages).toHaveBeenCalledOnce();
    expect(describeImages.mock.calls[0]?.[1]).toMatchObject({
      model: "meta/vision-test",
      question: request.message,
    });
    const sent = body()!;
    // The answer still comes from the main model, with the picture description in the prompt.
    expect(sent.model).toBe("nvidia/test-model");
    const messages = sent.messages as { role: string; content: unknown }[];
    const newest = messages.at(-1)!;
    expect(typeof newest.content).toBe("string");
    expect(newest.content).toContain("Invalid password");
    expect(newest.content).not.toContain("can't see images");
    expect(deltas).toEqual([{ type: "text", text: "The form says invalid password." }]);
  });

  it("keeps the honest picture note when the vision reader is unavailable", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const describeImages = vi.fn(async () => {
      throw new Error("vision model is offline");
    });
    const { provider, body } = setup(
      [chunk({ content: "ok" })],
      {
        visionModel: "meta/vision-test",
      },
      describeImages,
    );

    const deltas = await collect(provider.stream!({ ...request, images }));

    const newest = (body()!.messages as { content: string }[]).at(-1)!;
    expect(newest.content).toContain("attached a picture");
    expect(newest.content).toContain("can't see images");
    expect(deltas).toEqual([{ type: "text", text: "ok" }]);
  });

  it("sends image parts directly to a non-Nemotron vision model without Nemotron-only fields", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const describeImages = vi.fn();
    const { provider, body } = setup(
      [chunk({ content: "I see it." })],
      {
        model: "meta/llama-3.2-90b-vision-instruct",
      },
      describeImages,
    );

    await collect(provider.stream!({ ...request, images }));

    expect(describeImages).not.toHaveBeenCalled();
    const sent = body()!;
    expect(sent.chat_template_kwargs).toBeUndefined();
    const newest = (sent.messages as { content: unknown }[]).at(-1)!;
    expect(Array.isArray(newest.content)).toBe(true);
    expect((newest.content as { type: string }[]).some((part) => part.type === "image_url")).toBe(true);
  });

  it("lets an Omni main model reason while seeing the picture", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const describeImages = vi.fn();
    const { provider, body } = setup(
      [chunk({ content: "I see the error." })],
      { model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning" },
      describeImages,
    );

    await collect(provider.stream!({ ...request, images }));

    expect(describeImages).not.toHaveBeenCalled();
    const sent = body()!;
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: true, reasoning_budget: 1228 });
    const newest = (sent.messages as { content: unknown }[]).at(-1)!;
    expect(Array.isArray(newest.content)).toBe(true);
    expect((newest.content as { type: string }[]).some((part) => part.type === "image_url")).toBe(true);
  });

  it("sends the picture to the vision client, not the normal one", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const normalCreate = vi.fn(async () => {
      throw new Error("the normal client must not read pictures");
    });
    const visionCreate = vi.fn(async () => ({
      choices: [{ message: { content: "A terminal showing a failed test." } }],
    }));
    const normalClient = { chat: { completions: { create: normalCreate } } } as unknown as OpenAI;
    const visionClient = { chat: { completions: { create: visionCreate } } } as unknown as OpenAI;
    const createStream = vi.fn(async () => {
      return (async function* () {
        yield chunk({ content: "The test failed." });
      })();
    });
    const provider = createNvidiaProvider({
      client: normalClient,
      visionClient,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-one",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
        maxTokens: 2048,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });

    await collect(provider.stream!({ ...request, images }));

    expect(visionCreate).toHaveBeenCalledOnce();
    expect(normalCreate).not.toHaveBeenCalled();
  });

  it("asks the Omni reader for observations with thinking off", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 800, height: 600 },
    ];
    const create = vi.fn(async () => ({
      choices: [{ message: { content: 'A login form with the error "Invalid password".' } }],
    }));
    const fakeClient = { chat: { completions: { create } } } as unknown as OpenAI;
    const createStream = vi.fn(async () => {
      return (async function* () {
        yield chunk({ content: "The form says invalid password." });
      })();
    });
    const provider = createNvidiaProvider({
      client: fakeClient,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        visionModel: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
        maxTokens: 2048,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });

    await collect(provider.stream!({ ...request, images }));

    expect(create).toHaveBeenCalledOnce();
    const [sent, visionOptions] = create.mock.calls[0] as unknown as [
      Record<string, unknown>,
      { signal: AbortSignal },
    ];
    expect(sent.model).toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning");
    expect(sent.max_tokens).toBe(2048);
    expect(sent.stream).toBe(false);
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(visionOptions.signal.aborted).toBe(false);
  });

  it("maps Low / Medium / High to Super VL's native reasoning_effort without token budgets", async () => {
    for (const [effort, expected] of [
      ["low", "low"],
      ["medium", "medium"],
      ["high", "high"],
    ] as const) {
      const run = setup([chunk({ content: "ok" })], {
        model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      });
      await collect(run.provider.stream!({ ...request, effort }));
      const sent = run.body()!;
      expect(sent.reasoning_effort).toBe(expected);
      expect(sent.chat_template_kwargs).toEqual({ enable_thinking: true });
      expect(sent.reasoning_budget).toBeUndefined();
      expect(sent.thinking_token_budget).toBeUndefined();
    }
  });

  it("turns Super VL reasoning fully off in Fast and Coding modes", async () => {
    for (const mode of ["fast", "coding"] as const) {
      const run = setup([chunk({ content: "ok" })], {
        model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      });
      await collect(run.provider.stream!({ ...request, mode, effort: "high" }));
      const sent = run.body()!;
      expect(sent.reasoning_effort).toBe("none");
      expect(sent.chat_template_kwargs).toEqual({ enable_thinking: false });
      expect(sent.reasoning_budget).toBeUndefined();
    }
  });

  it("reads attached images natively on Super VL with no second vision call", async () => {
    const images: AiImage[] = [
      { dataUrl: "data:image/jpeg;base64,AAAA", mime: "image/jpeg", width: 800, height: 600 },
    ];
    const describeImages = vi.fn();
    const run = setup(
      [chunk({ content: "The sign says STOP." })],
      { model: "nvidia/nemotron-3.5-super-vl-120b-a12b" },
      describeImages,
    );

    await collect(run.provider.stream!({ ...request, effort: "medium", images }));

    expect(describeImages).not.toHaveBeenCalled();
    const sent = run.body()!;
    expect(sent.reasoning_effort).toBe("medium");
    const newest = (sent.messages as { content: unknown }[]).at(-1)!;
    expect(Array.isArray(newest.content)).toBe(true);
    expect((newest.content as { type: string }[]).some((part) => part.type === "image_url")).toBe(true);
  });

  it("uses the compact fast model for text-only Fast requests but keeps Super VL for pictures", async () => {
    const text = setup([chunk({ content: "quick" })], {
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      fastModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
    });
    await collect(text.provider.stream!({ ...request, mode: "fast" }));
    expect(text.body()!.model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
    expect(text.body()!.chat_template_kwargs).toEqual({ enable_thinking: false });

    const withPicture = setup([chunk({ content: "I see it." })], {
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      fastModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
    });
    await collect(
      withPicture.provider.stream!({
        ...request,
        mode: "fast",
        images: [{ dataUrl: "data:image/png;base64,AAAA", mime: "image/png", width: 10, height: 10 }],
      }),
    );
    expect(withPicture.body()!.model).toBe("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(withPicture.body()!.reasoning_effort).toBe("none");
  });

  it("falls back to the main model if the compact fast model is not served", async () => {
    const bodies: Record<string, unknown>[] = [];
    let call = 0;
    const createStream = vi.fn(async (_client: OpenAI, sent: unknown) => {
      bodies.push(sent as Record<string, unknown>);
      if (call++ === 0) {
        const error = new Error("model not found") as Error & { status: number };
        error.status = 404;
        throw error;
      }
      return (async function* () {
        yield chunk({ content: "ok" });
      })();
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        fastModel: "nvidia/missing-fast-model",
        maxTokens: 16_384,
        enableThinking: true,
        firstTokenTimeoutMs: 1000,
      },
    });

    expect((await collect(provider.stream!({ ...request, mode: "fast" }))).map((d) => d.text).join("")).toBe(
      "ok",
    );
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.model).toBe("nvidia/missing-fast-model");
    expect(bodies[1]!.model).toBe("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(bodies[1]!.reasoning_effort).toBe("none");
  });

  it("does not retry NVIDIA's hosted safety-screening outage and explains it clearly", async () => {
    const createStream = vi.fn(async () => {
      throw Object.assign(new Error("503"), {
        status: 503,
        error: { message: "content safety screening is temporarily unavailable" },
      });
    });
    const provider = createNvidiaProvider({
      client: {} as OpenAI,
      createStream: createStream as never,
      retryWait: async () => {},
      settings: {
        apiKey: "nvapi-test",
        model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        visionModel: "",
        maxTokens: 2048,
        enableThinking: false,
        firstTokenTimeoutMs: 1000,
      },
    });

    await expect(collect(provider.stream!(request))).rejects.toMatchObject({
      code: "vision_unavailable",
      status: 503,
    });
    expect(createStream).toHaveBeenCalledTimes(1);
  });

  it("fails clearly when no key is configured", async () => {
    const provider = createNvidiaProvider({
      settings: { apiKey: "" },
      createStream: async () => {
        throw new Error("should not be called");
      },
    });
    await expect(collect(provider.stream!(request))).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("buildMessages", () => {
  it("preserves long newest message context when a text-only model receives an image", () => {
    const message = "x".repeat(20_000) + "IMPORTANT_END";
    const messages = buildMessages({
      message,
      images: [{ dataUrl: "data:image/png;base64,AA==", mime: "image/png", width: 1, height: 1 }],
    });
    expect(messages.at(-1)?.content).toContain("IMPORTANT_END");
    expect(messages.at(-1)?.content).toContain("can't see images");
  });

  it("keeps only the last 20 turns", () => {
    const history = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 ? "assistant" : "user") as "user" | "assistant",
      content: `m${i}`,
    }));
    const messages = buildMessages({ message: "new", history });
    expect(messages).toHaveLength(1 + 20 + 1);
    expect(messages[1].content).toBe("m10");
    expect(messages.at(-1)).toEqual({ role: "user", content: "new" });
  });

  it("drops empty history entries", () => {
    const messages = buildMessages({
      message: "new",
      history: [
        { role: "user", content: "  " },
        { role: "assistant", content: "kept" },
      ],
    });
    expect(messages.map((m) => m.content)).toEqual([SYSTEM_PROMPT, "kept", "new"]);
  });
});
