/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createFallbackImageProvider } from "./providers/chain";
import { createCloudflareImageProvider } from "./providers/cloudflare";
import { createCosmosImageProvider, type CosmosImageProvider } from "./providers/cosmos";
import { createMockImageProvider } from "./providers/mock";
import { createNvidiaImageProvider } from "./providers/nvidia";
import { createOpenAiImageProvider } from "./providers/openai";
import { createOpenRouterImageProvider } from "./providers/openrouter";
import { createPollinationsClassicProvider } from "./providers/pollinations-classic";
import { createPollinationsImageProvider } from "./providers/pollinations";
import {
  cloudflareImageConfigured,
  cloudflareImageModel,
  cosmosConfigured,
  cosmosUrl,
  imageWatermarkNote,
  nvidiaEditConfigured,
  nvidiaImageConfigured,
  nvidiaImageEditModel,
  nvidiaImageModel,
  openaiImageConfigured,
  openaiImageModel,
  openRouterImageConfigured,
  openRouterImageEditModel,
  openRouterImageModel,
  pollinationsImageConfigured,
  pollinationsImageModel,
  pollinationsEditModel,
  resolveImageSettings,
  type ConcreteImageProviderId,
} from "./settings";
import type { ImageProvider } from "./types";

/**
 * ─── The swappable image engine ───
 *
 * IMAGE_PROVIDER picks the first engine; the list below adds automatic
 * fallbacks for real services; the preview is used only when none is configured:
 *
 *   cloudflare   Cloudflare Workers AI FLUX.2 klein 4B only (create + edit)
 *   auto         Cloudflare → Pollinations → Cosmos3 Nano → OpenRouter Images → NVIDIA → OpenAI, or offline
 *   cosmos       Cosmos3 Nano → Pollinations → OpenRouter Images → Classic free (keyless, rate limited)
 *   pollinations Pollinations only (create + edit)
 *   openai       OpenAI only (create + edit)
 *   nvidia       NVIDIA FLUX create + Kontext edit, then OpenAI if configured
 *   mock         offline preview only
 *
 * Add a new service: create providers/my-engine.ts, add it to `create` and to
 * KNOWN_IMAGE_PROVIDERS in ./settings.ts.
 */
const create: Record<ConcreteImageProviderId, () => ImageProvider> = {
  cloudflare: () => createCloudflareImageProvider(),
  cosmos: () => createCosmosImageProvider(),
  openai: () => createOpenAiImageProvider(),
  "openrouter": () => createOpenRouterImageProvider(),
  pollinations: () => createPollinationsImageProvider(),
  "pollinations-classic": () => createPollinationsClassicProvider(),
  nvidia: () => createNvidiaImageProvider(),
  mock: () => createMockImageProvider(),
};

let cached: { key: string; provider: ImageProvider } | undefined;

function cacheKey(): string {
  const settings = resolveImageSettings();
  return [
    settings.id,
    cloudflareImageConfigured() ? "cloudflare:yes" : "cloudflare:no",
    cloudflareImageModel(),
    pollinationsImageConfigured() ? "pollinations:yes" : "pollinations:no",
    pollinationsImageModel(),
    pollinationsEditModel(),
    openaiImageConfigured() ? "openai:yes" : "openai:no",
    openRouterImageConfigured() ? "openrouter:yes" : "openrouter:no",
    openRouterImageModel(),
    openRouterImageEditModel(),
    nvidiaImageConfigured() ? "nvidia:yes" : "nvidia:no",
    nvidiaEditConfigured() ? "nvidia-edit:yes" : "nvidia-edit:no",
    openaiImageModel(),
    nvidiaImageModel(),
    nvidiaImageEditModel(),
    cosmosConfigured() ? "cosmos:yes" : "cosmos:no",
    cosmosUrl(),
    process.env.IMAGE_EDITING_URL ?? "",
    // Only whether a key exists goes into the cache key — never the key itself.
  ].join("|");
}

/** Builds the engine list for a provider choice (exported for tests). */
export function buildImageProviders(id: ConcreteImageProviderId): ImageProvider[] {
  switch (id) {
    case "cloudflare":
      return [create.cloudflare()];
    case "cosmos":
      return [
        create.cosmos(),
        ...(pollinationsImageConfigured() ? [create.pollinations()] : []),
        ...(openRouterImageConfigured() ? [create.openrouter()] : []),
        create["pollinations-classic"](),
        ...(openaiImageConfigured() ? [create.openai()] : []),
      ];
    case "pollinations":
      return [create.pollinations()];
    case "pollinations-classic":
      return [create["pollinations-classic"]()];
    case "openrouter":
      return [create.openrouter()];
    case "openai":
      return [create.openai()];
    case "nvidia":
      return [create.nvidia(), ...(openaiImageConfigured() ? [create.openai()] : [])];
    case "mock":
      return [create.mock()];
  }
}

/** The provider for this request, including automatic fallbacks. */
export function getImageProvider(): ImageProvider {
  const key = cacheKey();
  if (cached?.key === key) return cached.provider;

  const settings = resolveImageSettings();
  if (settings.warning) console.warn(`[proxima] ${settings.warning}`);

  let providers: ImageProvider[];
  if (settings.id === "auto") {
    providers = [];
    if (cloudflareImageConfigured()) providers.push(create.cloudflare());
    if (pollinationsImageConfigured()) providers.push(create.pollinations());
    if (cosmosConfigured()) providers.push(create.cosmos());
    if (openRouterImageConfigured()) providers.push(create.openrouter());
    if (nvidiaImageConfigured() || nvidiaEditConfigured()) providers.push(create.nvidia());
    if (openaiImageConfigured()) providers.push(create.openai());
    // Keyless Classic is the real fallback when no key is configured at all.
    if (providers.length === 0) providers.push(create["pollinations-classic"]());
    // Only use the preview when no real service is configured.
    if (providers.length === 1 && providers[0]?.id === "pollinations-classic") {
      providers.push(create.mock());
    }
  } else {
    providers = buildImageProviders(settings.id);
  }

  const provider = providers.length === 1 ? providers[0] : createFallbackImageProvider(providers);
  cached = { key, provider };
  return provider;
}

/** Tests and scripts: forget the cached engine (after changing env vars). */
export function resetImageProviderCache(): void {
  cached = undefined;
}

/**
 * Video engines in priority order: Cosmos3 Nano when configured, then
 * Pollinations (seedance / veo / wan) so the Video tab still works before
 * NVIDIA's Cosmos3 Nano endpoint is provisioned on the account.
 */
export function getVideoProviders(): CosmosImageProvider[] {
  const settings = resolveImageSettings();
  if (settings.id !== "auto" && settings.id !== "cosmos") return [];
  const providers: CosmosImageProvider[] = [];
  if (cosmosConfigured()) providers.push(createCosmosImageProvider());
  if (pollinationsImageConfigured()) providers.push(createPollinationsImageProvider());
  return providers;
}

export { IMAGE_LIMITS, IMAGE_SIZES, IMAGE_STYLES, buildImagePrompt } from "./limits";
export { ImageProviderError } from "./types";
export { imageTimeoutMs, imageWatermarkNote, resolveImageSettings } from "./settings";

/** What the studio shows about the engine that answered (never a key). */
export function imageEngineInfo(provider: ImageProvider) {
  return { id: provider.id, label: provider.label, note: imageWatermarkNote() };
}
export type { GeneratedImage, ImageProvider } from "./types";
export type { CosmosImageProvider, CosmosVideoRequest, VideoCapableImageProvider } from "./providers/cosmos";
