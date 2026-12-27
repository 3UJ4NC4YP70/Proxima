/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { readAgentCheckpoint, type AgentCheckpoint } from "@/lib/ai/agent";
import { readCodingTaskProgress, type CodingTaskProgress } from "@/lib/ai/coding-task";
import type { AiHistoryMessage } from "@/lib/ai/types";
import { ApiError, apiErrors } from "@/lib/api/http";
import { DEFAULT_TITLE, makeTitle } from "@/lib/chat/compose";
import { resolveGithubRepositorySelection } from "@/lib/connectors/github";
import type { GithubRepository } from "@/lib/connectors/types";
import { db } from "@/lib/db";
import type { ChatRequest } from "@/lib/validation";

/**
 * Conversation persistence for POST /api/chat, extracted from the route
 * handler (runtime decomposition increment 3).
 *
 * This module owns everything about saving the user's turn and deciding
 * what "prior context" and "resume state" the stream runner starts from:
 *
 * - Signed-in, saved chats: the new message is appended (or an existing
 *   retry reuses the saved one), and the newest `historyLimit` turns are
 *   read in the same query — after saving, that window is exactly the
 *   context the model needs, one round-trip saved.
 * - Retries of an interrupted reply resume from its `generationProgress`
 *   checkpoint (coding plan or agent run) instead of starting over;
 *   stale or mismatched continuations are rejected here, server-side.
 * - Temporary/guest chats never reach this module; the route passes
 *   nulls straight through.
 *
 * `resolveCheckpointRepository` then re-validates a resumed agent
 * checkpoint's repository scope against current GitHub grants — a
 * browser can never switch repositories mid-run.
 */

export type PriorMessage = {
  id: string;
  role: AiHistoryMessage["role"];
  content: string;
  attachments: Prisma.JsonValue | null;
};

export type PersistedTurn = {
  conversationId: string | null;
  title: string | null;
  userMessageId: string | null;
  /** Turns before the current message, newest-first (as read). */
  priorMessages: PriorMessage[];
  resumedAssistant: { id: string; content: string; progress: unknown } | null;
  resumeCodingProgress: CodingTaskProgress | null;
  resumeAgentCheckpoint: AgentCheckpoint | null;
  /** True when the resumed reply was a coding run; the route escalates its answerMode. */
  resumedCoding: boolean;
};

