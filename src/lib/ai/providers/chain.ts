/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { logEvent } from "@/lib/observability/log";
import { generateReply } from "../reply";
import { AiProviderError, type AiDelta, type AiProvider, type AiRequest } from "../types";

/**
 * Two providers, one answer.
 *
 * The primary is tried first. If it fails BEFORE it has shown any text, the
 * fallback answers instead — the user sees one short delay, never an error.
 * If it fails mid-answer we stop: mixing two models would produce a reply that
 * contradicts itself.
 *
 * The primary also gets its own short deadline (first-token timeout), so a
 * silent NVIDIA request can't eat the whole request budget. The deadline is
 * cleared as soon as the model produces anything — reasoning counts, because
 * it proves the request is alive. Without this, a long coding answer (or a
 * model that thinks for a while) was killed mid-stream at 45 seconds even
 * though it was working perfectly.
 *
 * Circuit breaker: a primary that keeps failing pre-answer otherwise taxes
 * every request with that first-token wait. After `failureThreshold`
 * consecutive failures the circuit opens for `cooldownMs` and requests go
 * straight to the fallback; the first request after the cooldown probes the
 * primary again (half-open) and a single failure reopens it. User aborts
 * never count — they say nothing about provider health. State is per-chain
 * instance (one per server process), which is the right granularity here:
 * a sick primary is sick for everyone until it recovers.
 */
/** Nearest-rank percentiles over TTFT samples (ms); nulls when none yet. */
export function summarizeTtft(samples: readonly number[]): {
  samples: number;
  p50Ms: number | null;
  p95Ms: number | null;
} {
  if (samples.length === 0) return { samples: 0, p50Ms: null, p95Ms: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number): number => {
    const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx] ?? 0;
  };
  return { samples: sorted.length, p50Ms: at(50), p95Ms: at(95) };
}

export function createFallbackProvider({
  primary,
  fallback,
  primaryTimeoutMs = 45_000,
  failureThreshold = 3,
  cooldownMs = 60_000,
  now = () => Date.now(),
  onFallback,
}: {
  primary: AiProvider;
  fallback: AiProvider;
  primaryTimeoutMs?: number;
  /** Consecutive pre-answer failures that open the circuit. */
  failureThreshold?: number;
  /** How long the circuit stays open before a half-open probe. */
  cooldownMs?: number;
  /** Clock, injectable for tests. */
  now?: () => number;
  /** Called once when we switch, for logs (never with user content). */
  onFallback?: (reason: string) => void;
}): AiProvider {
  let consecutiveFailures = 0;
  let circuitOpenUntil = 0;
  // Cumulative diagnostics since process start (operator counters, not
  // per-request state). Surfaced admin-only via /api/status.
  const counters = {
    requests: 0,
    primarySuccesses: 0,
    primaryFailures: 0,
    fallbacks: 0,
    circuitOpens: 0,
  };
  // Recent time-to-first-delta samples (ms) for primary attempts, capped
  // so percentiles track current provider behaviour, not ancient history.
  const TTFT_SAMPLE_LIMIT = 200;
  const ttftSamples: number[] = [];

  const recordFailure = () => {
    consecutiveFailures += 1;
    counters.primaryFailures += 1;
    if (consecutiveFailures >= failureThreshold) {
      // Count openings, not extensions of an already-open cooldown.
      if (circuitOpenUntil <= now()) counters.circuitOpens += 1;
      circuitOpenUntil = now() + cooldownMs;
    }
  };
  const recordSuccess = () => {
    consecutiveFailures = 0;
    circuitOpenUntil = 0;
    counters.primarySuccesses += 1;
  };

  return {
    id: `${primary.id}+${fallback.id}`,
    label: `${primary.label} → ${fallback.label}`,

    async *stream(request: AiRequest): AsyncGenerator<AiDelta> {
      counters.requests += 1;
      // Circuit open: don't make the user wait on a known-sick primary.
      if (circuitOpenUntil > now()) {
        onFallback?.(`${primary.id} circuit open; using ${fallback.id}`);
        logEvent("warn", "ai.provider_circuit_open", { provider: primary.id, fallback: fallback.id });
        counters.fallbacks += 1;
        yield* generateReply(fallback, request);
        return;
      }
      if (circuitOpenUntil > 0) {
        // Cooldown elapsed: this request is the half-open probe. One more
        // failure reopens immediately instead of re-counting from zero.
        circuitOpenUntil = 0;
        consecutiveFailures = Math.max(consecutiveFailures, failureThreshold - 1);
      }

      let emitted = false;
      let live = false;

      // Per-attempt deadline. It only aborts this attempt, not the whole request.
      // A plain AbortSignal.timeout() cannot be cleared, so use a controller and
      // clear the timer on the first delta: this is a time-to-first-token limit,
      // not a cap on how long a good answer may take.
      const attemptStartedAt = now();
      const attempt = new AbortController();
      const timer = setTimeout(() => {
        attempt.abort(
          Object.assign(new Error("No first token within the deadline"), { name: "TimeoutError" }),
        );
      }, primaryTimeoutMs);
      const attemptSignal = AbortSignal.any([request.signal, attempt.signal]);

      try {
        for await (const delta of generateReply(primary, { ...request, signal: attemptSignal })) {
          if (!live) {
            live = true;
            clearTimeout(timer);
            ttftSamples.push(Math.max(0, now() - attemptStartedAt));
            if (ttftSamples.length > TTFT_SAMPLE_LIMIT) ttftSamples.shift();
          }
          // Reasoning alone is not an answer: we can still fall back safely.
          if (delta.type === "text") emitted = true;
          yield delta;
        }
        if (emitted) {
          recordSuccess();
          return;
        }
        if (request.signal.aborted) return;
        // A primary that ends with zero text (e.g. an empty upstream response)
        // must fall back just like one that threw before answering.
        recordFailure();
        onFallback?.(`${primary.id} returned an empty answer`);
        logEvent("warn", "ai.provider_empty", { provider: primary.id, fallback: fallback.id });
      } catch (error) {
        if (request.signal.aborted) throw error;
        // A mid-answer failure still counts against provider health.
        recordFailure();
        if (emitted) throw error;
        const code = error instanceof AiProviderError ? error.code : "unavailable";
        onFallback?.(`${primary.id} failed (${code})`);
        logEvent("warn", "ai.provider_fallback", {
          provider: primary.id,
          fallback: fallback.id,
          code,
          consecutiveFailures,
        });
      } finally {
        clearTimeout(timer);
      }

      // Fresh budget for the fallback: only the outer request signal applies.
      counters.fallbacks += 1;
      yield* generateReply(fallback, request);
    },

    health() {
      const remaining = Math.max(0, circuitOpenUntil - now());
      return {
        state: remaining > 0 ? ("open" as const) : ("closed" as const),
        consecutiveFailures,
        cooldownRemainingMs: remaining,
        counters: { ...counters, ttft: summarizeTtft(ttftSamples) },
      };
    },

    async ping(signal) {
      // Report the primary's health; the fallback is checked only if it fails.
      if (primary.ping) {
        try {
          return await primary.ping(signal);
        } catch (error) {
          if (signal.aborted) throw error;
        }
      }
      return fallback.ping ? fallback.ping(signal) : 0;
    },
  };
}
