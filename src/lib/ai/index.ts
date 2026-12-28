/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { globalConfig } from "@/lib/global-config";
import { createFallbackProvider } from "./providers/chain";
import { createMockProvider } from "./providers/mock";
import { createNvidiaProvider, nvidiaConfigured } from "./providers/nvidia";
import { createOpenRouterProvider, openRouterConfigured } from "./providers/openrouter";
import {
  geminiVisionConfigured,
  resolveGeminiVisionSettings,
  withGeminiVision,
} from "./providers/gemini";
import type { ChatMode } from "./modes";
import { resolveAiSettings, resolveNvidiaSettings, type NormalizedProviderId } from "./settings";
import type { AiProvider } from "./types";

/**
 * ─── The swappable AI provider ───
 *
 * AI_PROVIDER selects the provider (nvidia by default, or mock).
 * Coding mode can route through OpenRouter first when configured;
 * recognised code builds in Fast mode join that route (see usesCodingChain).
 * When GEMINI_API_KEY or GOOGLE_API_KEY is set, it is used only to describe pictures.
 *
 * To add another AI service:
 *   1. Copy providers/nvidia.ts to providers/my-ai.ts and adapt it.
 *   2. Add it to `create` below and to KNOWN_AI_PROVIDERS in ./settings.ts.
 *   3. Set AI_PROVIDER=my-ai in .env.local / Vercel.
 */
const create: Record<NormalizedProviderId, () => AiProvider> = {
  nvidia: () => createNvidiaProvider(),
  mock: () => createMockProvider(),
};

/** Give the free OpenRouter endpoint a fast bounded window before falling over to NVIDIA. */
export function openRouterFirstTokenTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env.OPENROUTER_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0
    ? Math.min(value, 275_000)
    : globalConfig.ai.openrouter.firstTokenTimeoutMs;
}

let cached: { key: string; provider: AiProvider } | undefined;

function usesCodingChain(mode: ChatMode | undefined, codeBuild: boolean | undefined): boolean {
  // Coding mode always tries the long-output OpenRouter route first. A
  // recognised code build in Fast mode joins it: Fast's own cap truncates
  // artifacts, and the chain falls back to the NVIDIA fast model untouched
  // if OpenRouter stalls. The reasoning modes keep the primary model —
  // their pick IS the reasoning, which the OpenRouter route can't offer.
  return mode === "coding" || (codeBuild === true && mode === "fast");
}

function cacheKey(mode?: ChatMode, codeBuild?: boolean): string {
  const settings = resolveAiSettings();
  const nvidia = resolveNvidiaSettings();
  const geminiVision = resolveGeminiVisionSettings();
  return [
    settings.id,
    usesCodingChain(mode, codeBuild) ? "coding" : "other",
    openRouterConfigured() ? "openrouter-key:yes" : "openrouter-key:no",
    nvidia.model,
    nvidia.fastModel,
    nvidia.visionModel,
    nvidia.baseURL,
    String(nvidia.maxTokens),
    String(nvidia.enableThinking),
    String(nvidia.reasoningBudget),
    String(nvidia.firstTokenTimeoutMs),
    String(openRouterFirstTokenTimeoutMs()),
    // Never put the key itself in a string that could end up in a log.
    nvidiaConfigured() ? "nvidia-key:yes" : "nvidia-key:no",
    geminiVision.model,
    geminiVisionConfigured() ? "gemini-vision-key:yes" : "gemini-vision-key:no",
  ].join("|");
}

/** The provider for this request. `codeBuild` marks recognised code-build intent. */
export function getAiProvider(mode?: ChatMode, options?: { codeBuild?: boolean }): AiProvider {
  const key = cacheKey(mode, options?.codeBuild);
  if (cached?.key === key) return cached.provider;

  const settings = resolveAiSettings();
  if (settings.warning) console.warn(`[proxima] ${settings.warning}`);

  let provider = create[settings.id]();

  if (settings.id === "nvidia" && !nvidiaConfigured()) {
    console.warn("[proxima] NVIDIA_API_KEY is not set — NVIDIA requests will fail until a key is configured.");
  }

  if (usesCodingChain(mode, options?.codeBuild) && settings.id !== "mock" && openRouterConfigured()) {
    provider = createFallbackProvider({
      primary: createOpenRouterProvider(),
      fallback: provider,
      primaryTimeoutMs: openRouterFirstTokenTimeoutMs(),
    });
  }

  // Gemini is a vision reader only; the selected engine still answers text.
  if (settings.id !== "mock" && geminiVisionConfigured()) {
    provider = withGeminiVision(provider);
  }

  cached = { key, provider };
  return provider;
}

/** Tests and scripts: forget the cached provider (after changing env vars). */
export function resetAiProviderCache(): void {
  cached = undefined;
}

export { resolveAiSettings } from "./settings";
export { SYSTEM_PROMPT } from "./prompt";

export const AI_TIMEOUT_MS = () => Number(process.env.AI_TIMEOUT_MS) || globalConfig.ai.timeoutMs;
/** Coding has more time for long streamed files; the hosting platform may enforce a lower cap. */
export const AI_CODING_TIMEOUT_MS = () => {
  const value = Number(process.env.AI_CODING_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0
    ? Math.min(value, 295_000)
    : globalConfig.ai.codingTimeoutMs;
};

export { AiProviderError, type AiDelta, type AiProvider, type AiRequest } from "./types";
