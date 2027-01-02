/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import "server-only";
import { Prisma } from "@/generated/prisma/client";
import {
  createAgentCheckpoint,
  createDefaultToolRegistry,
  executeNextAgentStep,
  type AgentCheckpoint,
} from "@/lib/ai/agent";
import { getAiProvider } from "@/lib/ai";
import { issueAgentApprovalCapabilities } from "@/lib/ai/agent/approval";
import {
  planAgentSteps,
  resolveAgentAction,
  stripAgentPrefix,
  synthesizeAgentAnswer,
} from "@/lib/ai/agent/runner";
import {
  DURABLE_SHELL_NOT_CONFIGURED,
  getSandboxConfigurationFailure,
  shouldReportMissingDurableShell,
} from "@/lib/ai/agent/shell-configuration";
import { LeadingCleanGate, stripFiller } from "@/lib/ai/clean-reply";
import {
  formatCodingFile,
  formatCodingTree,
  generateCodingFile,
  isExplicitCodeBuildRequest,
  isFollowUpSingleFileEdit,
  planCodingTask,
  type CodingTaskProgress,
} from "@/lib/ai/coding-task";
import { CODE_BUILD_MAX_TOKENS, resolveModeConfig, type ChatMode } from "@/lib/ai/modes";
import { modeSystemPrompt } from "@/lib/ai/mode-prompts";
import type { AttachmentMeta } from "@/lib/chat/types";
import { getImageProvider } from "@/lib/image";
import { signedImageUrl } from "@/lib/image/public-url";
import type { RecentChatMessage } from "@/lib/image/prompt-context";
import { chatImageAttachment, saveImage } from "@/lib/image/store";
import { runImageTurn, type ImageTurnTask } from "./image-turn";
import { executeWebIntent, formatWebContext, webFailureText } from "./web-fetch";
import type { WebIntent } from "./web-intent";
import { generateReply } from "@/lib/ai/reply";
import {
  AiProviderError,
  type AiErrorCode,
  type AiHistoryMessage,
  type AiImage,
  type AiProvider,
  type AiRequest,
} from "@/lib/ai/types";
import { issueCommandApproval } from "@/lib/cloud/sandbox/approval";
import { isPersistentCloudSandboxConfigured } from "@/lib/cloud/sandbox/config";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import type { SseWriter } from "@/lib/api/sse";
import {
  thinkingActivityForFile,
  thinkingActivityForTool,
  thinkingActivityFromStatus,
} from "@/lib/cognition/ActivityResolver";
import { thinkingActivityFromAgentStep } from "@/lib/cognition/AgentConnector";
import { sanitizePublicCognitionActivity } from "@/lib/cognition/SharedHelpers";
import type { GithubRepository } from "@/lib/connectors/types";
import { db } from "@/lib/db";
import { redactSensitiveText, shellRequiresApproval } from "@/lib/execution/permission";
import { globalConfig } from "@/lib/global-config";
import { cleanIdentityLeaks, createIdentityLeakScrubber } from "@/lib/identity";
import { rememberMessage, type MemoryRow } from "@/lib/memory/store";
import { logEvent } from "@/lib/observability/log";
import { chatCommandToken } from "@/lib/sandbox/chat-command-auth";
import {
  createCommandTagStreamFilter,
  extractWorkspaceFilesFromHistory,
  formatTerminalToolBlock,
  formatToolObservationForModel,
  parseSlashCommand,
  stripProximaCommandTags,
  type ExecutedCommandRun,
} from "@/lib/sandbox/chat-command-bridge";
import { shouldShowErrorDetail, toPublicErrorDetail } from "./error-detail";
import type { PersistedTurn } from "./persistence";
import type { ChatRequest } from "@/lib/validation";

/**
 * The chat stream runner, extracted from POST /api/chat (runtime
 * decomposition increment 4 — the final major piece).
 *
 * Everything the handler prepared (auth, persistence, context, memory,
 * provider selection, abort plumbing) arrives as one context object;
 * this function owns the live conversation: meta/status events, the
 * waking indicator + heartbeat, the four execution branches (direct
 * slash command, file-by-file coding, agent loop, plain streaming with
 * the autonomous command loop), checkpoint persistence for interrupted
 * replies, and the final done/error events. The body is the handler's
 * original callback moved verbatim — context fields are destructured
 * under their original names so behaviour cannot drift.
 *
 * Shell commands still go through the isolated internal
 * /api/cloud-sandbox/command route over fetch (see
 * executeRealShellCommand below) — no sandbox SDK enters this graph.
 */
export type ChatStreamContext = {
  userId: string | null;
  answerMode: ChatMode;
  conversationId: string | null;
  title: string | null;
  userMessageId: string | null;
  resumedAssistant: PersistedTurn["resumedAssistant"];
  resumeCodingProgress: CodingTaskProgress | null;
  resumeAgentCheckpoint: AgentCheckpoint | null;
  input: ChatRequest;
  history: AiHistoryMessage[];
  system: string;
  identitySection: string;
  memorySection: string;
  skillSection: string;
  provider: AiProvider;
  prompt: string;
  sessionId: string;
  signal: AbortSignal;
  clientGone: AbortController;
  timeout: AbortSignal;
  interruptedError: () => AiProviderError;
  temporary: boolean;
  explicitAgentIntent: boolean;
  commandPromptIntent: boolean;
  /** Routing-level code-build intent (provider/budget), from the intent router. */
  codeBuildIntent: boolean;
  repositoryMode: boolean;
  selectedGithubRepository: GithubRepository | null;
  providerPictures: AiImage[];
  baseSystem: string;
  capabilitySection: string;
  imageTask: ImageTurnTask | null;
  imageRecentTurns: RecentChatMessage[];
  webTask: WebIntent | null;
  /** Project .zip already synced into the agent workspace (Agent mode). */
  projectZip: { name: string; fileCount: number } | null;
  memories: MemoryRow[];
  useMemory: boolean;
  request: Request;
  requestId: string;
  startedAt: number;
};

