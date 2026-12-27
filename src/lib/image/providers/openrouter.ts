/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { HTTPClient, OpenRouter } from "@openrouter/sdk";
import type { ImageGenerationResponse } from "@openrouter/sdk/models";
import { decodeBase64, sniffImageMime } from "../data-url";
import { IMAGE_LIMITS } from "../limits";
import { readImageSize } from "../size";
import {
  openRouterImageEditModel,
  openRouterImageKey,
  openRouterImageModel,
} from "../settings";
import { ImageProviderError, type GeneratedImage, type ImageProvider } from "../types";

/**
 * OpenRouter's official SDK Images API (text-to-image and image editing).
 *
 * The SDK uses camelCase fields and converts them to OpenRouter's wire format:
 *   images.generate({ imageGenerationRequest: { model, prompt, ... } })
 *
 * Proxima requests a signed URL as in the OpenRouter example, but immediately
 * downloads and validates it on the server. If OpenRouter falls back to inline
 * bytes, `b64Json` is handled too. Neither form is exposed to the browser.
 */
export type OpenRouterImageOptions = {
  apiKey?: string;
  /** Text-to-image model; defaults to OPENROUTER_IMAGE_MODEL. */
  model?: string;
  /** Edit model is separate so generation changes do not alter editing. */
  editModel?: string;
  /** Injected client for tests; production creates it lazily. */
  client?: OpenRouter;
  /** Injected fetch for SDK requests and signed-URL downloads in tests. */
  fetchImpl?: typeof fetch;
};

type ImageReference = {
  type: "image_url";
  imageUrl: { url: string };
};

type InvokeRequest = {
  model: string;
  prompt: string;
  size?: string;
  inputReferences?: ImageReference[];
};

export function createOpenRouterImageProvider(options: OpenRouterImageOptions = {}): ImageProvider {
  const apiKey = options.apiKey ?? openRouterImageKey();
  const model = options.model ?? openRouterImageModel();
  const editModel = options.editModel ?? options.model ?? openRouterImageEditModel();
  const doFetch = options.fetchImpl ?? fetch;

  let client = options.client;
  const getClient = (): OpenRouter => {
    if (!client) {
      if (!apiKey) throw new ImageProviderError("OPENROUTER_API_KEY is not set", "unavailable");
      client = new OpenRouter({
        apiKey,
        httpClient: new HTTPClient({ fetcher: doFetch }),
        // The route already has a deadline and fallback policy. Do not let the
        // SDK retry for an hour or duplicate a paid image generation.
        retryConfig: { strategy: "none" },
        timeoutMs: 120_000,
      });
    }
    return client;
  };

  async function invoke(request: InvokeRequest, signal: AbortSignal): Promise<GeneratedImage> {
    if (!apiKey && !options.client) {
      throw new ImageProviderError("OPENROUTER_API_KEY is not set", "unavailable");
    }

    try {
      const result = await getClient().images.generate(
        {
          imageGenerationRequest: {
            ...request,
            n: 1,
            responseFormat: "url",
            stream: false,
          },
        },
        { signal, retries: { strategy: "none" } },
      );
      const payload = result as ImageGenerationResponse;
      if (!Array.isArray(payload.data)) throw invalidImage();
      const image = payload.data.find((item) => item && (item.b64Json || item.url));
      if (!image) throw invalidImage();
      if (image.b64Json) return decodeBase64Image(image.b64Json);
      if (image.url) return fetchSignedImage(image.url, signal, doFetch);
      throw invalidImage();
    } catch (error) {
      throw toOpenRouterImageError(error, signal);
    }
  }

  return {
    id: "openrouter",
    label: "OpenRouter Images",
    supportsEdit: Boolean(apiKey),
    generate: (request) =>
      invoke(
        {
          model,
          prompt: request.prompt,
          size: `${request.width}x${request.height}`,
        },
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
          model: editModel,
          prompt: request.prompt,
          inputReferences: [
            { type: "image_url", imageUrl: { url: request.image.dataUrl } },
          ],
        },
        request.signal,
      );
    },
  };
}

function invalidImage(): ImageProviderError {
  return new ImageProviderError("OpenRouter returned an invalid image", "bad_response");
}

function validateImageBytes(bytes: Uint8Array): GeneratedImage {
  const mime = sniffImageMime(bytes);
  const size = readImageSize(bytes);
  if (
    bytes.length === 0 ||
    bytes.length > IMAGE_LIMITS.storedBytesMax ||
    !mime ||
    mime === "image/svg+xml" ||
    !size
  ) {
    throw invalidImage();
  }
  return { bytes, mime, ...size };
}

function decodeBase64Image(base64: string): GeneratedImage {
  if (
    typeof base64 !== "string" ||
    !base64 ||
    base64.length > IMAGE_LIMITS.dataUrlMax ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
  ) {
    throw invalidImage();
  }
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(base64);
  } catch {
    throw invalidImage();
  }
  return validateImageBytes(bytes);
}

async function fetchSignedImage(
  url: string,
  signal: AbortSignal,
  doFetch: typeof fetch,
): Promise<GeneratedImage> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw invalidImage();
  }
  // Signed OpenRouter downloads are HTTPS. Do not follow redirects or accept
  // credentials embedded in a URL returned by an upstream response.
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw invalidImage();

  const response = await doFetch(parsed.toString(), {
    method: "GET",
    headers: { Accept: "image/*" },
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    throw new ImageProviderError(
      `OpenRouter image download responded with HTTP ${response.status}`,
      "upstream",
      response.status,
    );
  }
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > IMAGE_LIMITS.storedBytesMax) {
    throw invalidImage();
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return validateImageBytes(bytes);
}

/** Turn SDK/network failures into safe errors without exposing keys or URLs. */
function toOpenRouterImageError(error: unknown, signal: AbortSignal): ImageProviderError {
  if (error instanceof ImageProviderError) return error;
  if (signal.aborted) {
    const reason = signal.reason as { name?: string } | undefined;
    return reason?.name === "TimeoutError"
      ? new ImageProviderError("OpenRouter image request timed out", "timeout")
      : new ImageProviderError("Request was cancelled", "aborted");
  }

  const shaped = error as { statusCode?: unknown; status?: unknown; name?: unknown } | null;
  const status =
    typeof shaped?.statusCode === "number"
      ? shaped.statusCode
      : typeof shaped?.status === "number"
        ? shaped.status
        : undefined;
  if (typeof status === "number") {
    return new ImageProviderError(
      `OpenRouter responded with HTTP ${status}`,
      "upstream",
      status,
    );
  }

  const name = typeof shaped?.name === "string" ? shaped.name : "";
  if (name === "RequestTimeoutError" || name === "APIConnectionTimeoutError") {
    return new ImageProviderError("OpenRouter image request timed out", "timeout");
  }
  if (name === "RequestAbortedError") {
    return new ImageProviderError("Request was cancelled", "aborted");
  }
  if (name === "ResponseValidationError" || name === "SDKValidationError") {
    return new ImageProviderError("OpenRouter returned an invalid response", "bad_response");
  }
  return new ImageProviderError("OpenRouter image request failed", "unavailable");
}
