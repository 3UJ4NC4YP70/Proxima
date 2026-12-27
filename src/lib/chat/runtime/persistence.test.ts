/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentCheckpoint } from "@/lib/ai/agent";
import { createAgentCheckpoint } from "@/lib/ai/agent";
import type { CodingTaskProgress } from "@/lib/ai/coding-task";
import type { ChatRequest } from "@/lib/validation";

const dbMock = vi.hoisted(() => ({
  findFirst: vi.fn(),
  createConversation: vi.fn(),
  createMessage: vi.fn(),
  updateConversation: vi.fn(),
  transaction: vi.fn(),
}));
const resolveRepo = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: {
    conversation: {
      findFirst: dbMock.findFirst,
      create: dbMock.createConversation,
      update: dbMock.updateConversation,
    },
    message: { create: dbMock.createMessage },
    $transaction: dbMock.transaction,
  },
}));

vi.mock("@/lib/connectors/github", () => ({
  resolveGithubRepositorySelection: resolveRepo,
}));

// The coding reader is exercised for real by coding-task's own tests; here
// we only need it to recognise a marker progress so resume branching runs.
vi.mock("@/lib/ai/coding-task", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/ai/coding-task")>();
  return {
    ...actual,
    readCodingTaskProgress: (value: unknown): CodingTaskProgress | null =>
      (value as { marker?: unknown } | null)?.marker === "coding"
        ? {
            kind: "multi-file-coding",
            version: 1,
            state: "interrupted",
            files: [{ path: "src/a.ts", purpose: "make it" }],
            completedFiles: [],
            currentFile: "src/a.ts",
          }
        : null,
  };
});

import { persistUserMessage, resolveCheckpointRepository } from "./persistence";

const input = (overrides: Partial<ChatRequest>): ChatRequest =>
  ({ message: "hello", ...overrides }) as ChatRequest;

const msg = (id: string, role: "user" | "assistant", content: string, extra: object = {}) => ({
  id,
  role,
  content,
  attachments: null,
  generationProgress: null,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops as never[]));
});