export async function runChatStream(ctx: ChatStreamContext, sse: SseWriter): Promise<void> {
  const {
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
    prompt: basePrompt,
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
    baseSystem,
    capabilitySection,
    imageTask,
    imageRecentTurns,
    webTask,
    projectZip,
    memories,
    useMemory,
    request,
    requestId,
    startedAt,
  } = ctx;
  // Mutable: the web-research branch augments the prompt with fetched
  // sources before the normal streaming branch reads it.
  let prompt = basePrompt;

  // Keep the legacy status protocol, and add a paired safe activity event for
  // recognized real execution milestones. The activity id lets older and new
  // clients consume the same milestone without duplicating viewport rows.
  const baseSse = sse;
  let thinkingEndedAt: number | null = null;
  sse = {
    send: (event, data) => {
      if (
        event === "token" &&
        thinkingEndedAt === null &&
        data &&
        typeof data === "object" &&
        typeof (data as { text?: unknown }).text === "string" &&
        (data as { text: string }).text.length > 0
      ) {
        thinkingEndedAt = Date.now();
      }
      if (event === "thinking-activity") {
        const candidate =
          data && typeof data === "object" && "activity" in data
            ? (data as { activity?: unknown }).activity
            : data;
        const activity = sanitizePublicCognitionActivity(candidate);
        if (activity) baseSse.send(event, { activity });
        return;
      }
      if (event !== "status") {
        baseSse.send(event, data);
        return;
      }
      const statusData = data as { message?: unknown; state?: unknown; [key: string]: unknown };
      const activity = thinkingActivityFromStatus(statusData.message, statusData);
      const publicStatus: Record<string, unknown> = { state: statusData.state };
      if (typeof statusData.message === "string") publicStatus.message = statusData.message;
      if (activity) publicStatus.activityId = activity.id;
      baseSse.send(event, publicStatus);
      if (activity) {
        const safeActivity = sanitizePublicCognitionActivity(activity);
        if (safeActivity) baseSse.send("thinking-activity", { activity: safeActivity });
      }
    },
    ping: () => baseSse.ping(),
    close: () => baseSse.close(),
    get closed() {
      return baseSse.closed;
    },
  };

const WAKING_AFTER_MS = 4_000;
const HEARTBEAT_MS = 15_000;

/**
 * Shared secret for the internal `/api/cloud-sandbox/command` chat-command
 * bridge. Keeping `@vercel/sandbox` out of the chat route's module graph ensures a
 * sandbox packaging/runtime problem can never break page or API routes that
 * share the same serverless runtime.
 */
/** Chat commands require durable files in Proxima's real Linux workspace. */
function hasCloudSandboxEnv(): boolean {
  return isPersistentCloudSandboxConfigured();
}

/**
 * Calls the dedicated cloud-sandbox command route (already isolated from the
 * chat runtime) to run one real shell command in the user's persistent Linux
 * workspace. Failures never fall back to the virtual command prompt: callers
 * must be able to distinguish a real exit code from a simulated result.
 */
async function executeRealShellCommand(
  request: Request,
  command: string,
  userId: string,
  signal?: AbortSignal,
  files: readonly { path: string; content: string }[] = [],
  options: { explicitUserApproval?: boolean } = {},
): Promise<ExecutedCommandRun> {
  try {
    const needsApproval = shellRequiresApproval(command);
    if (needsApproval && !options.explicitUserApproval) {
      throw new AiProviderError(
        "This command requires explicit approval in the terminal and was not executed.",
        "sandbox_failed",
        403,
      );
    }
    const commandApproval =
      needsApproval && options.explicitUserApproval
        ? issueCommandApproval(
            userId,
            workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
            command,
            WORKSPACE_ROOT,
          ).token
        : undefined;
    // Never use a forwarded host for an internal capability call. The request
    // URL is the deployment origin; forwarded headers are client-controlled.
    const url = new URL("/api/cloud-sandbox/command", new URL(request.url).origin);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-proxima-chat-command": chatCommandToken(userId),
    };
    const cookie = request.headers.get("cookie");
    if (cookie) headers.cookie = cookie;
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        command,
        userId,
        ...(commandApproval ? { commandApproval } : {}),
        ...(files.length > 0
          ? { files: files.map(({ path, content }) => ({ path, content })) }
          : {}),
      }),
      signal,
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as
      | { result?: ExecutedCommandRun; error?: { message?: string } }
      | null;
    const result = body?.result;
    if (
      !response.ok ||
      !result ||
      typeof result.exitCode !== "number" ||
      typeof result.stdout !== "string" ||
      typeof result.stderr !== "string" ||
      typeof result.cwd !== "string" ||
      result.source !== "real-linux"
    ) {
      throw new Error(body?.error?.message ?? `Cloud command failed (${response.status})`);
    }
    return { ...result, source: "real-linux" };
  } catch (error) {
    if (signal?.aborted || error instanceof AiProviderError) throw error;
    throw new AiProviderError(
      "The real Linux shell could not complete the command. No simulated fallback was used.",
      "sandbox_failed",
    );
  }
}

