/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createCloudflareImageProvider } from "./providers/cloudflare";
import { cloudflareImageConfigured, imageWatermarkNote } from "./settings";
import type { ImageProvider } from "./types";

/**
 * The image engine: Cloudflare Workers AI (FLUX.2 [klein] 4B) — the only
 * server-side engine. It creates pictures and edits them. When the
 * CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN pair is missing, requests fail
 * with a clear "not configured" error instead of silently falling back to a
 * different service.
 */
let cached: { configured: boolean; provider: ImageProvider } | undefined;

/** The provider for this request. There is exactly one; see ./settings.ts. */
export function getImageProvider(): ImageProvider {
  const configured = cloudflareImageConfigured();
  if (cached?.configured === configured) return cached.provider;
  const provider = createCloudflareImageProvider();
  cached = { configured, provider };
  return provider;
}

/** Tests and scripts: forget the cached engine (after changing env vars). */
export function resetImageProviderCache(): void {
  cached = undefined;
}

export { IMAGE_LIMITS, IMAGE_SIZES, IMAGE_STYLES, buildImagePrompt } from "./limits";
export { ImageProviderError } from "./types";
export { imageTimeoutMs, imageWatermarkNote } from "./settings";

/** What the studio shows about the engine that answered (never a key). */
export function imageEngineInfo(provider: ImageProvider) {
  return { id: provider.id, label: provider.label, note: imageWatermarkNote() };
}
export type { GeneratedImage, ImageProvider } from "./types";
