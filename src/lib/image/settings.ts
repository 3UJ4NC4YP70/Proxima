/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { cleanEnvValue } from "@/lib/env-clean";

/**
 * Works out which image engine to use, from the environment.
 *
 *   IMAGE_PROVIDER="cloudflare" → Cloudflare Workers AI FLUX.2 klein 4B
 *   IMAGE_PROVIDER="auto"    → Cloudflare first when configured, then the other
 *                              keyed engines, or the offline preview if none is configured
 *   IMAGE_PROVIDER="pollinations" → Pollinations (create + edit)
 *   IMAGE_PROVIDER="openai"  → OpenAI Images (create + edit)
 *   IMAGE_PROVIDER="nvidia"  → NVIDIA FLUX.1 dev (create) and FLUX.1 Kontext
 *                              (edit), each with its own key
 *   IMAGE_PROVIDER="mock"    → offline SVG preview, no network at all
 *
 * Keys are only read inside the provider that needs them; they are never
 * returned from this module, logged, or sent to the browser.
 */
export const KNOWN_IMAGE_PROVIDERS = [
  "auto",
  "cloudflare",
  "cosmos",
  "pollinations",
  "pollinations-classic",
  "openrouter",
  "nvidia",
  "openai",
  "mock",
] as const;
export type ImageProviderId = (typeof KNOWN_IMAGE_PROVIDERS)[number];
export type ConcreteImageProviderId = Exclude<ImageProviderId, "auto">;

export const DEFAULT_IMAGE_PROVIDER: ImageProviderId = "cloudflare";

export const DEFAULT_CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
export const DEFAULT_OPENAI_IMAGE_MODEL = "gpt-image-1";
/** Creating a picture. A separate NVIDIA account/key can own this model. */
export const DEFAULT_NVIDIA_IMAGE_MODEL = "black-forest-labs/flux.1-dev";
/** Changing an existing picture; takes the source as a data URL. */
export const DEFAULT_NVIDIA_IMAGE_EDIT_MODEL = "black-forest-labs/flux.1-kontext-dev";
export const DEFAULT_NVIDIA_IMAGE_URL = "https://ai.api.nvidia.com/v1/genai";

/** NVIDIA Cosmos3 Nano — images, videos and image-conditioned video editing. */
export const DEFAULT_COSMOS_URL = "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano";

export type ImageSettings = {
  /** What IMAGE_PROVIDER said, after forgiving common mistakes. */
  id: ImageProviderId;
  /** A note for the logs when a setting looked wrong (never a key). */
  warning?: string;
};

/** Cloudflare Workers AI uses an account ID and an API token, never a browser key. */
export const cloudflareAccountId = (env: Record<string, string | undefined> = process.env) =>
  cleanEnvValue(env.CLOUDFLARE_ACCOUNT_ID, "CLOUDFLARE_ACCOUNT_ID") ?? "";
export const cloudflareImageKey = (env: Record<string, string | undefined> = process.env) =>
  (
    cleanEnvValue(env.CLOUDFLARE_API_TOKEN, "CLOUDFLARE_API_TOKEN") ||
    // Accept the old/generic name as a convenience; the value must still be a
    // token accepted by the Workers AI Bearer authentication endpoint.
    cleanEnvValue(env.CLOUDFLARE_API_KEY, "CLOUDFLARE_API_KEY") ||
    ""
  ).trim();
export const cloudflareImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(cloudflareAccountId(env) && cloudflareImageKey(env));
export const cloudflareImageModel = (env: Record<string, string | undefined> = process.env) =>
  (env.CLOUDFLARE_IMAGE_MODEL ?? "").trim() || DEFAULT_CLOUDFLARE_IMAGE_MODEL;

export function resolveImageSettings(env: Record<string, string | undefined> = process.env): ImageSettings {
  const raw = (env.IMAGE_PROVIDER ?? "").trim().toLowerCase();
  if (!raw) {
    const hasImageEngine =
      cloudflareImageConfigured(env) ||
      pollinationsImageConfigured(env) ||
      nvidiaImageConfigured(env) ||
      nvidiaEditConfigured(env) ||
      cosmosConfigured(env) ||
      openRouterImageConfigured(env) ||
      openaiImageConfigured(env);
    // Respect the old offline mode unless image keys explicitly enable images.
    // Existing keyed deployments keep the automatic fallback chain; a fresh
    // deployment defaults to Cloudflare and explains missing credentials.
    return {
      id:
        (env.AI_PROVIDER ?? "").trim().toLowerCase() === "mock" && !hasImageEngine
          ? "mock"
          : hasImageEngine
            ? "auto"
            : DEFAULT_IMAGE_PROVIDER,
    };
  }
  if ((KNOWN_IMAGE_PROVIDERS as readonly string[]).includes(raw)) {
    return { id: raw as ImageProviderId };
  }
  if (/^https?:\/\//.test(raw)) {
    return {
      id: "auto",
      warning: 'IMAGE_PROVIDER looks like a web address; it should be a name like "cloudflare". Using auto.',
    };
  }
  return {
    id: "auto",
    warning: `IMAGE_PROVIDER is unknown (options: ${KNOWN_IMAGE_PROVIDERS.join(", ")}). Using auto.`,
  };
}

