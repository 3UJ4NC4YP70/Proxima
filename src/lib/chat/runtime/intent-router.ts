/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { isAgentTaskRequest } from "@/lib/ai/agent/runner";
import { isExplicitCodeBuildRequest, isMultiFileCodingRequest } from "@/lib/ai/coding-task";
import { resolveChatMode, resolveModeConfig, type ChatMode, type ModeConfig } from "@/lib/ai/modes";
import { apiErrors } from "@/lib/api/http";
import { hasCommandPromptIntent } from "@/lib/sandbox/chat-command-bridge";
import type { ChatRequest } from "@/lib/validation";

/**
 * Intent resolution for POST /api/chat, extracted from the route handler.
 * Pure derivation from the parsed request: which mode answers, whether the
 * message is an explicit agent task, a shell-command prompt, or a
 * multi-file coding build, plus the well-formedness checks for coding /
 * agent continuations.
 *
 * One deliberate non-goal: escalating `answerMode` to "coding" when
 * resuming a coding checkpoint needs database state, so that stays in the
 * handler (which reads `intent.answerMode` as its starting value).
 */
export type ChatIntent = {
  /** The mode the client asked for (or the configured default). */
  mode: ChatMode;
  /**
   * Initial answering mode. An explicitly selected mode is authoritative;
   * only the implicit default may escalate a multi-file build to Coding.
   */
  answerMode: ChatMode;
  /** Config for the initial answerMode. Not recomputed on later escalation. */
  modeConfig: ModeConfig;
  /** Temporary chats never persist and never touch memory. */
  temporary: boolean;
  explicitAgentIntent: boolean;
  commandPromptIntent: boolean;
  multiFileIntent: boolean;
  /**
   * Message-local code-build detection for provider/budget routing.
   * Deliberately wider than the runner's file-plan intent (which also
   * excludes follow-up single-file edits): routing only picks a provider
   * and an output floor, never the answering persona.
   */
  codeBuildIntent: boolean;
};

export function resolveChatIntent(
  input: ChatRequest,
  attachmentNames: readonly string[],
): ChatIntent {
  const mode = resolveChatMode(input.mode);
  const explicitAgentIntent =
    isAgentTaskRequest(input.message, input.agentMode) || Boolean(input.githubRepository);
  const commandPromptIntent = hasCommandPromptIntent(input.message);
  const multiFileIntent =
    !explicitAgentIntent &&
    isMultiFileCodingRequest([input.message, ...attachmentNames].join("\n"));
  const codeBuildIntent = !explicitAgentIntent && isExplicitCodeBuildRequest(input.message);
  const answerMode: ChatMode = input.mode === undefined && multiFileIntent ? "coding" : mode;
  return {
    mode,
    answerMode,
    modeConfig: resolveModeConfig(answerMode),
    temporary: input.temporary === true,
    explicitAgentIntent,
    commandPromptIntent,
    multiFileIntent,
    codeBuildIntent,
  };
}

/**
 * Continuations must be signed-in, saved-chat retries with their step
 * payload; anything else is a malformed (or forged) continuation request.
 */
export function assertContinuationShape(
  input: ChatRequest,
  userId: string | null,
  temporary: boolean,
): void {
  if (
    input.codingContinue &&
    (!userId || temporary || !input.conversationId || !input.retry || !input.codingStep)
  ) {
    throw apiErrors.badRequest("Invalid coding continuation.");
  }
  if (input.agentContinue && (!userId || temporary || !input.conversationId || !input.retry)) {
    throw apiErrors.badRequest("Invalid agent continuation.");
  }
}
