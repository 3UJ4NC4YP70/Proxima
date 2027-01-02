/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_BUILD_MAX_TOKENS } from "@/lib/ai/modes";
import { AiProviderError, type AiProvider, type AiRequest } from "@/lib/ai/types";
import type { SseWriter } from "@/lib/api/sse";
import type { ChatRequest } from "@/lib/validation";

const dbMock = vi.hoisted(() => ({
  createMessage: vi.fn(),
  updateMessage: vi.fn(),
  updateConversation: vi.fn(),
  transaction: vi.fn(),
}));

// The generated Prisma client cannot be built in this sandbox (its engine
// download is blocked); the runner only needs the DbNull sentinel by value.
vi.mock("@/generated/prisma/client", () => ({
  Prisma: { DbNull: "__Prisma_DbNull__" },
  PrismaClient: class {},
}));

vi.mock("@/lib/db", () => ({
  db: {
    message: { create: dbMock.createMessage, update: dbMock.updateMessage },
    conversation: { update: dbMock.updateConversation },
    $transaction: dbMock.transaction,
  },
}));

import { runChatStream, type ChatStreamContext } from "./stream-runner";

function fakeSse() {
  const events: Array<[string, Record<string, unknown>]> = [];
  const sse: SseWriter = {
    send: (event, data) => {
      events.push([event, data as Record<string, unknown>]);
    },
    ping: () => {},
    close: () => {},
    closed: false,
  };
  return { events, sse };
}

const textProvider = (chunks: string[]): AiProvider => ({
  id: "fake",
  label: "fake",
  async *stream() {
    for (const text of chunks) yield { type: "text" as const, text };
  },
});

function baseCtx(overrides: Partial<ChatStreamContext> = {}): ChatStreamContext {
  return {
    userId: "u1",
    answerMode: "thinking",
    conversationId: "c1",
    title: "T",
    userMessageId: "m1",
    resumedAssistant: null,
    resumeCodingProgress: null,
    resumeAgentCheckpoint: null,
    input: { message: "hello" } as unknown as ChatRequest,
    history: [],
    system: "sys",
    identitySection: "",
    memorySection: "",
    skillSection: "",
    provider: textProvider(["Hello ", "world"]),
    prompt: "hello",
    sessionId: "s1",
    signal: new AbortController().signal,
    clientGone: new AbortController(),
    timeout: new AbortController().signal,
    interruptedError: () => new AiProviderError("Request was cancelled", "aborted"),
    temporary: false,
    explicitAgentIntent: false,
    commandPromptIntent: false,
    codeBuildIntent: false,
    repositoryMode: false,
    selectedGithubRepository: null,
    providerPictures: [],
    baseSystem: "sys",
    capabilitySection: "",
    imageTask: null,
    imageRecentTurns: [],
    webTask: null,
    projectZip: null,
    memories: [],
    useMemory: false,
    request: new Request("http://localhost/api/chat", { method: "POST" }),
    requestId: "r1",
    startedAt: Date.now(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  dbMock.createMessage.mockResolvedValue({ id: "m-new" });
  dbMock.updateMessage.mockResolvedValue({});
  dbMock.updateConversation.mockResolvedValue({});
  dbMock.transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops as never[]));
});

