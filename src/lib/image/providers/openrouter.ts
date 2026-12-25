/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { decodeBase64, sniffImageMime } from "../data-url";
import { IMAGE_LIMITS } from "../limits";
import { readImageSize } from "../size";
import { openRouterImageKey, openRouterImageModel } from "../settings";
import { ImageProviderError, type GeneratedImage, type ImageProvider } from "../types";

/**
 * OpenRouter's unified Images API (text-to-image and image editing).
 *
 *   POST https://openrouter.ai/api/v1/images
 *   { "model": "google/gemini-nano-banana-3", "prompt": "...",
 *     "input_references": [{ "type": "image_url", "image_url": { "url": "data:..." } }] }
 *
 * Returns { data: [{ b64_json }] } — the same shape as the OpenAI provider,
 * but edits live on /images with input_references rather than multipart /images/edits.
 */
export type OpenRouterImageOptions = {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
};

export function createOpenRouterImageProvider(options: OpenRouterImageOptions = {}): ImageProvider {
  const apiKey = options.apiKey ?? openRouterImageKey();
  const model = options.model ?? openRouterImageModel();
  const doFetch = options.fetchImpl ?? fetch;

  async function invoke(
    body: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<GeneratedImage> {
    if (!apiKey) throw new ImageProviderError("OPENROUTER_API_KEY is not set", "unavailable");
    let response: Response;
    try {
      response = await doFetch("https://openrouter.ai/api/v1/images", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal,
        cache: "no-store",
      });
    } catch {
      if (signal.aborted) {
        const reason = signal.reason as { name?: string } | undefined;
        throw reason?.name === "TimeoutError"
          ? new ImageProviderError("OpenRouter image request timed out", "timeout")
          : new ImageProviderError("Request was cancelled", "aborted");
      }
      throw new ImageProviderError("OpenRouter image request failed", "unavailable");
    }
    if (!response.ok) {
      throw new ImageProviderError(
        `OpenRouter responded with HTTP ${response.status}`,
        "upstream",
        response.status,
      );
    }
    let payload: { data?: { b64_json?: unknown }[] };
    try {
      payload = (await response.json()) as { data?: { b64_json?: unknown }[] };
    } catch {
      throw new ImageProviderError("OpenRouter sent invalid JSON", "bad_response");
    }
    const base64 = payload?.data?.[0]?.b64_json;
    if (
      typeof base64 !== "string" ||
      !base64 ||
      base64.length > IMAGE_LIMITS.dataUrlMax ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
    ) {
      throw new ImageProviderError("OpenRouter returned an invalid image", "bad_response");
    }
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(base64);
    } catch {
      throw new ImageProviderError("OpenRouter returned an invalid image", "bad_response");
    }
    const mime = sniffImageMime(bytes);
    const size = readImageSize(bytes);
    if (!mime || mime === "image/svg+xml" || !size || bytes.length > IMAGE_LIMITS.storedBytesMax) {
      throw new ImageProviderError("OpenRouter returned an invalid image", "bad_response");
    }
    return { bytes, mime, ...size };
  }

  return {
    id: "openrouter",
    label: "OpenRouter Images",
    supportsEdit: Boolean(apiKey),
    generate: (request) =>
      invoke(
        { model, prompt: request.prompt, size: `${request.width}x${request.height}`, n: 1 },
        request.signal,
      ),
    edit: (request) => {
      if (!["image/png", "image/jpeg", "image/webp"].includes(request.image.mime)) {
        throw new ImageProviderError(
          "OpenRouter edits require a PNG, JPEG, or WebP source",
          "unsupported_source",
        );
      }
      return invoke(
        {
          model,
          prompt: request.prompt,
          input_references: [
            { type: "image_url", image_url: { url: request.image.dataUrl } },
          ],
          n: 1,
        },
        request.signal,
      );
    },
  };
}