describe("persistUserMessage", () => {
  it("creates a new conversation with the first message nested", async () => {
    dbMock.createConversation.mockResolvedValue({
      id: "conv-1",
      messages: [{ id: "m1" }],
    });
    const result = await persistUserMessage({
      userId: "u1",
      input: input({ message: "make a haiku about rain" }),
      historyLimit: 20,
      messageAttachments: [],
    });
    expect(result.conversationId).toBe("conv-1");
    expect(result.userMessageId).toBe("m1");
    expect(result.title).toContain("haiku");
    expect(result.priorMessages).toEqual([]);
    const data = dbMock.createConversation.mock.calls[0][0].data;
    expect(data.messages.create).toEqual({ role: "user", content: "make a haiku about rain" });
  });

  it("appends to an existing conversation and returns prior turns newest-first", async () => {
    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "Existing title",
      _count: { messages: 3 },
      messages: [msg("m3", "assistant", "third"), msg("m2", "user", "second"), msg("m1", "user", "first")],
    });
    dbMock.createMessage.mockResolvedValue({ id: "m4" });
    const result = await persistUserMessage({
      userId: "u1",
      input: input({ message: "fourth", conversationId: "conv-1" }),
      historyLimit: 20,
      messageAttachments: [],
    });
    expect(result.userMessageId).toBe("m4");
    expect(result.title).toBe("Existing title");
    expect(result.priorMessages.map((m) => m.id)).toEqual(["m3", "m2", "m1"]);
    expect(dbMock.createMessage).toHaveBeenCalledOnce();
    expect(dbMock.transaction).toHaveBeenCalledOnce();
  });

  it("derives a title for a brand-new empty conversation saved under the default title", async () => {
    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "New Chat Session",
      _count: { messages: 0 },
      messages: [],
    });
    dbMock.createMessage.mockResolvedValue({ id: "m1" });
    const result = await persistUserMessage({
      userId: "u1",
      input: input({ message: "explain recursion simply", conversationId: "conv-1" }),
      historyLimit: 20,
      messageAttachments: [],
    });
    expect(result.title).toContain("recursion");
  });

  it("throws not-found for a conversation the user does not own", async () => {
    dbMock.findFirst.mockResolvedValue(null);
    await expect(
      persistUserMessage({
        userId: "u1",
        input: input({ message: "hi", conversationId: "nope" }),
        historyLimit: 20,
        messageAttachments: [],
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("retry of the last user message reuses it instead of saving a duplicate", async () => {
    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "T",
      _count: { messages: 2 },
      messages: [msg("m2", "user", "same question"), msg("m1", "assistant", "earlier")],
    });
    const result = await persistUserMessage({
      userId: "u1",
      input: input({ message: "same question", conversationId: "conv-1", retry: true }),
      historyLimit: 20,
      messageAttachments: [],
    });
    expect(result.userMessageId).toBe("m2");
    expect(dbMock.createMessage).not.toHaveBeenCalled();
  });

  it("resumes an interrupted stream reply: prior turns exclude the partial pair", async () => {
    const progress = { kind: "stream", version: 1, state: "interrupted", mode: "thinking" };
    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "T",
      _count: { messages: 4 },
      messages: [
        msg("m4", "assistant", "partial answ", { generationProgress: progress }),
        msg("m3", "user", "the question"),
        msg("m2", "assistant", "earlier answer"),
        msg("m1", "user", "earlier question"),
      ],
    });
    const result = await persistUserMessage({
      userId: "u1",
      input: input({ message: "the question", conversationId: "conv-1", retry: true }),
      historyLimit: 20,
      messageAttachments: [],
    });
    expect(result.resumedAssistant?.content).toBe("partial answ");
    expect(result.userMessageId).toBe("m3");
    expect(result.priorMessages.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect(result.resumedCoding).toBe(false);
    expect(dbMock.createMessage).not.toHaveBeenCalled();
  });

  it("flags coding resume from saved progress and from saved mode", async () => {
    const run = () =>
      persistUserMessage({
        userId: "u1",
        input: input({ message: "build it", conversationId: "conv-1", retry: true }),
        historyLimit: 20,
        messageAttachments: [],
      }).then((r) => r.resumedCoding);

    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "T",
      _count: { messages: 2 },
      messages: [
        msg("m2", "assistant", "partial", { generationProgress: { marker: "coding" } }),
        msg("m1", "user", "build it"),
      ],
    });
    await expect(run()).resolves.toBe(true);

    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "T",
      _count: { messages: 2 },
      messages: [
        msg("m2", "assistant", "partial", {
          generationProgress: { kind: "stream", version: 1, state: "interrupted", mode: "coding" },
        }),
        msg("m1", "user", "build it"),
      ],
    });
    await expect(run()).resolves.toBe(true);
  });

  it("rejects stale coding/agent continuations with 409", async () => {
    dbMock.findFirst.mockResolvedValue({
      id: "conv-1",
      title: "T",
      _count: { messages: 1 },
      messages: [msg("m1", "user", "hi")],
    });
    await expect(
      persistUserMessage({
        userId: "u1",
        input: input({
          message: "hi",
          conversationId: "conv-1",
          retry: true,
          codingContinue: true,
          codingStep: true,
        }),
        historyLimit: 20,
        messageAttachments: [],
      }),
    ).rejects.toMatchObject({ status: 409, code: "stale_checkpoint" });

    await expect(
      persistUserMessage({
        userId: "u1",
        input: input({
          message: "hi",
          conversationId: "conv-1",
          retry: true,
          agentContinue: true,
        }),
        historyLimit: 20,
        messageAttachments: [],
      }),
    ).rejects.toMatchObject({ status: 409, code: "stale_checkpoint" });
  });

  it("attaches metadata to the saved user message when present", async () => {
    dbMock.createConversation.mockResolvedValue({ id: "c1", messages: [{ id: "m1" }] });
    await persistUserMessage({
      userId: "u1",
      input: input({ message: "see attached" }),
      historyLimit: 20,
      messageAttachments: [{ name: "a.ts", size: 3, language: "typescript" }],
    });
    const create = dbMock.createConversation.mock.calls[0][0].data.messages.create;
    expect(create.attachments).toEqual([{ name: "a.ts", size: 3, language: "typescript" }]);
  });
});

describe("resolveCheckpointRepository", () => {
  const checkpointWithRepo = (): AgentCheckpoint => {
    const cp = createAgentCheckpoint("goal", ["step one"]);
    return { ...cp, repository: { fullName: "Octo/Repo" }, budget: { ...cp.budget, stepTimeoutMs: 5_000 } };
  };

  it("passes through when there is no checkpoint", async () => {
    await expect(
      resolveCheckpointRepository({ checkpoint: null, userId: "u1", requestedRepository: null }),
    ).resolves.toEqual({ repository: undefined, checkpoint: null });
  });

  it("rejects switching repositories mid-run (case-insensitive)", async () => {
    await expect(
      resolveCheckpointRepository({
        checkpoint: checkpointWithRepo(),
        userId: "u1",
        requestedRepository: { fullName: "other/repo" },
      }),
    ).rejects.toMatchObject({ status: 409, code: "repository_checkpoint_mismatch" });
    expect(resolveRepo).not.toHaveBeenCalled();
  });

  it("re-resolves the checkpoint repository and raises the step-timeout floor", async () => {
    const repo = { fullName: "Octo/Repo", name: "Repo" };
    resolveRepo.mockResolvedValue(repo);
    const result = await resolveCheckpointRepository({
      checkpoint: checkpointWithRepo(),
      userId: "u1",
      requestedRepository: { fullName: "octo/repo" },
    });
    expect(result.repository).toBe(repo);
    expect(resolveRepo).toHaveBeenCalledWith("u1", "Octo/Repo");
    expect(result.checkpoint?.budget.stepTimeoutMs).toBe(120_000);
  });

  it("rejects a repository request on a checkpoint with no repository scope", async () => {
    const cp = createAgentCheckpoint("goal", ["step"]);
    await expect(
      resolveCheckpointRepository({
        checkpoint: cp,
        userId: "u1",
        requestedRepository: { fullName: "octo/repo" },
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "repository_checkpoint_mismatch",
      message: "This agent run has no repository selection.",
    });
  });
});
