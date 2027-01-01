/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { cleanIdentityLeaks } from "@/lib/identity";
import { stripFiller } from "./clean-reply";
import type { ChatMode } from "./modes";
import { AiProviderError, type AiDelta, type AiProvider, type AiRequest } from "./types";

/** Whole-reply providers still need a mode-appropriate reveal cadence. */
export const REPLY_PACE_TOTAL_MS: Record<ChatMode, number> = {
  fast: 1_200,
  thinking: 3_000,
  coding: 1_600,
  analyze: 2_200,
};

/** Environment overrides remain authoritative, including zero for tests. */
export function replyPaceTotalMs(mode?: ChatMode): number {
  const override = process.env.AI_STREAM_PACE_TOTAL_MS;
  if (override !== undefined) {
    const value = Number(override);
    if (Number.isFinite(value) && value >= 0) return value;
  }
  return REPLY_PACE_TOTAL_MS[mode ?? "fast"];
}

/**
 * Turns any provider into a stream of typed deltas for the browser.
 *
 * - Streaming providers: deltas are passed straight through (reasoning and
 *   text already separated).
 * - "Whole reply" providers (like the PROXIMA Core API): the reply is cleaned,
 *   then sent in small word groups so it types out smoothly. The cadence is
 *   mode-aware; Thinking gets a deliberate reveal rather than Fast's 1.2s
 *   burst. Long replies still go faster so the reveal stays bounded.
 */
export async function* generateReply(provider: AiProvider, request: AiRequest): AsyncGenerator<AiDelta> {
  if (provider.stream) {
    yield* provider.stream(request);
    return;
  }
  if (!provider.complete) throw new Error(`Provider ${provider.id} has neither complete() nor stream()`);
  const reply = stripFiller(cleanIdentityLeaks(await provider.complete(request)));
  const reasoningPace = request.mode === "thinking" || request.mode === "analyze";
  yield* typeOut(reply, request.signal, {
    totalMs: replyPaceTotalMs(request.mode),
    // Reasoning modes use their full bounded reveal; Fast and Coding retain
    // the original short per-chunk cap for a responsive answer.
    maxDelayMs: reasoningPace ? Number.POSITIVE_INFINITY : 25,
  });
}

/** Splits text into ≤ maxChunks pieces and yields them with a small delay. */
export async function* typeOut(
  text: string,
  signal?: AbortSignal,
  { maxChunks = 60, totalMs = replyPaceTotalMs(), maxDelayMs = 25 } = {},
): AsyncGenerator<AiDelta> {
  const words = text.match(/\S+\s*|\s+/g) ?? [text];
  const perChunk = Math.max(1, Math.ceil(words.length / maxChunks));
  const chunkCount = Math.ceil(words.length / perChunk);
  const delay = chunkCount > 1 ? Math.min(maxDelayMs, totalMs / chunkCount) : 0;

  for (let i = 0; i < words.length; i += perChunk) {
    if (signal?.aborted) return;
    yield { type: "text", text: words.slice(i, i + perChunk).join("") };
    if (delay > 0 && i + perChunk < words.length) await new Promise((r) => setTimeout(r, delay));
  }
}

/** True when an error means "the user pressed Stop". */
export const isAbort = (error: unknown) =>
  error instanceof AiProviderError ? error.code === "aborted" : (error as Error)?.name === "AbortError";