/** Pollinations secret key is shared with speech, but never sent to the browser. */
export const pollinationsImageKey = (env: Record<string, string | undefined> = process.env) =>
  cleanEnvValue(env.POLLINATIONS_API_KEY, "POLLINATIONS_API_KEY") ?? "";
export const pollinationsImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(pollinationsImageKey(env));
export const pollinationsImageModel = (env: Record<string, string | undefined> = process.env) =>
  (env.POLLINATIONS_IMAGE_MODEL ?? "").trim() || "black-forest-labs/flux.1-schnell";
export const pollinationsEditModel = (env: Record<string, string | undefined> = process.env) =>
  (env.POLLINATIONS_EDIT_MODEL ?? "").trim() || "black-forest-labs/flux.2-klein-4b";

export const openaiImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean((env.OPENAI_API_KEY ?? "").trim());

/** OpenRouter Images API can generate and edit with the existing chat key. */
export const openRouterImageKey = (env: Record<string, string | undefined> = process.env) =>
  (env.OPENROUTER_API_KEY ?? "").trim();
export const openRouterImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(openRouterImageKey(env));
export const DEFAULT_OPENROUTER_IMAGE_MODEL = "black-forest-labs/flux-3-image-klein";
export const DEFAULT_OPENROUTER_IMAGE_EDIT_MODEL = "google/gemini-nano-banana-3";

/** OpenRouter SDK image generation model. Override with OPENROUTER_IMAGE_MODEL. */
export const openRouterImageModel = (env: Record<string, string | undefined> = process.env) =>
  (env.OPENROUTER_IMAGE_MODEL ?? "").trim() || DEFAULT_OPENROUTER_IMAGE_MODEL;

/** Keep the existing edit model independent from the text-to-image model. */
export const openRouterImageEditModel = (env: Record<string, string | undefined> = process.env) =>
  (env.OPENROUTER_IMAGE_EDIT_MODEL ?? "").trim() ||
  // Preserve the old single-model setting for existing deployments.
  (env.OPENROUTER_IMAGE_MODEL ?? "").trim() ||
  DEFAULT_OPENROUTER_IMAGE_EDIT_MODEL;

/**
 * Key for FLUX.1 dev (creating). Kept separate from `NVIDIA_API_KEY`: the
 * text model and the image models can live on different NVIDIA accounts, and
 * sending the text key to the image endpoint would just fail.
 */
export const nvidiaGenerationKey = (env: Record<string, string | undefined> = process.env) =>
  cleanEnvValue(env.IMAGE_GENERATION, "IMAGE_GENERATION") ?? "";

/**
 * Key for FLUX.1 Kontext (editing). Falls back to `IMAGE_GENERATION` so a
 * single account can use one key for both models; set both when the two
 * models live on different NVIDIA accounts.
 */
export const nvidiaEditingKey = (env: Record<string, string | undefined> = process.env) =>
  (cleanEnvValue(env.IMAGE_EDITING, "IMAGE_EDITING") ?? "") || nvidiaGenerationKey(env);

export const nvidiaImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(nvidiaGenerationKey(env));

export const nvidiaEditConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(nvidiaEditingKey(env));

/** How long to wait for an image before giving up (ms). */
export const imageTimeoutMs = (env: Record<string, string | undefined> = process.env) => {
  const value = Number(env.IMAGE_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 180_000) : 90_000;
};

export const openaiImageModel = (env: Record<string, string | undefined> = process.env) =>
  (env.OPENAI_IMAGE_MODEL ?? "").trim() || DEFAULT_OPENAI_IMAGE_MODEL;

export const nvidiaImageModel = (env: Record<string, string | undefined> = process.env) =>
  (env.IMAGE_GENERATION_MODEL ?? "").trim() || DEFAULT_NVIDIA_IMAGE_MODEL;

export const nvidiaImageEditModel = (env: Record<string, string | undefined> = process.env) =>
  (env.IMAGE_EDITING_MODEL ?? "").trim() || DEFAULT_NVIDIA_IMAGE_EDIT_MODEL;

export const nvidiaImageBaseUrl = (env: Record<string, string | undefined> = process.env) =>
  ((env.NVIDIA_IMAGE_URL ?? "").trim() || DEFAULT_NVIDIA_IMAGE_URL).replace(/\/$/, "");

/** Cosmos3 Nano key: dedicated COSMOS_API_KEY, then IMAGE_GENERATION, then NVIDIA_API_KEY. */
export const cosmosApiKey = (env: Record<string, string | undefined> = process.env) =>
  (
    cleanEnvValue(env.COSMOS_API_KEY, "COSMOS_API_KEY") ??
    cleanEnvValue(env.IMAGE_GENERATION, "IMAGE_GENERATION") ??
    cleanEnvValue(env.NVIDIA_API_KEY, "NVIDIA_API_KEY") ??
    ""
  ).trim();

export const cosmosConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(cosmosApiKey(env));

export const cosmosUrl = (env: Record<string, string | undefined> = process.env) =>
  (env.COSMOS_URL ?? "").trim() || DEFAULT_COSMOS_URL;

/**
 * A note the studio shows under a picture, when there is something honest to
 * say. NVIDIA FLUX and OpenAI do not watermark, and the offline preview says
 * so itself, so there is nothing to add today.
 */
export function imageWatermarkNote(): string | null {
  return null;
}
