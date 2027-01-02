/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ApiError } from "@/lib/api/http";
import type { AttachmentMeta } from "@/lib/chat/types";
import { imageApiError } from "@/lib/image/errors";
import { buildImagePrompt } from "@/lib/image/limits";
import { logEvent } from "@/lib/observability/log";
import { cleanEditInstruction, expandChatImagePrompt, type RecentChatMessage } from "@/lib/image/prompt-context";
import { imageTimeoutMs } from "@/lib/image/settings";
import type { ChatImage } from "@/lib/image/store";
import { ImageProviderError, type GeneratedImage, type ImageProvider, type ImageSource } from "@/lib/image/types";

/**
 * Executes one resolved picture turn inside the chat stream.
 *
 * The routing has already happened (image-intent + image-context); this
 * is the deterministic executor: build the engine prompt, call the image
 * provider with the timeout-wrapped signal, save the result, stream the
 * `image` event + caption, and hand the attachment back so the runner's
 * shared finalize persists it on the assistant message. Failures become
 * a streamed `error` event carrying the honest, specific message from
 * imageApiError — never a fabricated result.
 */
export type ImageTurnTask =
  | { kind: "generate"; subject: string; styleId?: string; width: number; height: number }
  | { kind: "edit"; instruction: string; styleId?: string; strength: number; source: ChatImage }
  | { kind: "missing-source"; instruction: string }
  | { kind: "sign-in-required" }
  | { kind: "temporary-disabled" };

export type SaveImageFn = (args: {
  userId: string;
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
  source: ImageSource;
  prompt?: string | null;
  parentId?: string | null;
}) => Promise<{ id: string; mime: string; width: number; height: number; prompt?: string | null }>;

export type AttachImageFn = (image: {
  id: string;
  mime: string;
  width: number;
  height: number;
  prompt?: string | null;
}) => AttachmentMeta;

export type ImageTurnDeps = {
  task: ImageTurnTask;
  userId: string;
  conversationId: string | null;
  send: (event: string, data: unknown) => void;
  provider: ImageProvider;
  saveImage: SaveImageFn;
  attach: AttachImageFn;
  signal: AbortSignal;
  /** Public address of the edit source, for engines that fetch it themselves. */
  sourceUrl?: string;
  /** Last few turns, for grounding referential generate prompts. */
  recent?: readonly RecentChatMessage[];
  timeoutMs?: number;
};

export type ImageTurnOutcome =
  | { errorSent: true }
  | { errorSent: false; text: string; attachments: AttachmentMeta[] | null };

const CREATED_TEXT = "I created an image for you.";
const EDITED_TEXT = "I edited your image.";
const OFFLINE_TEXT =
  "I saved an offline preview. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN on the server for generated results.";
const MISSING_TEXT =
  "I'd love to edit that picture, but I can't find it in this conversation anymore. Please attach it again and tell me what to change.";
const SIGN_IN_TEXT = "Creating and editing pictures needs a free account — sign in and try that again.";
const TEMPORARY_TEXT =
  "Turn off Temporary chat to create or edit pictures, so the result is saved in your conversation.";
const BUSY_TEXT = "I'm already creating a picture in this chat — please let it finish first.";

/**
 * One retry for transient engine failures (timeouts, HTTP 5xx). Deterministic
 * rejections (400/401/404/429…) fail immediately with their specific message.
 */
async function withTransientRetry<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const transient =
      error instanceof ImageProviderError &&
      (error.code === "timeout" || (error.code === "upstream" && (error.status ?? 0) >= 500));
    if (!transient) throw error;
    return call();
  }
}

/** One picture job per chat at a time (keyed by user + conversation). */
const inFlight = new Set<string>();

