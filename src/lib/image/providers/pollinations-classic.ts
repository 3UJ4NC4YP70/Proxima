/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { sniffImageMime } from "../data-url";
import { IMAGE_LIMITS } from "../limits";
import { readImageSize } from "../size";
import { ImageProviderError, type GeneratedImage, type ImageProvider } from "../types";

/**
 * Pollinations' keyless Classic image route as a last-resort fallback:
 *   GET https://image.pollinations.ai/prompt/{prompt}?width=768&height=768&seed=42
 *
 * No key or credits required, but limited to one fresh image per 45 seconds per
 * IP (402 FREE_LIMIT), capped at 768×768 with a small watermark. Never pass a
 * secret key in the URL.
 */
export type PollinationsClassicOptions = {
  fetchImpl?: typeof fetch;
};

export function createPollinationsClassicProvider(
  options: PollinationsClassicOptions = {},
): ImageProvider {
  const doFetch = options.fetchImpl ?? fetch;

  return {
    id: "pollinations-classic",
    label: "Pollinations Classic (free)",
    supportsEdit: false,
    async generate(request): Promise<GeneratedImage> {
      const url = new URL(
        `/prompt/${encodeURIComponent(request.prompt)}`,
        "https://image.pollinations.ai",
      );
      url.searchParams.set("width", "768");
      url.searchParams.set("height", "768");
      url.searchParams.set("seed", String(Math.floor(Math.random() * 1_000_000)));
      url.searchParams.set("nologo", "true");
      try {
        const response = await doFetch(url, {
          signal: request.signal,
          cache: "no-store",
          redirect: "error",
        });
        if (!response.ok) {
          throw new ImageProviderError(
            `Pollinations Classic responded with HTTP ${response.status}`,
            "upstream",
            response.status,
          );
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const mime = sniffImageMime(bytes);
        const size = readImageSize(bytes);
        if (
          !mime ||
          mime === "image/svg+xml" ||
          !size ||
          bytes.length > IMAGE_LIMITS.storedBytesMax
        ) {
          throw new ImageProviderError("Pollinations Classic returned an invalid image", "bad_response");
        }
        return { bytes, mime, ...size };
      } catch (error) {
        if (request.signal.aborted) {
          const reason = request.signal.reason as { name?: string } | undefined;
          throw reason?.name === "TimeoutError"
            ? new ImageProviderError("Pollinations Classic timed out", "timeout")
            : new ImageProviderError("Request was cancelled", "aborted");
        }
        if (error instanceof ImageProviderError) throw error;
        throw new ImageProviderError("Pollinations Classic request failed", "unavailable");
      }
    },
  };
}
