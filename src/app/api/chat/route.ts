/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { AI_CODING_TIMEOUT_MS, AI_TIMEOUT_MS, AiProviderError, getAiProvider } from "@/lib/ai";
import { modeSystemPrompt } from "@/lib/ai/mode-prompts";
import { assembleChatBase } from "@/lib/ai/prompt";
import type { AiHistoryMessage } from "@/lib/ai/types";
import { resolveGithubRepositorySelection } from "@/lib/connectors/github";
import type { GithubRepository } from "@/lib/connectors/types";
import { ApiError, apiErrors, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin, hashedClientId } from "@/lib/api/security";
import { createSseStream, SSE_HEADERS } from "@/lib/api/sse";
import { getApiUserId } from "@/lib/auth/api";
import { attachmentMeta, composePrompt } from "@/lib/chat/compose";
import {
  fitHistoryToBudget,
  historyBudgetForMode,
  selectContextImageIds,
  summarizeDroppedUserTurns,
} from "@/lib/chat/runtime/context-builder";
import { conversationImageContext, historyTurnNote, pickImageSource } from "@/lib/chat/runtime/image-context";
import { detectImageIntent } from "@/lib/chat/runtime/image-intent";
import type { ImageTurnTask } from "@/lib/chat/runtime/image-turn";
import { detectWebIntent, type WebIntent } from "@/lib/chat/runtime/web-intent";
import { assertContinuationShape, resolveChatIntent } from "@/lib/chat/runtime/intent-router";
import { persistUserMessage, resolveCheckpointRepository } from "@/lib/chat/runtime/persistence";
import { runChatStream } from "@/lib/chat/runtime/stream-runner";
import { logEvent } from "@/lib/observability/log";
import { chatImageAttachment, loadChatImages, type ChatImage } from "@/lib/image/store";
import {
  parseSlashCommand,
} from "@/lib/sandbox/chat-command-bridge";
import { findImageSize, IMAGE_LIMITS } from "@/lib/image/limits";
import { memoryEnabled, memoryPrompt, relevantMemories } from "@/lib/memory/store";
import { enforceRateLimit, RATE_LIMITS, rateLimitHeaders } from "@/lib/rate-limit";
import { customSkillPromptSection, resolveSelectedSkills, skillPromptSection } from "@/lib/skills/runtime";
import { chatRequestSchema, LIMITS } from "@/lib/validation";

/**
 * POST /api/chat — send a message, receive the reply as a live stream (SSE).
 *
 * Signed in → saved to your conversation, limit 20 messages/minute.
 * Guest (landing-page demo) → not saved, max 500 characters, limit 5/minute.
 *
 * Events sent to the browser, in order:
 *   meta       { mode, answerMode, conversationId, title, userMessageId }
 *   status     { state: "thinking" | "waking", message? }
 *   thinking-activity { activity } ← concise public execution milestones
 *   thinking-summary { text }     ← provider-owned public summary
 *   file-preview { path, text } ← transient, unverified draft (never persisted)
 *   token      { text }   ← many of these; the answer as it is written
 *   done       { messageId, latencyMs, source, mode, text }  ← `text` is the final,
 *                                                         cleaned answer
 *   error      { code, message, retryable }            ← instead of done
 *
 * Answer text is stored; reasoning never touches the database. Incomplete replies
 * retain progress so the UI can offer a safe resume instead of presenting them as finished.
 */
export const maxDuration = 300; // seconds; hosting plans may enforce a lower limit


