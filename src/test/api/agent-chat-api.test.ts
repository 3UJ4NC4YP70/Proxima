/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
/**
 * Integration tests for Phase 10: Universal Autonomous Agent persistence &
 * resumable checkpoints inside POST /api/chat (real PGlite Postgres + fake AI).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AiProviderError } from "@/lib/ai/types";
import { createTestDb, type TestDb } from "@/test/test-db";
import { readSse, replyText, req } from "./helpers";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  userId: null as string | null,
  responses: [] as (string | Error)[],
  providerModes: [] as (string | undefined)[],
  requestModes: [] as (string | undefined)[],
  requests: [] as { message?: string; system?: string }[],
  repository: {
    id: 1,
    name: "proxima",
    fullName: "octocat/proxima",
    private: false,
    url: "https://github.com/octocat/proxima",
    description: null,
    defaultBranch: "main",
    updatedAt: null,
  },
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_t, prop) => Reflect.get(state.db as object, prop) }),
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (state.userId ? { user: { id: state.userId } } : null)),
}));
vi.mock("@/lib/connectors/github", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/connectors/github")>();
  return {
    ...real,
    resolveGithubRepositorySelection: vi.fn(async () => state.repository),
  };
});
vi.mock("@/lib/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai")>();
  return {
    ...real,
    getAiProvider: (mode?: string) => {
      state.providerModes.push(mode);
      return {
        id: "fake-agent",
        label: "Fake Agent AI",
        async *stream(request: { mode?: string; message?: string; system?: string }) {
          state.requestModes.push(request.mode);
          state.requests.push({ message: request.message, system: request.system });
          const next = state.responses.shift();
          if (next instanceof Error) throw next;
          yield { type: "text" as const, text: next ?? "" };
        },
      };
    },
  };
});

import { POST as postChat } from "@/app/api/chat/route";

let tdb: TestDb;
let userId: string;

const callChat = (body: Record<string, unknown>) =>
  postChat(req("/api/chat", { method: "POST", body }), { params: Promise.resolve({}) });

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
  const user = await tdb.prisma.user.create({
    data: { email: "agent-test@example.com", name: "Agent Tester", onboardedAt: new Date() },
  });
  userId = user.id;
});

beforeEach(async () => {
  vi.stubEnv("AUTH_SECRET", "agent-chat-test-signing-secret");
  state.userId = userId;
  state.responses = [];
  state.providerModes = [];
  state.requestModes = [];
  state.requests = [];
  await tdb.prisma.conversation.deleteMany({ where: { userId } });
  await tdb.prisma.rateLimit.deleteMany();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await tdb.close();
});

describe("POST /api/chat — Persistent Autonomous Agent Checkpoints", () => {
  it("executes a multi-step /agent task across durable checkpoints and verifies completion", async () => {
    state.responses = [
      // Invocation 1: plan + step 1 tool action
      '{"steps":["Compute 14 * 6","Validate JSON output"]}',
      '{"tool":"calculate","args":{"expression":"14 * 6"}}',
      // Invocation 2 (agentContinue): step 2 tool action + final verified summary
      '{"tool":"validate_json","args":{"input":"{\\"result\\":84}"}}',
      "Verified: 14 * 6 = 84 and the JSON payload is valid.",
    ];

    // Turn 1: plans & executes step 1, persists checkpoint, hands off via agent-continue
    const res1 = await callChat({ message: "/agent Compute 14 * 6 and validate JSON" });
    expect(res1.status).toBe(200);
    const events1 = await readSse(res1);
    const cont = events1.find((e) => e.event === "agent-continue");
    expect(cont).toBeDefined();
    const contData = cont?.data as {
      conversationId: string;
      completedSteps: number;
      totalSteps: number;
      retry: boolean;
    };
    expect(contData.completedSteps).toBe(1);
    expect(contData.totalSteps).toBe(2);
    expect(contData.retry).toBe(false);
    // Internal step progress is reported to the Thinking Viewport via
    // thinking-activity events, never as visible assistant text.
    expect(replyText(events1)).not.toContain("Step");
    expect(events1.some((e) => e.event === "thinking-activity")).toBe(true);

    // Verify durable checkpoint is saved in Postgres before turn 2
    const savedMid = await tdb.prisma.message.findFirst({
      where: { conversationId: contData.conversationId, role: "assistant" },
    });
    expect(savedMid?.generationProgress).toMatchObject({
      kind: "universal-agent",
      currentStepIndex: 1,
    });

    // Turn 2: resumes from persisted checkpoint, finishes step 2, verifies, clears generationProgress
    const res2 = await callChat({
      message: "/agent Compute 14 * 6 and validate JSON",
      conversationId: contData.conversationId,
      retry: true,
      agentContinue: true,
    });
    expect(res2.status).toBe(200);
    const events2 = await readSse(res2);
    const done = events2.find((e) => e.event === "done");
    expect(done).toBeDefined();
    expect((done?.data as { text: string }).text).toContain("Verified: 14 * 6 = 84");

    const savedFinal = await tdb.prisma.message.findFirst({
      where: { conversationId: contData.conversationId, role: "assistant" },
    });
    expect(savedFinal?.generationProgress).toBeNull();
    expect(savedFinal?.content).toContain("84");
  });

  it("recovers cleanly when step 2 times out without losing completed step 1", async () => {
    state.responses = [
      // Turn 1: plan + step 1 succeeds
      '{"steps":["Compute 9 + 11","Check UTC timestamp"]}',
      '{"tool":"calculate","args":{"expression":"9 + 11"}}',
      // Turn 2: provider times out while selecting step 2
      new AiProviderError("Upstream timed out", "timeout"),
      // Turn 3 (automatic retry from checkpoint): step 2 succeeds + summary
      '{"tool":"current_time","args":{}}',
      "Completed both steps: sum is 20 and timestamp recorded.",
    ];

    const res1 = await callChat({ message: "/agent Add 9 and 11 then check time" });
    const events1 = await readSse(res1);
    const convId = (events1.find((e) => e.event === "agent-continue")?.data as { conversationId: string })
      .conversationId;

    // Turn 2 times out → emits agent-continue { retry: true } with completedSteps still 1
    const res2 = await callChat({
      message: "/agent Add 9 and 11 then check time",
      conversationId: convId,
      retry: true,
      agentContinue: true,
    });
    const events2 = await readSse(res2);
    const retryEvent = events2.find((e) => e.event === "agent-continue");
    expect(retryEvent?.data).toMatchObject({ conversationId: convId, completedSteps: 1, retry: true });

    // Turn 3 resumes from step 2 and completes cleanly
    const res3 = await callChat({
      message: "/agent Add 9 and 11 then check time",
      conversationId: convId,
      retry: true,
      agentContinue: true,
    });
    const events3 = await readSse(res3);
    const done = events3.find((e) => e.event === "done");
    expect(done).toBeDefined();
    expect((done?.data as { text: string }).text).toContain("sum is 20");
  });

  it("retries a failed agent action at the same checkpoint without stalling", async () => {
    state.responses = [
      '{"steps":["Compute ratio"]}',
      '{"tool":"calculate","args":{"expression":"10 / 0"}}',
      '{"tool":"calculate","args":{"expression":"10 / 2"}}',
      "The corrected ratio is 5.",
    ];

    const first = await callChat({ message: "/agent Compute ratio" });
    const firstEvents = await readSse(first);
    const continuation = firstEvents.find((event) => event.event === "agent-continue");
    expect(continuation?.data).toMatchObject({ completedSteps: 0, retry: true });
    const conversationId = (continuation?.data as { conversationId: string }).conversationId;

    const second = await callChat({
      message: "/agent Compute ratio",
      conversationId,
      retry: true,
      agentContinue: true,
    });
    const secondEvents = await readSse(second);
    expect(secondEvents.find((event) => event.event === "done")).toBeDefined();
    expect(replyText(secondEvents)).toContain("corrected ratio is 5");
  });

  it("rejects stale or forged agentContinue requests with 409 stale_checkpoint", async () => {
    const conv = await tdb.prisma.conversation.create({
      data: {
        userId,
        title: "Normal chat",
        messages: { create: { role: "user", content: "/agent test" } },
      },
    });
    const res = await callChat({
      message: "/agent test",
      conversationId: conv.id,
      retry: true,
      agentContinue: true,
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("stale_checkpoint");
  });

  it("activates multi-step agent mode via agentMode: true using expanded sandboxed tools", async () => {
    state.responses = [
      '{"steps":["Convert 10 km to miles"]}',
      '{"tool":"convert_units","args":{"value":10,"from":"km","to":"mi"}}',
      "10 km equals approximately 6.213712 miles.",
    ];

    const res = await callChat({ message: "Convert 10 km to miles", agentMode: true });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const done = events.find((e) => e.event === "done");
    expect(done).toBeDefined();
    expect((done?.data as { text: string }).text).toContain("6.213712");
  });

  it("uses the full model for every repository Agent call even when Fast chat was selected", async () => {
    state.responses = [
      '{"steps":["Read the selected repository"]}',
      '{"tool":null,"args":{}}',
      "Repository inspection completed.",
    ];

    const res = await callChat({
      message: "Can you read my repo",
      agentMode: true,
      mode: "fast",
      githubRepository: { fullName: "octocat/proxima" },
    });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    expect(events.find((e) => e.event === "done")).toBeDefined();
    expect(state.providerModes).toEqual(["fast", "thinking"]);
    expect(state.requestModes).toEqual(["thinking", "thinking", "thinking"]);
  });

  it("persists only the repository name and the longer step budget for continuation", async () => {
    state.responses = [
      '{"steps":["Read the selected repository","Summarize the result"]}',
      '{"tool":null,"args":{}}',
    ];

    const res = await callChat({
      message: "Can you read my repo",
      agentMode: true,
      githubRepository: { fullName: "octocat/proxima" },
    });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const continuation = events.find((event) => event.event === "agent-continue");
    const conversationId = (continuation?.data as { conversationId?: string } | undefined)?.conversationId;
    expect(conversationId).toBeDefined();

    const saved = await tdb.prisma.message.findFirst({
      where: { conversationId, role: "assistant" },
    });
    const progress = saved?.generationProgress as {
      repository?: Record<string, unknown>;
      budget?: { stepTimeoutMs?: number };
    } | null;
    expect(progress?.repository).toEqual({ fullName: "octocat/proxima" });
    expect(progress?.budget?.stepTimeoutMs).toBe(120_000);
  });

  it("redacts credentials from destructive command approval details", async () => {
    state.responses = [
      '{"steps":["Push the selected repository"]}',
      '{"tool":"repository_command","args":{"command":"git","args":["push","https://user:secret-token@github.com/octocat/proxima.git","main"]}}',
    ];

    const res = await callChat({
      message: "Push my repo",
      agentMode: true,
      githubRepository: { fullName: "octocat/proxima" },
    });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const approval = events.find((event) => event.event === "agent-approval");
    expect(approval?.data).toMatchObject({ stepId: "step-1", toolName: "repository_command" });
    expect(JSON.stringify(approval?.data)).not.toContain("secret-token");
    expect(JSON.stringify(approval?.data)).toContain("[redacted]");
  });

  it("rejects a repository selection when Agent mode is off", async () => {
    const res = await callChat({
      message: "Can you read my repo",
      githubRepository: { fullName: "octocat/proxima" },
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      error: {
        code: "bad_request",
        message: "Turn on Agent mode before selecting a GitHub repository.",
      },
    });
    expect(state.responses).toHaveLength(0);
  });

  it("runs a direct shell command in real Linux and returns its output", async () => {
    vi.stubEnv("VERCEL", "1");
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          result: {
            command: "cat aayusha.js",
            cwd: "/workspace",
            stdout: "export const name = 'Aayusha';",
            stderr: "",
            exitCode: 0,
            durationMs: 12,
            timedOut: false,
            truncated: false,
            source: "real-linux",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await callChat({ message: "/cmd cat aayusha.js" });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const text = replyText(events);
    expect(text).toContain("real-linux");
    expect(text).toContain("Aayusha");
    expect(events.find((event) => event.event === "done")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toContain("/api/cloud-sandbox/command");
    expect(JSON.parse(String(init.body))).toMatchObject({ command: "cat aayusha.js" });
  });

  it("does not replace a real shell failure with simulated output", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: "sandbox unavailable" } }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const res = await callChat({ message: "/cmd cat aayusha.js" });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    expect(events.find((event) => event.event === "error")?.data).toMatchObject({
      code: "sandbox_failed",
      retryable: true,
    });
    expect(replyText(events)).not.toContain("proxima-terminal");
  });

  it("rejects a simulated bridge result instead of relabeling it as real Linux", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            result: {
              command: "pwd",
              cwd: "/workspace",
              stdout: "simulated",
              stderr: "",
              exitCode: 0,
              durationMs: 1,
              source: "virtual",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const res = await callChat({ message: "/cmd pwd" });
    const events = await readSse(res);
    expect(events.find((event) => event.event === "error")?.data).toMatchObject({ code: "sandbox_failed" });
    expect(replyText(events)).not.toContain("proxima-terminal");
  });

  it("feeds a real AI-generated command result into the next model round", async () => {
    vi.stubEnv("VERCEL", "1");
    state.responses = [
      "<proxima_cmd>cat aayusha.js</proxima_cmd>",
      "The file was read successfully.",
    ];
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          result: {
            command: "cat aayusha.js",
            cwd: "/workspace",
            stdout: "export const name = 'Aayusha';",
            stderr: "",
            exitCode: 0,
            durationMs: 9,
            timedOut: false,
            truncated: false,
            source: "real-linux",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const conversation = await tdb.prisma.conversation.create({
      data: {
        userId,
        title: "Aayusha file",
        messages: {
          create: [
            { role: "user", content: "Create aayusha.js" },
            {
              role: "assistant",
              content: "```js aayusha.js\nexport const name = 'Aayusha';\n```",
            },
          ],
        },
      },
    });

    const res = await callChat({
      message: "Read aayusha.js",
      agentMode: true,
      conversationId: conversation.id,
    });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    expect(events.find((event) => event.event === "done")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body)).files).toEqual([
      { path: "aayusha.js", content: "export const name = 'Aayusha';" },
    ]);
    expect(state.requests).toHaveLength(2);
    expect(state.requests[1]?.message).toContain("Real Linux shell execution results");
    expect(state.requests[1]?.message).toContain("source: REAL LINUX");
    expect(state.requests[1]?.message).toContain("outcome: success");
    expect(state.requests[1]?.message).toContain("Aayusha");
  });

  it("does not simulate a signed-in temporary direct command", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: "not configured" } }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const res = await callChat({ message: "/cmd pwd", temporary: true });
    const events = await readSse(res);
    expect(events.find((event) => event.event === "error")?.data).toMatchObject({ code: "sandbox_failed" });
    expect(replyText(events)).not.toContain("proxima-terminal");
  });

  it("does not simulate a signed-in direct command when no persistent provider is configured", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: "not configured" } }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const res = await callChat({ message: "/cmd cat aayusha.js" });
    const events = await readSse(res);
    expect(events.find((event) => event.event === "error")?.data).toMatchObject({
      code: "sandbox_failed",
    });
    expect(replyText(events)).not.toContain("proxima-terminal");
  });

  it("reports a missing durable shell without mislabeling it as an AI response", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("VERCEL_TOKEN", "");
    vi.stubEnv("VERCEL_TEAM_ID", "");
    vi.stubEnv("VERCEL_ORG_ID", "");
    vi.stubEnv("VERCEL_PROJECT_ID", "");
    vi.stubEnv("PROXIMA_LOCAL_SHELL", "");
    vi.stubEnv("PROXIMA_REAL_SHELL_PROVIDER", "");
    vi.stubEnv("SANDBOX_API_URL", "");
    vi.stubEnv("SANDBOX_API_SECRET", "");

    const res = await callChat({ message: "run ls", agentMode: true });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const error = events.find((event) => event.event === "error")?.data as {
      code?: string;
      message?: string;
      retryable?: boolean;
    };
    expect(error).toMatchObject({ code: "sandbox_not_configured", retryable: false });
    expect(error?.message).toContain("No durable real Linux shell is configured");
    expect(error?.message).not.toContain("unexpected answer");
    expect(state.requests).toHaveLength(0);
  });

  it("surfaces redacted root-cause detail when a repository tool fails", async () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            result: {
              callId: "call-1",
              toolName: "repository_status",
              ok: false,
              output: "",
              error: "Could not clone octocat/proxima using ghp_secretToken1234567890",
              code: "tool_failed",
              retryable: false,
              durationMs: 1,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    state.responses = [
      '{"steps":["Check repository"]}',
      '{"tool":"repository_status","args":{}}',
    ];

    const res = await callChat({
      message: "Can you check my repo",
      agentMode: true,
      githubRepository: { fullName: "octocat/proxima" },
    });
    expect(res.status).toBe(200);
    const events = await readSse(res);
    const err = events.find((event) => event.event === "error")?.data as {
      code?: string;
      message?: string;
    };
    expect(err.code).toBe("repository_failed");
    expect(err.message).toContain("Could not clone octocat/proxima");
    expect(err.message).not.toContain("ghp_secretToken1234567890");
    expect(err.message).toContain("[redacted]");
  });
});
