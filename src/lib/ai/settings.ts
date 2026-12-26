/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Works out which AI to use from the environment, forgiving common mistakes.
 *
 *   AI_PROVIDER="nvidia"       → NVIDIA NIM (default)
 *   AI_PROVIDER="mock"         → fake offline AI for design work
 *   AI_PROVIDER="something"    → unknown name: use the default, with a tip
 *
 * NVIDIA settings (all optional except the key):
 *   NVIDIA_API_KEY, NVIDIA_MODEL, NVIDIA_FAST_MODEL, NVIDIA_MAX_TOKENS,
 *   NVIDIA_ENABLE_THINKING, NVIDIA_VISION_MODEL
 *
 * Nothing in this file touches the network or reads a secret into the browser:
 * it is only ever imported by server code.
 */
import { globalConfig } from "@/lib/global-config";

export const DEFAULT_NVIDIA_BASE_URL = globalConfig.ai.nvidia.baseUrl;
export const DEFAULT_NVIDIA_MODEL = globalConfig.ai.nvidia.model;
/**
 * Hard ceiling for one answer, including the model's private reasoning. It must
 * be at least the largest mode budget (Coding: 16384), otherwise a long answer
 * is cut off mid-sentence, mid-table or mid-code-block. Even when an env value
 * is lower, the provider asks for a continuation instead of leaving half a file
 * on screen (see providers/nvidia.ts).
 */
export const DEFAULT_NVIDIA_MAX_TOKENS = globalConfig.ai.nvidia.maxTokens;
/**
 * Compact text model used by Fast mode when the main model is multimodal.
 * Set `ai.nvidia.fastModel` in `/config.json` or `NVIDIA_FAST_MODEL` in env.
 */
export const DEFAULT_NVIDIA_FAST_MODEL =
  typeof globalConfig.ai.nvidia.fastModel === "string" ? globalConfig.ai.nvidia.fastModel : "";

/**
 * Optional picture reader for a text-only main model. The default main model
 * sees pictures natively, so this is off unless configured explicitly.
 * Set `ai.nvidia.visionModel` in `/config.json` or `NVIDIA_VISION_MODEL` in env.
 */
export const DEFAULT_NVIDIA_VISION_MODEL = globalConfig.ai.nvidia.visionModel ?? "";

/** The default provider when AI_PROVIDER is not set (sourced from `/config.json`). */
export const DEFAULT_AI_PROVIDER: NormalizedProviderId =
  globalConfig.ai.defaultProvider === "mock" ? "mock" : "nvidia";

export const KNOWN_AI_PROVIDERS = ["nvidia", "mock"] as const;
export type AiProviderId = (typeof KNOWN_AI_PROVIDERS)[number];
export type NormalizedProviderId = "nvidia" | "mock";

/**
 * Suggests a known provider for a likely typo ("nvdia" → "nvidia") using a
 * tiny bounded edit-distance check. Returns null when nothing is close.
 */
function suggestKnownProvider(raw: string): string | null {
  for (const candidate of KNOWN_AI_PROVIDERS) {
    if (editDistanceAtMost(raw, candidate, 2)) return candidate;
  }
  return null;
}

/** True when the Levenshtein distance between a and b is ≤ max, computed lazily. */
function editDistanceAtMost(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > max) return false;
    previous = current;
  }
  return (previous[b.length] ?? a.length) <= max;
}

export type AiSettings = {
  /** Which provider to try first. */
  id: NormalizedProviderId;
  /** A friendly note for the logs when a setting looked wrong. */
  warning?: string;
};

const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export function resolveAiSettings(env: Record<string, string | undefined> = process.env): AiSettings {
  const raw = (env.AI_PROVIDER ?? "").trim();

  if (!raw) return { id: DEFAULT_AI_PROVIDER };

  const name = raw.toLowerCase();
  if (name === "nvidia") return { id: "nvidia" };
  if (name === "mock") return { id: "mock" };

  // Render/Sujan-Core API was removed. Treat old values as misconfigured and
  // fall back to the default provider with a clear tip.
  if (name === "render" || name === "sujan-core" || /^https?:\/\//i.test(raw)) {
    return {
      id: DEFAULT_AI_PROVIDER,
      warning:
        `AI_PROVIDER "${raw}" refers to the removed Render/Sujan-Core API. ` +
        `Using "${DEFAULT_AI_PROVIDER}" instead. Set AI_PROVIDER=nvidia (default) or mock.`,
    };
  }

  const suggestion = suggestKnownProvider(name);
  return {
    id: DEFAULT_AI_PROVIDER,
    warning:
      `AI_PROVIDER "${raw}" is unknown` +
      (suggestion ? ` — did you mean AI_PROVIDER="${suggestion}"?` : "") +
      ` (options: ${KNOWN_AI_PROVIDERS.join(", ")}). Using "${DEFAULT_AI_PROVIDER}".`,
  };
}

export type NvidiaSettings = {
  /** The one NVIDIA key used by every NVIDIA model (text, fast, vision). */
  apiKey: string;
  model: string;
  /** Faster text-only model for Fast mode. "" = use the main model. */
  fastModel: string;
  /** Vision model used to describe pictures for a text-only main model. "" = off. */
  visionModel: string;
  maxTokens: number;
  enableThinking: boolean;
  /** Cap on hidden reasoning tokens per answer (sent as chat_template_kwargs.reasoning_budget). */
  reasoningBudget: number;
  baseURL: string;
  /** How long to wait for the first token before falling back (ms). */
  firstTokenTimeoutMs: number;
};

/**
 * NVIDIA settings, read fresh on every call so tests (and Vercel env changes)
 * take effect without a rebuild.
 */
export function resolveNvidiaSettings(env: Record<string, string | undefined> = process.env): NvidiaSettings {
  const defaultThinking = globalConfig.ai.nvidia.enableThinking ? "true" : "false";
  const thinking = (env.NVIDIA_ENABLE_THINKING ?? defaultThinking).trim().toLowerCase();
  const vision = (env.NVIDIA_VISION_MODEL ?? "").trim();
  const fast = (env.NVIDIA_FAST_MODEL ?? "").trim();
  const apiKey = (env.NVIDIA_API_KEY ?? "").trim();
  const model = (env.NVIDIA_MODEL ?? "").trim() || DEFAULT_NVIDIA_MODEL;
  return {
    apiKey,
    model,
    fastModel:
      /^(off|none|false|0)$/i.test(fast) || fast === model
        ? ""
        : fast || (DEFAULT_NVIDIA_FAST_MODEL === model ? "" : DEFAULT_NVIDIA_FAST_MODEL),
    visionModel: /^(off|none|false|0)$/i.test(vision) ? "" : vision || DEFAULT_NVIDIA_VISION_MODEL,
    maxTokens: number(env.NVIDIA_MAX_TOKENS, DEFAULT_NVIDIA_MAX_TOKENS),
    // On by default (configurable in /config.json): the model reasons silently before it answers.
    enableThinking: thinking !== "false" && thinking !== "0" && thinking !== "off",
    // Bounds that silent reasoning so the first visible word arrives quickly.
    reasoningBudget: number(env.NVIDIA_REASONING_BUDGET, globalConfig.ai.nvidia.reasoningBudget),
    baseURL: (env.NVIDIA_BASE_URL ?? "").trim() || DEFAULT_NVIDIA_BASE_URL,
    firstTokenTimeoutMs: number(env.NVIDIA_TIMEOUT_MS, globalConfig.ai.nvidia.firstTokenTimeoutMs),
  };
}