function formatRepositoryApprovalCommand(command: string, args: unknown): string {
  const redact = (value: string) =>
    value
      .replace(/https?:\/\/[^\s/:@]+:[^\s/@]+@/gi, "https://[redacted]@")
      .replace(/([?&](?:access_token|token|password|secret)=)[^&\s]*/gi, "$1[redacted]")
      .replace(/((?:authorization|token|password|secret|bearer|basic)\s*[:=]\s*).+$/gi, "$1[redacted]")
      .replace(/\b(?:basic|bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "[redacted]")
      .slice(0, 256);
  const values = Array.isArray(args) ? args.filter((arg): arg is string => typeof arg === "string") : [];
  return [command, ...values.map(redact)].join(" ").slice(0, 500);
}

const FRIENDLY_ERRORS: Record<AiErrorCode, string> = {
  timeout: "The engine took too long to answer. Please try again.",
  unavailable: "Couldn't reach the engine. It may be waking up — try again in a few seconds.",
  upstream: "The engine had a problem answering. Please try again.",
  vision_unavailable:
    "The vision model is temporarily unavailable, so I can't read pictures right now. Text chat still works — please try the picture again later.",
  bad_response: "The engine sent an unexpected answer. Please try again.",
  repository_failed:
    "The repository workspace could not complete that operation. Your checkpoint is saved; check the repository connection or try again.",
  sandbox_failed:
    "The real Linux shell could not complete that command. No simulated output was used; check the sandbox connection and try again.",
  sandbox_not_configured:
    "Proxima's durable real Linux shell is not configured on this deployment. No simulated output was used.",
  aborted: "The request was cancelled.",
};

  sse.send("meta", {
    mode: userId ? "user" : "guest",
    answerMode,
    conversationId,
    title,
    userMessageId,
    ...(resumedAssistant?.content ? { resumeText: resumedAssistant.content } : {}),
  });
  sse.send("status", { state: "thinking" });

  const started = Date.now();
  let raw = resumedAssistant?.content ?? "";
  let sentText = raw;
  let receivedAny = Boolean(raw);
  // Fast mode streams from the very first byte — no first-sentence buffer.
  const gate = answerMode === "fast" ? null : new LeadingCleanGate();

  // The "waking" status means true silence — no bytes from the model at
  // all. The model normally reasons (streams hidden reasoning) before
  // its first visible word; that activity keeps the indicator on its
  // normal waiting label with the live seconds counter. Only a quiet
  // channel (cold start or a stalled connection) flips to "waking", and
  // it flips back the moment life returns. The UI never shows a
  // "Connecting" label.
  let wakingSent = false;
  const showWaking = () => {
    if (receivedAny || wakingSent) return;
    wakingSent = true;
    sse.send("status", {
      state: "waking",
      message: "Waking up the engine… the first reply can take up to a minute.",
    });
  };
  let waking = setTimeout(showWaking, WAKING_AFTER_MS);
  const noteModelActivity = () => {
    if (receivedAny) return;
    if (wakingSent) {
      wakingSent = false;
      sse.send("status", { state: "thinking" });
    }
    clearTimeout(waking);
    waking = setTimeout(showWaking, WAKING_AFTER_MS);
  };
  const heartbeat = setInterval(() => sse.ping(), HEARTBEAT_MS);

  let assistantMessageId = resumedAssistant?.id ?? null;
  const persistAssistant = async (
    content: string,
    latencyMs: number | null,
    generationProgress: Prisma.InputJsonValue | typeof Prisma.DbNull,
    attachments?: AttachmentMeta[] | null,
  ) => {
    if (!conversationId || (!content && generationProgress === Prisma.DbNull)) return null;
    if (assistantMessageId) {
      await db.$transaction([
        db.message.update({
          where: { id: assistantMessageId },
          data: {
            content,
            latencyMs,
            generationProgress,
            ...(attachments ? { attachments: attachments as Prisma.InputJsonValue } : {}),
          },
        }),
        db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
      ]);
      return assistantMessageId;
    }
    const [saved] = await db.$transaction([
      db.message.create({
        data: {
          conversationId,
          role: "assistant",
          content,
          latencyMs,
          generationProgress,
          ...(attachments ? { attachments: attachments as Prisma.InputJsonValue } : {}),
        },
        select: { id: true },
      }),
      db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
    ]);
    assistantMessageId = saved.id;
    return saved.id;
  };
  const saveIncomplete = (content: string, progress: unknown) =>
    persistAssistant(content, null, progress as Prisma.InputJsonValue);
  const saveComplete = (
    content: string,
    latencyMs: number | null,
    attachments?: AttachmentMeta[] | null,
  ) => persistAssistant(content, latencyMs, Prisma.DbNull, attachments);

  let assistantAttachments: AttachmentMeta[] | null = null;
  let codingProgress = resumeCodingProgress;
  let agentCheckpoint = resumeAgentCheckpoint;
  const directSlashCommand = !resumedAssistant ? parseSlashCommand(input.message) : null;
  // File-plan intent is narrower than the routing intent in ctx: a
  // follow-up edit of already-generated code streams plainly instead of
  // re-entering the file-by-file planner, whatever provider answered.
  const filePlanCodeBuildIntent =
    isExplicitCodeBuildRequest(input.message) && !isFollowUpSingleFileEdit(input.message, history);
  const fileByFile = Boolean(
    !directSlashCommand &&
      !resumeAgentCheckpoint &&
      !repositoryMode &&
      !explicitAgentIntent &&
      (resumeCodingProgress || (answerMode === "coding" && filePlanCodeBuildIntent && !resumedAssistant)),
  );
  /**
   * Coding Agent: for signed-in users with a cloud sandbox configured,
   * every `<proxima_cmd>` (and `/cmd ...`) runs in the user's persistent
   * Linux workspace instead of the virtual `proxima-sh` simulator. That
   * gives PROXIMA real bash, git, npm, python3, file edits, and tests.
   * Explicit agent/shell requests additionally get coding-agent guidance
   * and a longer autonomous command loop.
   */
  const realShellEligible = Boolean(
    globalConfig.features.codingAgentEnabled && userId && !temporary && !fileByFile,
  );
  const realShellAvailable = Boolean(realShellEligible && hasCloudSandboxEnv());
  const realShellTask = Boolean(
    !repositoryMode &&
      realShellAvailable &&
      (explicitAgentIntent || directSlashCommand || commandPromptIntent),
  );
  const shellUnavailableNotice = Boolean(
    !directSlashCommand &&
      !realShellAvailable &&
      userId &&
      !temporary &&
      !repositoryMode &&
      (explicitAgentIntent || commandPromptIntent),
  );
  if (realShellTask) {
    sse.send("status", {
      state: "thinking",
      message: "Coding Agent · real Linux workspace ready",
    });
  } else if (shellUnavailableNotice) {
    sse.send("status", {
      state: "thinking",
      message: "Proxima's real Linux shell is not configured on this deployment — shell commands are unavailable.",
    });
  }
  const runAgentLoop = Boolean(
    !realShellTask &&
      !directSlashCommand &&
      !fileByFile &&
      (resumeAgentCheckpoint || repositoryMode || (explicitAgentIntent && !resumedAssistant)),
  );
  let executedAnyCommands = false;
  const finalAnswer = () =>
    directSlashCommand || fileByFile || runAgentLoop
      ? raw
      : executedAnyCommands
        ? stripProximaCommandTags(raw)
        : stripFiller(cleanIdentityLeaks(stripProximaCommandTags(raw)));

  try {
    if (
      shouldReportMissingDurableShell({
        userId,
        temporary,
        directSlashCommand: Boolean(directSlashCommand),
        fileByFile,
        realShellAvailable,
        commandPromptIntent,
      })
    ) {
      throw new AiProviderError(DURABLE_SHELL_NOT_CONFIGURED, "sandbox_not_configured");
    }

    // Web research turn: fetch first, then let the normal streaming
    // branch answer grounded in the fetched sources (prompt augmented
    // in place above). A failed lookup answers honestly right here.
    let webAnswered = false;
    if (webTask) {
      receivedAny = true;
      sse.send("status", {
        state: "thinking",
        message: webTask.kind === "fetch" ? "Opening that page…" : "Searching the web…",
      });
      try {
        const sources = await executeWebIntent(webTask, { signal });
        prompt = `${prompt}\n\n${formatWebContext(sources)}`;
      } catch (error) {
        const text = webFailureText(webTask, error);
        sse.send("token", { text });
        raw = text;
        sentText = text;
        webAnswered = true;
      }
    }

    if (imageTask) {
      // Deterministic picture turn: the image engine already ran (or is
      // about to); caption + attachment flow into the shared finalize
      // below so persistence, done and error handling stay identical.
      receivedAny = true;
      const outcome = await runImageTurn({
        task: imageTask,
        userId: userId ?? "",
        conversationId,
        send: (event, data) => sse.send(event, data),
        provider: getImageProvider(),
        saveImage,
        attach: chatImageAttachment,
        signal,
        sourceUrl: imageTask.kind === "edit" ? signedImageUrl(imageTask.source.id, request) : undefined,
        recent: imageRecentTurns,
      });
      if (outcome.errorSent) return;
      raw = outcome.text;
      sentText = outcome.text;
      assistantAttachments = outcome.attachments;
    } else if (webAnswered) {
      // The web-failure reply was already streamed as a token above;
      // the shared finalize below persists it and sends done.
    } else if (directSlashCommand) {
      receivedAny = true;
      sse.send("status", {
        state: "thinking",
        message: `$ ${redactSensitiveText(directSlashCommand)}`,
        toolId: directSlashCommand,
      });
      let runs;
      const directWorkspaceFiles = extractWorkspaceFilesFromHistory(history);
      if (userId) {
        if (!globalConfig.features.codingAgentEnabled) {
          throw new AiProviderError(
            "The real Linux shell is disabled for this chat. No simulated fallback was used.",
            "sandbox_failed",
          );
        }
        runs = [
          await executeRealShellCommand(request, directSlashCommand, userId, signal, directWorkspaceFiles, {
            explicitUserApproval: true,
          }),
        ];
      } else {
        // There is no simulated shell anywhere: guests get an honest
        // error instead of fake command output.
        throw new AiProviderError(
          "Proxima's real Linux shell requires signing in. No simulated fallback was used.",
          "sandbox_failed",
        );
      }
      for (const run of runs) {
        sse.send("thinking-activity", {
          activity: thinkingActivityForTool(
            "shell_exec",
            run.command,
            run.exitCode === 0 && !run.timedOut ? "completed" : "failed",
          ),
        });
      }
      const cards = runs.map((r) => formatTerminalToolBlock(r, { expanded: true })).join("\n\n");
      raw = cards;
      sentText = cards;
      sse.send("token", { text: cards });
    } else if (fileByFile) {
      const codingRequest = {
        message: prompt,
        sessionId,
        signal,
        history,
        showReasoning: false,
        mode: "coding" as const,
        images: providerPictures,
        system: modeSystemPrompt(
          [baseSystem, identitySection, capabilitySection, memorySection, skillSection]
            .filter(Boolean)
            .join("\n\n"),
          "coding",
        ),
      };
      if (!codingProgress) {
        receivedAny = true;
        sse.send("status", { state: "thinking", message: "Planning the project files…" });
        const files = await planCodingTask(provider, codingRequest);
        codingProgress = {
          kind: "multi-file-coding",
          version: 1,
          state: "planned",
          files,
          completedFiles: [],
          currentFile: null,
        };
      }
      codingProgress = { ...codingProgress, state: "in-progress", currentFile: null };
      if (!raw) {
        const tree = formatCodingTree(codingProgress.files);
        await saveIncomplete(tree, codingProgress as unknown as Prisma.InputJsonValue);
        raw = tree;
        sentText = raw;
        sse.send("token", { text: tree });
      } else {
        await saveIncomplete(raw, codingProgress as unknown as Prisma.InputJsonValue);
      }

      for (const [index, file] of codingProgress.files.entries()) {
        if (codingProgress.completedFiles.includes(file.path)) continue;
        if (signal.aborted) throw interruptedError();
        receivedAny = true;
        codingProgress = { ...codingProgress, state: "in-progress", currentFile: file.path };
        await saveIncomplete(raw, codingProgress as unknown as Prisma.InputJsonValue);
        sse.send("status", {
          state: "thinking",
          message: `Writing file ${index + 1} of ${codingProgress.files.length}: ${redactSensitiveText(file.path)}`,
          filePath: file.path,
        });
        const code = await generateCodingFile(provider, codingRequest, {
          file,
          files: codingProgress.files,
          completedFiles: codingProgress.completedFiles,
          completedContent: raw,
          onDraft: (text) => sse.send("file-preview", { path: file.path, text }),
          onActivity: () =>
            sse.send("status", {
              state: "thinking",
              message: `Continuing ${redactSensitiveText(file.path)}…`,
              filePath: file.path,
            }),
          onRepair: () =>
            sse.send("status", {
              state: "thinking",
              message: `Fixing the format of ${file.path} before continuing…`,
              filePath: file.path,
            }),
        });
        const fileText = formatCodingFile(file.path, code);
        const nextRaw = raw + fileText;
        const nextProgress: CodingTaskProgress = {
          ...codingProgress,
          state: "in-progress",
          completedFiles: [...codingProgress.completedFiles, file.path],
          currentFile: null,
        };
        // Update memory only after the content and checkpoint commit together.
        await saveIncomplete(nextRaw, nextProgress as unknown as Prisma.InputJsonValue);
        raw = nextRaw;
        codingProgress = nextProgress;
        sentText = raw;
        sse.send("file-preview", { path: file.path, text: "" });
        sse.send("token", { text: fileText });
        sse.send("thinking-activity", {
          activity: thinkingActivityForFile(file.path, "completed"),
        });
        // The checkpoint is durable before asking the browser to start a
        // fresh invocation with its own time budget. Older clients and
        // unsaved guest/temporary chats retain the original one-stream path.
        if (
          input.codingStep &&
          conversationId &&
          nextProgress.completedFiles.length < nextProgress.files.length
        ) {
          sse.send("coding-continue", {
            conversationId,
            completedFiles: nextProgress.completedFiles.length,
            retry: false,
          });
          return;
        }
      }

      const completed = new Set(codingProgress.completedFiles);
      const unfinished = codingProgress.files.filter((file) => !completed.has(file.path));
      if (unfinished.length) {
        throw new AiProviderError(
          `The project still has unfinished files: ${unfinished.map((file) => file.path).join(", ")}`,
          "bad_response",
        );
      }
    } else if (runAgentLoop) {
      // The agent loop makes several strict-JSON planning/tool calls. Always
      // use the full model for them (not just repository tasks) instead of
      // the compact Fast model — the Fast model is a common source of
      // malformed tool actions, which surface as "unexpected answer".
      const agentProvider = getAiProvider("thinking");
      const registry =
        repositoryMode && selectedGithubRepository && userId
          ? (await import("@/lib/ai/agent/github-repository-client")).createRemoteGithubRepositoryToolRegistry(
              selectedGithubRepository,
              request,
            )
          : createDefaultToolRegistry();
      const agentSystem = selectedGithubRepository
        ? `${system}\n\nYou are working in the isolated persistent workspace for ${selectedGithubRepository.fullName}. Use repository_status, repository_read, repository_write, repository_command, and repository_delete for real files. Do not use the virtual run_command for this repository. Never ask for or reveal GitHub credentials. For inspection requests, call repository_status or repository_read before describing contents. Commits, pushes, merges, resets, deletes, and other destructive operations pause for explicit user approval; file edits alone do not commit or push.`
        : projectZip
          ? `${system}\n\nPROJECT ZIP: The user uploaded "${projectZip.name}" (${projectZip.fileCount} text files) and it has been synced into your persistent workspace at /workspace, the uploaded files are at the workspace root. Explore it yourself with list_directory, search_files and read_file before answering or editing — work out which files the task actually requires, read those, and change only what is needed with write_file or apply_patch. Verify with shell_exec (tests/builds) when that helps. In your final answer, name the files you changed; the user downloads the updated project from the zip chip on their message. Never claim you read or edited a file without a tool observation proving it.`
          : system;
      const agentRequest: AiRequest = {
        message: prompt,
        sessionId,
        signal,
        history,
        showReasoning: false,
        mode: "thinking",
        // Agent steps must answer directly with JSON; hidden reasoning could
        // consume the whole output budget and leave the action call empty.
        thinking: false,
        images: providerPictures,
        system: agentSystem,
      };

      if (!agentCheckpoint) {
        receivedAny = true;
        sse.send("status", { state: "thinking", message: "Planning task steps…" });
        const steps = await planAgentSteps(agentProvider, agentRequest, registry);
        agentCheckpoint = createAgentCheckpoint(
          stripAgentPrefix(input.message),
          steps,
          selectedGithubRepository ? { stepTimeoutMs: 120_000 } : {},
          selectedGithubRepository
            ? { fullName: selectedGithubRepository.fullName }
            : undefined,
        );
        await saveIncomplete(raw, agentCheckpoint as unknown as Prisma.InputJsonValue);
      }

      while (agentCheckpoint.phase !== "done" && agentCheckpoint.phase !== "failed") {
        if (signal.aborted) throw interruptedError();
        receivedAny = true;

        if (agentCheckpoint.phase === "verify") {
          agentCheckpoint = await executeNextAgentStep({
            checkpoint: agentCheckpoint,
            registry,
            ctx: { userId: userId ?? "guest", signal },
            resolveAction: () => null,
          });
          break;
        }

        const stepIndex = agentCheckpoint.currentStepIndex;
        const currentStep = agentCheckpoint.steps[stepIndex];
        sse.send("status", {
          state: "thinking",
          message: `Step ${stepIndex + 1} of ${agentCheckpoint.steps.length}: ${currentStep.title}`,
          stepId: currentStep.id,
          toolCallId: currentStep.toolCall?.id,
          toolName: currentStep.toolCall?.toolName,
        });

        const approvalCapabilities = userId
          ? issueAgentApprovalCapabilities({
              userId,
              checkpoint: agentCheckpoint,
              approvedStepId: input.approvedStepId,
              repository: selectedGithubRepository ?? undefined,
            })
          : {};
        const nextCheckpoint = await executeNextAgentStep({
          checkpoint: agentCheckpoint,
          registry,
          ctx: { userId: userId ?? "guest", signal, ...approvalCapabilities },
          resolveAction: (step, cp) =>
            resolveAgentAction(agentProvider, agentRequest, step, cp, registry),
          approvedStepId: input.approvedStepId,
        });

        const executionActivity = thinkingActivityFromAgentStep(
          nextCheckpoint.steps[stepIndex],
          stepIndex,
        );
        if (executionActivity) {
          sse.send("thinking-activity", { activity: executionActivity });
        }

        if (nextCheckpoint.phase === "paused" && nextCheckpoint.pendingApprovalStepId) {
          const pausedStep = nextCheckpoint.steps.find(
            (s) => s.id === nextCheckpoint.pendingApprovalStepId,
          );
          await saveIncomplete(raw, nextCheckpoint as unknown as Prisma.InputJsonValue);
          agentCheckpoint = nextCheckpoint;
          const approvalCall = pausedStep?.toolCall;
          let approvalDetail: string | undefined;
          if (approvalCall?.toolName === "repository_command") {
            const command = approvalCall.args.command;
            if (typeof command === "string") {
              approvalDetail = formatRepositoryApprovalCommand(command, approvalCall.args.args);
            }
          } else if (approvalCall?.toolName === "repository_delete" && typeof approvalCall.args.path === "string") {
            approvalDetail = `Delete ${approvalCall.args.path}`;
          }
          sse.send("agent-approval", {
            conversationId,
            stepId: nextCheckpoint.pendingApprovalStepId,
            title: pausedStep?.title ?? "Confirm action",
            toolName: approvalCall?.toolName ?? "unknown",
            detail: approvalDetail,
          });
          return;
        }

        const updatedStep = nextCheckpoint.steps[stepIndex];
        // Step progress is reported to the Thinking Viewport through the
        // thinking-activity event emitted above. The old per-step note text
        // ("Step X/Y: … — verified") was internal execution metadata and must
        // never enter the visible assistant reply, so it is not streamed as a
        // token and not accumulated into the answer. The final grounded answer
        // is produced by synthesizeAgentAnswer below.
        if (updatedStep?.status === "completed") {
          await saveIncomplete(raw, nextCheckpoint as unknown as Prisma.InputJsonValue);
        } else {
          await saveIncomplete(raw, nextCheckpoint as unknown as Prisma.InputJsonValue);
        }
        agentCheckpoint = nextCheckpoint;

        // Hand off remaining steps to a fresh serverless invocation with its own timeout budget.
        if (
          conversationId &&
          nextCheckpoint.phase !== "done" &&
          nextCheckpoint.phase !== "failed" &&
          nextCheckpoint.phase !== "verify"
        ) {
          sse.send("agent-continue", {
            conversationId,
            completedSteps: nextCheckpoint.currentStepIndex,
            totalSteps: nextCheckpoint.steps.length,
            // A failed step stays at the same index while the model gets a
            // chance to correct its action. Mark that as a retry so the
            // client does not mistake it for a stalled checkpoint.
            retry: nextCheckpoint.currentStepIndex === stepIndex,
          });
          return;
        }
      }

      // A failed step with completed work is not a dead run: synthesize a
      // grounded answer from the verified observations instead of throwing
      // "The engine sent an unexpected answer". Only fail hard when nothing
      // was accomplished (or a repository tool — which needs the user's
      // attention — is what failed).
      let failureNote = "";
      if (agentCheckpoint.phase === "failed") {
        const sandboxConfigurationFailure = getSandboxConfigurationFailure(agentCheckpoint);
        if (sandboxConfigurationFailure) {
          throw new AiProviderError(
            sandboxConfigurationFailure.message,
            sandboxConfigurationFailure.code,
          );
        }
        const completedSteps = agentCheckpoint.steps.filter((s) => s.status === "completed");
        const failedStep = agentCheckpoint.steps.find((step) => step.status === "failed");
        const repositoryToolFailed = Boolean(
          selectedGithubRepository && failedStep?.toolCall?.toolName.startsWith("repository_"),
        );
        if (completedSteps.length === 0 || repositoryToolFailed) {
          throw new AiProviderError(
            agentCheckpoint.verificationNote ?? "The agent could not complete all steps.",
            repositoryToolFailed ? "repository_failed" : "bad_response",
          );
        }
        failureNote = agentCheckpoint.verificationNote
          ? `\n\n> **Note:** ${agentCheckpoint.verificationNote.slice(0, 200)}`
          : "";
      }

      sse.send("status", { state: "thinking", message: "Verifying & summarizing final answer…" });
      const summary = await synthesizeAgentAnswer(agentProvider, agentRequest, agentCheckpoint);
      const finalSegment = raw ? `\n${summary}${failureNote}` : `${summary}${failureNote}`;
      raw += finalSegment;
      sentText = raw;
      sse.send("token", { text: finalSegment });
    } else {
      // Arena-AI-style autonomous streaming command loop:
      // - Normal replies stream instantaneously with zero buffering penalty.
      // - Whenever Proxima decides to emit `<proxima_cmd>...</proxima_cmd>` (on ANY
      //   message), tags are silently intercepted (never leaked), executed live in a
      //   persistent workspace with fading `$ <cmd>` status + collapsible terminal cards,
      //   and real stdout/stderr/exitCode are fed back so Proxima can chain follow-up
      //   commands, self-correct errors, or deliver her grounded final answer.
      // In Coding mode, only enable autonomous shell commands when the user
      // actually asked for a shell/terminal/scrape task — never let Coding
      // mode detour HTML/CSS/JS requests through `cat << 'EOF'` heredocs.
      const allowCommandExecution =
        globalConfig.features.commandPromptEnabled && realShellAvailable;
      const MAX_COMMAND_ROUNDS = allowCommandExecution
        ? realShellTask
          ? Math.max(6, Math.min(12, globalConfig.features.maxCommandRounds + 6))
          : Math.max(1, Math.min(8, globalConfig.features.maxCommandRounds))
        : 1;
      const resumeInstruction =
        resumedAssistant && !resumeCodingProgress
          ? "\n\nThe previous assistant reply was interrupted. Continue from its saved output in the conversation history. Do not repeat completed sections or files, and finish every requested file before claiming the task is complete."
          : "";
      const workspaceFiles = extractWorkspaceFilesFromHistory(history);
      let realWorkspaceSynced = false;
      const loopHistory: AiHistoryMessage[] = [...history];
      let currentPrompt = `${prompt}${resumeInstruction}`;
      let currentImages = providerPictures;

      const codingAgentInstructions = realShellTask
        ? [
            "You are PROXIMA's Coding Agent with a REAL persistent Linux VM workspace at `/workspace` (bash, git, npm, node, python3, curl, pip). Keep project work inside the isolated /workspace; never claim access to the user's personal computer.",
            "Work like a hands-on engineer: inspect the repo (`pwd`, `ls -la`, `git status`, `cat`, `grep`), make real edits (`python3 - <<'PY'`, `cat > file`), install dependencies, run builds/tests, read failures, and fix them.",
            "Emit each shell command in `<proxima_cmd>EXACT_COMMAND</proxima_cmd>` (one tag per command, up to 4 per round). Never fake output or claim a change you did not run.",
            "Keep commands focused and bounded; do not run interactive commands or infinite servers. When the task is verified, answer plainly with what changed and the exact test/build results.",
          ].join("\n")
        : realShellAvailable
          ? [
              "A real persistent Linux shell is available at `/workspace` for this signed-in chat. When inspection, execution, tests, or file edits would help, emit `<proxima_cmd>EXACT_COMMAND</proxima_cmd>` instead of guessing the result.",
              "After each command, read its source, exit code, stdout, and stderr. Continue with another command when needed; never claim success unless the real exit code is zero.",
            ].join("\n")
          : "";

      for (let round = 0; round < MAX_COMMAND_ROUNDS; round += 1) {
        const isFinalRound = round === MAX_COMMAND_ROUNDS - 1;
        const roundSystem =
          round === 0
            ? [
                system,
                codingAgentInstructions,
                realShellAvailable
                  ? ""
                  : "No real Linux shell is available in this chat, so shell commands cannot be executed. Never emit <proxima_cmd> tags and never describe command output you have not actually received.",
                workspaceFiles.length > 0 && realShellAvailable
                  ? `Conversation files will be synced into the real /workspace before the first command: ${workspaceFiles.map((f) => f.path).join(", ")}.`
                  : "",
              ]
                .filter(Boolean)
                .join("\n\n")
            : [
                system,
                codingAgentInstructions,
                isFinalRound
                  ? "You have completed your command prompt runs. Now write a clear, accurate, well-structured final answer grounded strictly in the command outputs above. Do NOT emit `<proxima_cmd>` again."
                  : "You just received output from your real Linux shell. Every command here ran in a REAL Linux workspace. If you need another command (e.g., to inspect a file, fix an error, or run tests), emit `<proxima_cmd>EXACT_COMMAND</proxima_cmd>`. Otherwise, write a clear final answer grounded strictly in the command output. Never repeat raw huge outputs verbatim.",
              ]
                .filter(Boolean)
                .join("\n\n");

        const tagFilter = createCommandTagStreamFilter();
        // Vendor self-descriptions ("using the NVIDIA model") must never
        // reach the user: scrub live text by sentence before anything
        // else sees it. Code fences pass through untouched.
        const identityScrubber = createIdentityLeakScrubber();
        const roundGate = round === 0 ? gate : null;
        let roundProse = "";

        const emitVisible = (visible: string) => {
          roundProse += visible;
          raw += visible;
          if (roundGate) {
            const safe = roundGate.push(visible);
            if (safe) {
              sentText += safe;
              sse.send("token", { text: safe });
            }
          } else {
            sentText += visible;
            sse.send("token", { text: visible });
          }
        };

        const deltas = generateReply(provider, {
          message: currentPrompt,
          sessionId,
          signal,
          history: loopHistory,
          showReasoning: false,
          mode: answerMode,
          // The selected mode is authoritative; the provider still checks
          // whether the chosen model supports the requested reasoning.
          thinking: resolveModeConfig(answerMode).thinking,
          effort: input.effort,
          // Code artifacts must not truncate at a conversational mode's
          // cap (Fast allows 768 tokens); the provider clamps to its ceiling.
          maxTokens: codeBuildIntent ? CODE_BUILD_MAX_TOKENS : undefined,
          images: currentImages,
          system: roundSystem,
        });

        for await (const delta of deltas) {
          if (delta.type === "activity") {
            noteModelActivity();
            continue;
          }
          if (delta.type === "reasoning-summary") {
            noteModelActivity();
            if (delta.text) sse.send("thinking-summary", { text: delta.text });
            continue;
          }
          if (delta.type === "reasoning") {
            // Forward reasoning text to the viewport as a fallback. When the
            // provider emits no public summary, the raw reasoning stream is
            // the only thinking text available — showing it keeps the viewport
            // from staying empty. The client prefers summary over reasoning.
            noteModelActivity();
            if (delta.text) sse.send("thinking-reasoning", { text: delta.text });
            continue;
          }
          receivedAny = true;
          const scrubbed = identityScrubber.push(delta.text);
          const visible = scrubbed ? tagFilter.push(scrubbed) : "";
          if (visible) emitVisible(visible);
        }

        const scrubTail = identityScrubber.flush();
        const tailVisible = scrubTail ? tagFilter.push(scrubTail) : "";
        if (tailVisible) emitVisible(tailVisible);

        if (signal.aborted) throw interruptedError();

        const flushed = tagFilter.flush();
        if (flushed.text) emitVisible(flushed.text);

        // Release any buffered first-sentence prose from round 0 before emitting terminal cards.
        if (roundGate) {
          const heldNow = roundGate.flush();
          if (heldNow) {
            sentText += heldNow;
            sse.send("token", { text: heldNow });
          }
        }

        const commands = !allowCommandExecution || isFinalRound ? [] : flushed.commands;
        if (commands.length === 0) break;

        executedAnyCommands = true;
        const commandCallbacks = {
          stepDelayMs: commands.length > 1 ? 180 : 80,
          onCommandStart: (cmd: string) => {
            sse.send("status", {
              state: "thinking",
              message: `$ ${redactSensitiveText(cmd)}`,
              toolId: cmd,
            });
          },
          onCommandFinish: (run: Parameters<typeof formatTerminalToolBlock>[0]) => {
            const needsLeadingBreak = raw.length > 0 && !raw.endsWith("\n\n");
            const prefix = needsLeadingBreak ? (raw.endsWith("\n") ? "\n" : "\n\n") : "";
            const card = `${prefix}${formatTerminalToolBlock(run)}\n\n`;
            raw += card;
            sentText += card;
            sse.send("token", { text: card });
            sse.send("thinking-activity", {
              activity: thinkingActivityForTool(
                "shell_exec",
                run.command,
                run.exitCode === 0 && !run.timedOut ? "completed" : "failed",
              ),
            });
          },
        };
        let runs;
        if (realShellAvailable && userId) {
          runs = [];
          for (const command of commands) {
            commandCallbacks.onCommandStart(command);
            if (commandCallbacks.stepDelayMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, commandCallbacks.stepDelayMs));
            }
            const run = await executeRealShellCommand(
              request,
              command,
              userId,
              signal,
              realWorkspaceSynced ? [] : workspaceFiles,
            );
            realWorkspaceSynced = true;
            runs.push(run);
            commandCallbacks.onCommandFinish(run);
          }
        } else {
          // Unreachable: allowCommandExecution already requires a real
          // shell. Commands are never executed by any simulator.
          runs = [];
        }

        if (signal.aborted) throw interruptedError();

        sse.send("status", {
          state: "thinking",
          message: "Analyzing command output…",
        });

        // Feed assistant turn + real tool results into the next autonomous round.
        const assistantSummary = [
          roundProse.trim(),
          commands.map((c) => `<proxima_cmd>${c}</proxima_cmd>`).join("\n"),
        ]
          .filter(Boolean)
          .join("\n");
        loopHistory.push({ role: "user", content: currentPrompt });
        loopHistory.push({ role: "assistant", content: assistantSummary });
        const commandSource = runs.every((run) => run.source === "real-linux")
          ? "Real Linux shell execution results"
          : "Command execution results";
        currentPrompt = `${commandSource}:\n\n${formatToolObservationForModel(runs)}\n\nContinue helping the user with their original request: "${input.message}"`;
        currentImages = [];
      }
    }

    // Some fallback providers return normally when their typing loop is
    // aborted. Treat that as interruption, never as a completed answer.
    if (signal.aborted) throw interruptedError();

    // Release the first-sentence buffer (empty for fast / file-by-file coding tasks).
    const held = gate?.flush();
    if (held) {
      sentText += held;
      sse.send("token", { text: held });
    }

    const text = finalAnswer() || sentText;

    if (!text.trim()) {
      throw new AiProviderError("The engine returned an empty answer", "bad_response");
    }

    if (clientGone.signal.aborted) {
      // The output is complete even if the browser left before receiving `done`.
      await saveComplete(text, null);
      return;
    }

    const latencyMs = Date.now() - started;
    const messageId = await saveComplete(text || sentText, latencyMs, assistantAttachments);
    sse.send("done", {
      messageId,
      latencyMs,
      thinkingMs: Math.max(0, (thinkingEndedAt ?? Date.now()) - startedAt),
      mode: answerMode,
      source: provider.id,
      // The clean final answer. The client swaps it in if trailing filler was removed.
      text: text || sentText,
      // Shown as the small "Memory used" chip on the reply.
      ...(memories.length
        ? { usedMemory: memories.map((memory) => ({ id: memory.id, text: memory.text })) }
        : {}),
    });
    // The answer is saved; close the stream before best-effort memory writes
    // so a slow database cannot keep the Stop button visible.
    sse.close();
    if (useMemory && userId) await rememberMessage(userId, input.message, conversationId).catch(() => 0);
  } catch (error) {
    const incompleteProgress = codingProgress
      ? { ...codingProgress, state: "interrupted" as const }
      : agentCheckpoint
        ? agentCheckpoint
        : raw
          ? { kind: "stream", version: 1, state: "interrupted", mode: answerMode }
          : (resumedAssistant?.progress ?? null);
    const partialText = finalAnswer() || sentText || raw;
    let checkpointSaved = false;
    if (conversationId && (partialText || incompleteProgress !== null)) {
      const progress = incompleteProgress ?? {
        kind: "stream",
        version: 1,
        state: "interrupted",
        mode: answerMode,
      };
      const saved = await saveIncomplete(partialText, progress as Prisma.InputJsonValue).catch(() => {
        console.error("[chat] could not save interrupted reply progress");
        return null;
      });
      checkpointSaved = Boolean(saved);
    }
    if (clientGone.signal.aborted) return;
    const code: AiErrorCode =
      error instanceof AiProviderError ? error.code : timeout.aborted ? "timeout" : "unavailable";
    // Log only the failure type, status and the bounded provider-authored
    // reason (e.g. "model not found") — never prompts or responses.
    const status = error instanceof AiProviderError ? error.status : undefined;
    const why = error instanceof AiProviderError && error.message ? ` — ${error.message}` : "";
    console.error(`[chat] ${provider.id} failed (${code}${status ? `, HTTP ${status}` : ""})${why}`);
    if (
      code === "timeout" &&
      checkpointSaved &&
      conversationId &&
      agentCheckpoint &&
      agentCheckpoint.phase !== "done" &&
      agentCheckpoint.phase !== "failed"
    ) {
      sse.send("agent-continue", {
        conversationId,
        completedSteps: agentCheckpoint.currentStepIndex,
        totalSteps: agentCheckpoint.steps.length,
        retry: true,
      });
      return;
    }
    if (
      code === "timeout" &&
      input.codingStep &&
      checkpointSaved &&
      conversationId &&
      codingProgress?.currentFile
    ) {
      sse.send("file-preview", { path: codingProgress.currentFile, text: "" });
      sse.send("coding-continue", {
        conversationId,
        completedFiles: codingProgress.completedFiles.length,
        retry: true,
      });
      return;
    }
    const message =
      codingProgress?.currentFile && code !== "aborted"
        ? `${code === "timeout" ? "The engine stopped responding or ran out of time while writing" : "Could not finish"} ${codingProgress.currentFile}. ${conversationId ? "Your completed files are saved; retry to resume from this file." : "Retry to start again."}`
        : FRIENDLY_ERRORS[code];
    // Provider-authored, bounded reason (never prompts or responses): exposed
    // in the payload so failures can be diagnosed instead of being a dead
    // end, and shown with the message so the user sees the actual cause.
    const detail = toPublicErrorDetail(error);
    const showDetail = shouldShowErrorDetail(code, detail);
    const finalMessage = showDetail ? `${message} (${detail})` : message;
    sse.send("error", {
      code,
      message: finalMessage,
      retryable: code !== "aborted" && code !== "sandbox_not_configured",
      ...(detail ? { detail } : {}),
    });
  } finally {
    clearTimeout(waking);
    clearInterval(heartbeat);
    // One structured line per streamed request: duration + outcome
    // shape only (mode, abort flag) — never content.
    logEvent("info", "chat.request", {
      requestId,
      mode: answerMode,
      durationMs: Date.now() - startedAt,
      aborted: clientGone.signal.aborted,
    });
  }
}