describe("runChatStream — plain streaming path", () => {
  it("sends meta, streams tokens, persists the reply and finishes with done", async () => {
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx(), sse);

    const names = events.map(([name]) => name);
    expect(names[0]).toBe("meta");
    expect(events[0][1]).toMatchObject({ conversationId: "c1", answerMode: "thinking" });
    expect(names).toContain("token");
    expect(names).toContain("done");
    expect(names).not.toContain("error");
    expect(
      events
        .filter(([name]) => name === "status")
        .map(([, data]) => data.message)
        .filter((message) => typeof message === "string" && message.startsWith("Step ")),
    ).toEqual([]);
    expect(events.some(([name]) => name === "thinking-activity")).toBe(false);

    const done = events.find(([name]) => name === "done")![1];
    expect(done.messageId).toBe("m-new");
    expect(done.source).toBe("fake");
    expect(done.text).toContain("Hello world");

    // Assistant reply persisted exactly once (create path).
    expect(dbMock.createMessage).toHaveBeenCalledOnce();
    const createData = dbMock.createMessage.mock.calls[0][0].data;
    expect(createData.role).toBe("assistant");
    expect(createData.conversationId).toBe("c1");
  });

  it("grounds the answer in fetched web sources when a web task is resolved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.includes("opensearch")) {
          return Response.json([
            "tesla",
            ["Nikola Tesla"],
            ["Inventor and electrical engineer"],
            ["https://en.wikipedia.org/wiki/Nikola_Tesla"],
          ]);
        }
        if (u.includes("extracts")) {
          return Response.json({
            query: { pages: { "1": { extract: "Nikola Tesla was an inventor." } } },
          });
        }
        if (u.includes("lite.duckduckgo.com")) {
          return new Response("<html><body></body></html>", { headers: { "content-type": "text/html" } });
        }
        return new Response("not found", { status: 404 });
      }),
    );
    try {
      const seen: AiRequest[] = [];
      const provider: AiProvider = {
        id: "fake",
        label: "fake",
        async *stream(req) {
          seen.push(req);
          yield { type: "text" as const, text: "From Wikipedia." };
        },
      };
      const { events, sse } = fakeSse();
      await runChatStream(baseCtx({ provider, webTask: { kind: "search", query: "nikola tesla" } }), sse);
      expect(seen[0]?.message).toContain("Nikola Tesla was an inventor.");
      expect(seen[0]?.message).toContain("en.wikipedia.org/wiki/Nikola_Tesla");
      expect(events.some(([name]) => name === "done")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("answers honestly and never calls the model when the web lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    try {
      const provider = textProvider(["should not stream"]);
      const { events, sse } = fakeSse();
      await runChatStream(baseCtx({ provider, webTask: { kind: "search", query: "anything" } }), sse);
      const tokenText = events
        .filter(([name]) => name === "token")
        .map(([, data]) => (data as { text: string }).text)
        .join("");
      expect(tokenText).toContain("web lookup failed");
      expect(tokenText).not.toContain("should not stream");
      expect(events.some(([name]) => name === "done")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("forwards public summaries without enabling private reasoning", async () => {
    const provider: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream() {
        yield { type: "reasoning-summary" as const, text: "Public summary" };
        yield { type: "reasoning" as const, text: "Private reasoning" };
        yield { type: "text" as const, text: "Answer" };
      },
    };
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx({ provider }), sse);

    expect(events.filter(([name]) => name === "thinking-summary")).toEqual([
      ["thinking-summary", { text: "Public summary" }],
    ]);
    expect(events.some(([name]) => name === "reasoning")).toBe(false);
    expect(events.find(([name]) => name === "done")?.[1]).toMatchObject({ text: "Answer" });
  });

  it("does not turn private reasoning into hardcoded Thinking milestones", async () => {
    const provider: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream() {
        yield { type: "reasoning" as const, text: "private chain of thought" };
        yield { type: "reasoning-summary" as const, text: "Public summary" };
        yield { type: "text" as const, text: "Answer" };
      },
    };
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx({ provider }), sse);

    const steps = events
      .filter(([name]) => name === "status")
      .map(([, data]) => data.message)
      .filter((message) => typeof message === "string" && message.startsWith("Step "));
    expect(steps).toEqual([]);
    expect(events.some(([name]) => name === "thinking-activity")).toBe(false);
    expect(events.some(([name]) => name === "reasoning")).toBe(false);
    expect(JSON.stringify(events)).not.toContain("private chain of thought");
  });

  it("does not emit Thinking milestones in Fast mode", async () => {
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx({ answerMode: "fast" }), sse);
    expect(
      events.some(
        ([name, data]) => name === "status" && String(data.message).startsWith("Step "),
      ),
    ).toBe(false);
  });

  it("passes the code-build token floor only when code-build intent is set", async () => {
    const seen: AiRequest[] = [];
    const capturing: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream(req) {
        seen.push(req);
        yield { type: "text" as const, text: "ok" };
      },
    };
    const { sse } = fakeSse();

    await runChatStream(baseCtx({ provider: capturing, codeBuildIntent: true }), sse);
    expect(seen[0]?.maxTokens).toBe(CODE_BUILD_MAX_TOKENS);

    seen.length = 0;
    await runChatStream(baseCtx({ provider: capturing }), sse);
    expect(seen[0]?.maxTokens).toBeUndefined();
  });

  it("passes the selected mode's reasoning requirement to the provider", async () => {
    const seen: AiRequest[] = [];
    const capturing: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream(req) {
        seen.push(req);
        yield { type: "text" as const, text: "ok" };
      },
    };
    const { sse } = fakeSse();

    await runChatStream(baseCtx({ provider: capturing }), sse);
    expect(seen[0]?.thinking).toBe(true);
    seen.length = 0;
    await runChatStream(baseCtx({ provider: capturing, answerMode: "fast" }), sse);
    expect(seen[0]?.thinking).toBe(false);
  });

  it("never shows a vendor self-description from the streamed reply", async () => {
    const { events, sse } = fakeSse();
    await runChatStream(
      baseCtx({
        provider: textProvider(["I am powered by ", "NVIDIA model. ", "The result is ready."]),
      }),
      sse,
    );
    const done = events.find(([name]) => name === "done")![1];
    expect(done.text).not.toContain("NVIDIA");
    expect(done.text).toContain("I am Proxima, a private AI assistant developed by Sujan Shrestha.");
    expect(done.text).toContain("The result is ready.");
    expect(dbMock.createMessage).toHaveBeenCalledOnce();
  });

  it("surfaces a redacted provider error and never sends done", async () => {
    const failing: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream() {
        throw new AiProviderError("upstream rejected ghp_secret123456", "bad_response", 401);
      },
    };
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx({ provider: failing }), sse);

    const names = events.map(([name]) => name);
    expect(names).not.toContain("done");
    const error = events.find(([name]) => name === "error")![1];
    expect(error.code).toBe("bad_response");
    expect(error.detail).toContain("[redacted]");
    expect(error.detail).not.toContain("ghp_secret123456");
    expect(dbMock.createMessage).not.toHaveBeenCalled();
  });

  it("saves the completed reply silently when the client already left", async () => {
    const clientGone = new AbortController();
    const leaving: AiProvider = {
      id: "fake",
      label: "fake",
      async *stream() {
        yield { type: "text" as const, text: "finished anyway" };
        clientGone.abort();
      },
    };
    const { events, sse } = fakeSse();
    await runChatStream(baseCtx({ provider: leaving, clientGone }), sse);

    const names = events.map(([name]) => name);
    expect(names).not.toContain("done");
    expect(names).not.toContain("error");
    // …but the completed answer was still persisted.
    expect(dbMock.createMessage).toHaveBeenCalledOnce();
  });
});