export async function persistUserMessage(opts: {
  userId: string;
  input: ChatRequest;
  historyLimit: number;
  /**
   * Server-built attachment metadata for the user message. Typed loosely
   * because it arrives from compose/image helpers; cast once at the Prisma
   * boundary below (contents are produced by our own pure functions).
   */
  messageAttachments: readonly unknown[];
}): Promise<PersistedTurn> {
  const { input, userId } = opts;
  const userMessage = {
    role: "user" as const,
    content: input.message,
    ...(opts.messageAttachments.length
      ? { attachments: opts.messageAttachments as Prisma.InputJsonValue }
      : {}),
  };

  let conversationId: string | null = null;
  let title: string | null = null;
  let userMessageId: string | null = null;
  let priorMessages: PersistedTurn["priorMessages"] = [];
  let resumedAssistant: PersistedTurn["resumedAssistant"] = null;
  let resumeCodingProgress: CodingTaskProgress | null = null;
  let resumeAgentCheckpoint: AgentCheckpoint | null = null;
  let resumedCoding = false;

  if (input.conversationId) {
    const existing = await db.conversation.findFirst({
      where: { id: input.conversationId, userId },
      select: {
        id: true,
        title: true,
        _count: { select: { messages: true } },
        messages: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          // Read the context now: after saving the new message, this is
          // exactly the history the AI needs. One fewer round-trip than a
          // separate query afterwards.
          take: Math.max(opts.historyLimit, 2),
          select: { id: true, role: true, content: true, attachments: true, generationProgress: true },
        },
      },
    });
    if (!existing) throw apiErrors.notFound("Conversation not found");
    conversationId = existing.id;
    title =
      existing._count.messages === 0 && existing.title === DEFAULT_TITLE
        ? makeTitle(input.message)
        : existing.title;

    const last = existing.messages[0];
    const previous = existing.messages[1];
    const canResume =
      input.retry === true &&
      last?.role === "assistant" &&
      last.generationProgress !== null &&
      previous?.role === "user" &&
      previous.content === input.message;
    if (input.codingContinue && (!canResume || !readCodingTaskProgress(last?.generationProgress))) {
      throw new ApiError(
        409,
        "stale_checkpoint",
        "The coding checkpoint is no longer available. Reload the conversation before retrying.",
      );
    }
    if (input.agentContinue && (!canResume || !readAgentCheckpoint(last?.generationProgress))) {
      throw new ApiError(
        409,
        "stale_checkpoint",
        "The agent checkpoint is no longer available. Reload the conversation before retrying.",
      );
    }
    if (canResume) {
      resumedAssistant = { id: last.id, content: last.content, progress: last.generationProgress };
      resumeCodingProgress = readCodingTaskProgress(last.generationProgress);
      resumeAgentCheckpoint = readAgentCheckpoint(last.generationProgress);
      const savedMode = (last.generationProgress as { mode?: unknown } | null)?.mode;
      resumedCoding = Boolean(resumeCodingProgress || savedMode === "coding");
      priorMessages = existing.messages.slice(2);
      userMessageId = previous.id;
    } else {
      priorMessages = existing.messages;
      if (input.retry && last?.role === "user" && last.content === input.message) {
        // Retry: the user's message is already saved — just answer it again.
        userMessageId = last.id;
      } else {
        const [created] = await db.$transaction([
          db.message.create({ data: { ...userMessage, conversationId }, select: { id: true } }),
          db.conversation.update({ where: { id: conversationId }, data: { title, updatedAt: new Date() } }),
        ]);
        userMessageId = created.id;
      }
    }
  } else {
    title = makeTitle(input.message);
    const created = await db.conversation.create({
      data: { userId, title, messages: { create: userMessage } },
      select: { id: true, messages: { select: { id: true } } },
    });
    conversationId = created.id;
    userMessageId = created.messages[0]?.id ?? null;
  }

  return {
    conversationId,
    title,
    userMessageId,
    priorMessages,
    resumedAssistant,
    resumeCodingProgress,
    resumeAgentCheckpoint,
    resumedCoding,
  };
}

/**
 * Re-resolves a resumed agent checkpoint's repository against current
 * GitHub grants. Returns `repository: undefined` when the checkpoint
 * carries no repository scope — meaning "leave any earlier selection
 * untouched" (the route resolves a requested repository before this
 * point). Checkpoints saved before repository workspaces get their
 * step-timeout budget raised to the current floor so continuations
 * stay compatible without weakening the new budget.
 */
export async function resolveCheckpointRepository(opts: {
  checkpoint: AgentCheckpoint | null;
  userId: string | null;
  requestedRepository: { fullName: string } | null | undefined;
}): Promise<{ repository: GithubRepository | undefined; checkpoint: AgentCheckpoint | null }> {
  const { checkpoint, requestedRepository } = opts;
  if (checkpoint?.repository) {
    const checkpointName = checkpoint.repository.fullName;
    if (requestedRepository && requestedRepository.fullName.toLowerCase() !== checkpointName.toLowerCase()) {
      throw new ApiError(
        409,
        "repository_checkpoint_mismatch",
        "This agent run is bound to a different repository.",
      );
    }
    const repository = await resolveGithubRepositorySelection(opts.userId!, checkpointName);
    return {
      repository,
      checkpoint: {
        ...checkpoint,
        budget: {
          ...checkpoint.budget,
          stepTimeoutMs: Math.max(checkpoint.budget.stepTimeoutMs, 120_000),
        },
      },
    };
  }
  if (checkpoint && requestedRepository) {
    throw new ApiError(
      409,
      "repository_checkpoint_mismatch",
      "This agent run has no repository selection.",
    );
  }
  return { repository: undefined, checkpoint };
}