export async function runImageTurn(deps: ImageTurnDeps): Promise<ImageTurnOutcome> {
  const { task, send } = deps;

  // Honest text-only outcomes — no engine call, nothing fabricated.
  if (task.kind === "missing-source") {
    send("token", { text: MISSING_TEXT });
    return { errorSent: false, text: MISSING_TEXT, attachments: null };
  }
  if (task.kind === "sign-in-required") {
    send("token", { text: SIGN_IN_TEXT });
    return { errorSent: false, text: SIGN_IN_TEXT, attachments: null };
  }
  if (task.kind === "temporary-disabled") {
    send("token", { text: TEMPORARY_TEXT });
    return { errorSent: false, text: TEMPORARY_TEXT, attachments: null };
  }

  const key = `${deps.userId}:${deps.conversationId ?? "new"}`;
  if (inFlight.has(key)) {
    send("error", { code: "image_busy", message: BUSY_TEXT, retryable: false });
    return { errorSent: true };
  }
  inFlight.add(key);
  const editTask = task.kind === "edit" ? task : null;
  const generateTask = task.kind === "generate" ? task : null;

  try {
    send("status", {
      state: "thinking",
      message: editTask ? "Editing your picture…" : "Creating your picture…",
    });
    const engineSignal = () =>
      AbortSignal.any([deps.signal, AbortSignal.timeout(deps.timeoutMs ?? imageTimeoutMs())]);

    let picture: GeneratedImage;
    let prompt: string;
    if (editTask) {
      prompt = buildImagePrompt(cleanEditInstruction(editTask.instruction), editTask.styleId);
      const editFn = deps.provider.edit;
      if (!editFn) {
        send("error", {
          code: "image_unsupported",
          message: "This image engine can't edit pictures.",
          retryable: false,
        });
        return { errorSent: true };
      }
      const source = editTask.source;
      picture = await withTransientRetry(() =>
        editFn({
          prompt,
          width: source.width,
          height: source.height,
          image: {
            bytes: new Uint8Array(source.bytes),
            mime: source.mime,
            dataUrl: source.dataUrl,
          },
          strength: editTask.strength,
          sourceUrl: deps.sourceUrl,
          signal: engineSignal(),
        }),
      );
    } else if (generateTask) {
      prompt = buildImagePrompt(
        expandChatImagePrompt(generateTask.subject, deps.recent ?? []),
        generateTask.styleId,
      );
      picture = await withTransientRetry(() =>
        deps.provider.generate({
          prompt,
          width: generateTask.width,
          height: generateTask.height,
          signal: engineSignal(),
        }),
      );
    } else {
      // Unreachable: the text-only kinds returned above.
      return { errorSent: true };
    }

    const saved = await deps.saveImage({
      userId: deps.userId,
      bytes: picture.bytes,
      mime: picture.mime,
      width: picture.width,
      height: picture.height,
      source: editTask ? "edited" : "generated",
      prompt,
      parentId: editTask ? editTask.source.id : null,
    });
    const attachment = deps.attach(saved);
    send("image", { attachment });
    const text =
      picture.mime === "image/svg+xml" ? OFFLINE_TEXT : editTask ? EDITED_TEXT : CREATED_TEXT;
    send("token", { text });
    return { errorSent: false, text, attachments: [attachment] };
  } catch (error) {
    // Client went away mid-generation: nothing to report to a closed stream.
    if (deps.signal.aborted) return { errorSent: true };
    // Diagnosable without secrets: failure class + HTTP status only.
    logEvent("warn", "image.provider_error", {
      code: error instanceof ImageProviderError ? error.code : "unknown",
      status: error instanceof ImageProviderError ? (error.status ?? "") : "",
      provider: deps.provider.id,
    });
    const mapped = imageApiError(error);
    if (mapped instanceof ApiError) {
      send("error", {
        code: mapped.code,
        message: mapped.message,
        retryable: mapped.status >= 500,
      });
    } else {
      send("error", {
        code: "image_failed",
        message: "The image engine failed. Please try again.",
        retryable: true,
      });
    }
    return { errorSent: true };
  } finally {
    inFlight.delete(key);
  }
}