export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await getApiUserId();
  /** Correlation id + start time for the structured completion log. */
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const input = chatRequestSchema.parse(await readJson(request, 512 * 1024));
  let selectedGithubRepository: GithubRepository | null = null;
  const attachments = input.attachments ?? [];
  const imageIds = (input.images ?? []).map((image) => image.id);
  /** Fast / Thinking / Coding / Analyze — see src/lib/ai/modes.ts. */
  const intent = resolveChatIntent(
    input,
    attachments.map((attachment) => attachment.name),
  );
  const { explicitAgentIntent, commandPromptIntent, temporary, codeBuildIntent } = intent;
  const modeConfig = intent.modeConfig;
  let answerMode = intent.answerMode;
  assertContinuationShape(input, userId, temporary);

  // ── Guest demo rules ──
  if (!userId) {
    if (input.githubRepository) {
      throw new ApiError(401, "sign_in_required", "Sign in and connect GitHub to select a repository.");
    }
    if (attachments.length) throw new ApiError(401, "sign_in_required", "Sign in to attach files.");
    if (imageIds.length) throw new ApiError(401, "sign_in_required", "Sign in to attach pictures.");
    if (input.conversationId) throw apiErrors.unauthorized();
    if (input.message.length > LIMITS.demoMessageMax) {
      throw apiErrors.badRequest(
        `Demo messages are limited to ${LIMITS.demoMessageMax} characters. Sign in for more.`,
      );
    }
  }

  if (input.githubRepository && input.agentMode !== true) {
    throw apiErrors.badRequest("Turn on Agent mode before selecting a GitHub repository.");
  }
  if (temporary && input.githubRepository) {
    throw apiErrors.badRequest("Repository workspaces require a saved, signed-in chat.");
  }
  if (input.githubRepository && userId) {
    selectedGithubRepository = await resolveGithubRepositorySelection(
      userId,
      input.githubRepository.fullName,
    );
    if (parseSlashCommand(input.message)) {
      throw apiErrors.badRequest("Use Agent mode with a selected repository instead of a shell command.");
    }
  }

  // ── Rate limit ──
  const rate = userId
    ? await enforceRateLimit(
        `chat:user:${userId}`,
        RATE_LIMITS.chatUser,
        "You're sending messages quickly — please wait a moment (limit: 20 per minute).",
      )
    : await enforceRateLimit(
        `chat:guest:${hashedClientId(request)}`,
        RATE_LIMITS.chatGuest,
        "Demo limit reached (5 messages per minute). Sign in for more, or wait a moment.",
      );

  // Resolve only app-owned skills the signed-in user has installed, enabled,
  // and selected in Settings. The request carries IDs, never instructions or code.
  const skills = await resolveSelectedSkills(userId, input.skills ?? []);
  // Custom skills are the user's own device-stored instructions: bounded by
  // request validation and applied for signed-in users only. A guest session
  // (or an expired one) simply ignores them so chat never breaks over skills
  // stored on the device.
  const customSkills = userId ? (input.customSkills ?? []) : [];

  // ── Pictures belonging to this person ──
  // The browser only sends ids; the bytes (and the size) come from the database,
  // so a message can't pretend to include a picture it doesn't own.
  const pictures = userId && imageIds.length ? await loadChatImages(userId, imageIds) : [];
  if (imageIds.length && pictures.length !== imageIds.length) {
    throw apiErrors.badRequest("One of those pictures is no longer available. Please attach it again.");
  }
  const messageAttachments = [
    ...attachmentMeta(attachments),
    // A project .zip already synced into the agent workspace (signed-in
    // only — guests have no workspace). The chip stays on the message so
    // the updated project can be downloaded after the agent edits it.
    ...(userId && input.projectZip
      ? [
          {
            kind: "project-zip" as const,
            name: input.projectZip.name,
            size: 0,
            language: "",
            fileCount: input.projectZip.fileCount,
          },
        ]
      : []),
    ...pictures.map((picture) => chatImageAttachment(picture)),
  ];

  // ── Save the user's message (signed-in only) ──
  const persisted =
    userId && !temporary
      ? await persistUserMessage({
          userId,
          input,
          historyLimit: modeConfig.historyLimit,
          messageAttachments,
        })
      : null;
  const conversationId = persisted?.conversationId ?? null;
  const title = persisted?.title ?? null;
  const userMessageId = persisted?.userMessageId ?? null;
  /** Turns read alongside the conversation, before this message was saved. */
  const priorMessages = persisted?.priorMessages ?? [];
  const resumedAssistant = persisted?.resumedAssistant ?? null;
  const resumeCodingProgress = persisted?.resumeCodingProgress ?? null;
  let resumeAgentCheckpoint = persisted?.resumeAgentCheckpoint ?? null;
  if (persisted?.resumedCoding) answerMode = "coding";

  // A checkpoint owns its repository scope. Re-resolve it against current GitHub
  // grants on every continuation; a browser cannot switch repositories mid-run.
  const checkpointRepo = await resolveCheckpointRepository({
    checkpoint: resumeAgentCheckpoint,
    userId,
    requestedRepository: input.githubRepository ?? null,
  });
  if (checkpointRepo.repository) selectedGithubRepository = checkpointRepo.repository;
  resumeAgentCheckpoint = checkpointRepo.checkpoint;
  if (
    input.approvedStepId &&
    (!input.agentContinue ||
      !resumeAgentCheckpoint ||
      resumeAgentCheckpoint.phase !== "paused" ||
      resumeAgentCheckpoint.pendingApprovalStepId !== input.approvedStepId)
  ) {
    throw new ApiError(409, "stale_approval", "Approval is only valid for the currently paused agent step.");
  }
  const repositoryMode = Boolean(selectedGithubRepository && userId && !temporary);

  // ── Context: the last 20 messages of this conversation ──
  // Signed in: read from the database (the browser can't rewrite its own history).
  // Guest: use the turns the demo sent (nothing is stored on the server).
  const history: AiHistoryMessage[] = [];
  if (userId && conversationId && !temporary) {
    // `priorMessages` is newest-first; the prompt wants oldest-first. On a
    // retry the last user message is the one being answered again, so it is
    // sent separately and must not be duplicated here.
    for (const m of priorMessages.slice().reverse()) {
      if (m.id === userMessageId) continue;
      // Annotate picture turns so the model knows what it made earlier —
      // otherwise its own "I created an image for you." reads as a claim it
      // may later disown ("sorry, I can't generate images").
      const note = historyTurnNote(m);
      history.push({ role: m.role, content: note ? `${m.content}\n${note}` : m.content });
    }
  } else if (input.history) {
    // Guests (and temporary chats) keep their context in the browser only.
    history.push(
      ...input.history.slice(-modeConfig.historyLimit).map(({ role, content }) => ({ role, content })),
    );
  }
  if (resumedAssistant && !resumeCodingProgress && !resumeAgentCheckpoint && resumedAssistant.content) {
    // A partial non-project reply is context for the resumed request, not a completed turn.
    const resumeNote = historyTurnNote({
      role: "assistant",
      content: resumedAssistant.content,
      attachments: (resumedAssistant as { attachments?: unknown }).attachments,
    });
    history.push({
      role: "assistant",
      content: resumeNote ? `${resumedAssistant.content}\n${resumeNote}` : resumedAssistant.content,
    });
  }

  // Token-budget guardrail: turn-count limits alone don't bound context
  // size (20 long coding replies can overflow a provider window). Trim
  // oldest-first beyond the mode budget; typical histories are unaffected.
  const fittedHistory = fitHistoryToBudget(history, historyBudgetForMode(answerMode));
  // Turns beyond the budget are dropped oldest-first; keep a compact note of
  // the user's own words from them so standing instructions survive trimming.
  const droppedContextNote =
    fittedHistory.length !== history.length
      ? summarizeDroppedUserTurns(history.slice(0, history.length - fittedHistory.length))
      : "";
  if (fittedHistory.length !== history.length) {
    logEvent("warn", "chat.history_trimmed", {
      requestId,
      mode: answerMode,
      from: history.length,
      to: fittedHistory.length,
    });
    history.splice(0, history.length, ...fittedHistory);
  }

  // Re-read only the most recent image-bearing user turn in this conversation's
  // context window. Never trust browser history for saved chats, and always
  // load bytes with the owner's ID. New attachments take precedence.
  const contextImageIds = selectContextImageIds({
    userId,
    hasNewImages: imageIds.length > 0,
    conversationId,
    temporary,
    priorMessages,
    userMessageId,
    history: input.history,
    historyLimit: modeConfig.historyLimit,
    perMessageLimit: IMAGE_LIMITS.perMessage,
  });
  const contextPictures =
    userId && contextImageIds.length ? await loadChatImages(userId, contextImageIds) : [];
  const providerPictures = pictures.length ? pictures : contextPictures;
  const imageContextNote = contextImageIds.length
    ? contextPictures.length === contextImageIds.length
      ? "\n\n[The provided picture(s) are from the most recent earlier image-bearing user message, not newly attached. Use them only if relevant to the current request.]"
      : "\n\n[Some or all pictures from the most recent earlier image-bearing message are no longer available. Do not guess details that require a missing image; ask for it again if needed.]"
    : "";

  // ── Natural-language picture turns ──
  // Clear create/edit requests route deterministically to the image engine
  // instead of being talked about by the text model. Detection is
  // conservative (coding, questions and descriptions fall through to the
  // normal pipeline), and edits resolve their source picture from this
  // conversation's own attachments — never invented.
  const imgCtx = conversationImageContext(priorMessages);
  const detectedImageIntent =
    !explicitAgentIntent &&
    !commandPromptIntent &&
    answerMode !== "coding" &&
    !resumedAssistant &&
    !input.codingContinue &&
    !input.agentContinue
      ? detectImageIntent(input.message, imgCtx)
      : null;
  let imageTask: ImageTurnTask | null = null;
  if (detectedImageIntent) {
    if (!userId) {
      imageTask = { kind: "sign-in-required" };
    } else if (temporary) {
      imageTask = { kind: "temporary-disabled" };
    } else if (detectedImageIntent.kind === "generate") {
      const size = findImageSize(detectedImageIntent.sizeId);
      imageTask = {
        kind: "generate",
        subject: detectedImageIntent.subject,
        styleId: detectedImageIntent.styleId,
        width: size.width,
        height: size.height,
      };
    } else {
      const picked = pickImageSource(detectedImageIntent.reference, {
        newPictures: pictures,
        contextPictures,
        priorMessages,
      });
      let source: ChatImage | undefined = picked?.loaded;
      if (picked && !source) {
        const loaded = await loadChatImages(userId, [picked.sourceId]);
        source = loaded[0];
      }
      imageTask = source
        ? {
            kind: "edit",
            instruction: detectedImageIntent.instruction,
            styleId: detectedImageIntent.styleId,
            strength: detectedImageIntent.strength,
            source,
          }
        : { kind: "missing-source", instruction: detectedImageIntent.instruction };
    }
    if (imageTask.kind === "generate" || imageTask.kind === "edit") {
      await enforceRateLimit(
        `image:user:${userId}`,
        RATE_LIMITS.image,
        "You're creating pictures quickly — please wait a moment (limit: 6 per minute).",
      );
    }
  }

  // ── Web research turns ──
  // Clear lookup requests execute deterministically (search / fetch /
  // Wikipedia / public GitHub) and the fetched sources are injected into
  // the prompt for a grounded answer. Agent/coding/command flows keep
  // their own execution paths; picture turns take precedence.
  const webTask: WebIntent | null =
    !imageTask &&
    !explicitAgentIntent &&
    !commandPromptIntent &&
    answerMode !== "coding" &&
    !resumedAssistant &&
    !input.codingContinue &&
    !input.agentContinue &&
    !parseSlashCommand(input.message)
      ? detectWebIntent(input.message)
      : null;

  // ── Memory (Settings → Memory; off unless the person turned it on) ──
  // Reading is a single indexed query; learning is deterministic (no AI call),
  // so neither one can delay the first token of the reply.
  const useMemory = Boolean(userId) && !temporary && (await memoryEnabled(userId!));
  const memories = useMemory ? await relevantMemories(userId!, input.message) : [];
  const memorySection = memories.length ? memoryPrompt(memories) : "";
  // The mode's rules are appended last, so they win over the general prompt.
  const skillSection = [skillPromptSection(skills), customSkillPromptSection(customSkills)]
    .filter(Boolean)
    .join("\n\n");
  // Identity is scoped by context: conversational modes get Proxima's
  // identity facts; coding-like contexts (coding mode, agent tasks,
  // repository work, resumed checkpoints) get a neutral prelude plus the
  // project-naming-isolation policy and NO identity facts.
  const codingLike =
    answerMode === "coding" ||
    explicitAgentIntent ||
    repositoryMode ||
    Boolean(resumeAgentCheckpoint) ||
    Boolean(resumeCodingProgress);
  const assembled = assembleChatBase({ codingLike, droppedContextNote, memorySection, skillSection });
  const identitySection = assembled.identitySection;
  const system = modeSystemPrompt(assembled.base, answerMode);

  // ── Stream the reply ──
  const provider = getAiProvider(answerMode, { codeBuild: codeBuildIntent });
  const prompt = composePrompt(input.message, attachments, pictures.length) + imageContextNote;
  const sessionId = conversationId ?? `demo-${input.demoSessionId ?? crypto.randomUUID()}`;

  const clientGone = new AbortController();
  const timeout = AbortSignal.timeout(
    selectedGithubRepository || answerMode === "coding" ? AI_CODING_TIMEOUT_MS() : AI_TIMEOUT_MS(),
  );
  const signal = AbortSignal.any([clientGone.signal, timeout]);
  const interruptedError = () =>
    timeout.aborted
      ? new AiProviderError("The generation deadline expired", "timeout")
      : new AiProviderError("Request was cancelled", "aborted");
  request.signal?.addEventListener("abort", () => clientGone.abort(), { once: true });

  const stream = createSseStream(
    (sse) =>
      runChatStream(
        {
          userId,
          answerMode,
          conversationId,
          title,
          userMessageId,
          resumedAssistant,
          resumeCodingProgress,
          resumeAgentCheckpoint,
          input,
          history,
          system,
          identitySection,
          memorySection,
          skillSection,
          provider,
          prompt,
          sessionId,
          signal,
          clientGone,
          timeout,
          interruptedError,
          temporary,
          explicitAgentIntent,
          commandPromptIntent,
          codeBuildIntent,
          repositoryMode,
          selectedGithubRepository,
          providerPictures,
          baseSystem: assembled.baseSystem,
          capabilitySection: assembled.capabilitySection,
          imageTask,
          imageRecentTurns: imgCtx.recentTurns,
          webTask,
          projectZip: userId && input.projectZip ? input.projectZip : null,
          memories,
          useMemory,
          request,
          requestId,
          startedAt,
        },
        sse,
      ),
    () => clientGone.abort(),
  );

  return new Response(stream, { headers: { ...SSE_HEADERS, ...rateLimitHeaders(rate) } });
});
