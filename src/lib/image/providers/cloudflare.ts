/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import sharp from "sharp";
import { decodeBase64, sniffImageMime } from "../data-url";
import { IMAGE_LIMITS } from "../limits";
import { readImageSize } from "../size";
import {
  cloudflareAccountId,
  cloudflareImageKey,
  cloudflareImageModel,
} from "../settings";
import {
  ImageProviderError,
  type GeneratedImage,
  type ImageEditRequest,
  type ImageGenerationRequest,
  type ImageProvider,
} from "../types";

/**
 * Cloudflare Workers AI — FLUX.2 [klein] 4B.
 *
 * This model uses multipart/form-data even for a prompt-only request. The REST
 * endpoint returns either a JSON envelope containing a base64 image or image
 * bytes; both forms are accepted and validated before they are stored.
 *
 *   POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/ai/run/@cf/black-forest-labs/flux-2-klein-4b
 *   Authorization: Bearer {CLOUDFLARE_API_TOKEN}
 *   multipart: prompt, width, height [, input_image_0]
 */
export type CloudflareImageOptions = {
  accountId?: string;
  apiKey?: string;
  model?: string;
  /** Injected in tests so no network call is made. */
  fetchImpl?: typeof fetch;
};

type CloudflarePayload = {
  success?: unknown;
  image?: unknown;
  result?: unknown;
};

const MODEL_PATH = /^@cf\/[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;

/** The model accepts 256–1920 pixels per side, including small edited sources. */
const dimension = (value: number) => Math.max(256, Math.min(1920, Math.round(value)));

function invalidImage(): ImageProviderError {
  return new ImageProviderError("Cloudflare returned an invalid image", "bad_response");
}

function validateImage(bytes: Uint8Array): GeneratedImage {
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

function decodeImage(encoded: string): GeneratedImage {
  const dataUrl = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(encoded);
  const base64 = dataUrl?.[1] ?? encoded;
  if (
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
  return validateImage(bytes);
}

async function readResponseImage(response: Response): Promise<GeneratedImage> {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.startsWith("image/")) {
    const declaredLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > IMAGE_LIMITS.storedBytesMax) {
      throw invalidImage();
    }
    return validateImage(new Uint8Array(await response.arrayBuffer()));
  }

  let payload: CloudflarePayload;
  try {
    payload = (await response.json()) as CloudflarePayload;
  } catch {
    throw new ImageProviderError("Cloudflare returned unreadable JSON", "bad_response");
  }
  if (!payload || typeof payload !== "object" || payload.success === false) {
    throw invalidImage();
  }
  const result =
    payload.result && typeof payload.result === "object"
      ? (payload.result as { image?: unknown })
      : undefined;
  const encoded =
    typeof result?.image === "string"
      ? result.image
      : typeof payload.image === "string"
        ? payload.image
        : undefined;
  if (!encoded) throw invalidImage();
  return decodeImage(encoded);
}

function requestError(error: unknown, signal: AbortSignal): ImageProviderError {
  if (error instanceof ImageProviderError) return error;
  if (signal.aborted) {
    const reason = signal.reason as { name?: string } | undefined;
    return reason?.name === "TimeoutError"
      ? new ImageProviderError("Cloudflare image request timed out", "timeout")
      : new ImageProviderError("Request was cancelled", "aborted");
  }
  // Upstream/network error text can contain account details or URLs. Keep it
  // out of the API response and logs; the caller already has the HTTP status.
  return new ImageProviderError("Cloudflare image request failed", "unavailable");
}

export function createCloudflareImageProvider(
  options: CloudflareImageOptions = {},
): ImageProvider {
  const accountId = (options.accountId ?? cloudflareAccountId()).trim();
  const apiKey = (options.apiKey ?? cloudflareImageKey()).trim();
  const model = options.model ?? cloudflareImageModel();
  const doFetch = options.fetchImpl ?? fetch;
  const configured = Boolean(accountId && apiKey);

  const assertConfigured = () => {
    if (!configured) {
      throw new ImageProviderError(
        "Cloudflare Workers AI is not configured; set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN",
        "unavailable",
      );
    }
    if (!MODEL_PATH.test(model)) {
      throw new ImageProviderError("Cloudflare image model is invalid", "unavailable");
    }
  };

  const invoke = async (
    form: FormData,
    signal: AbortSignal,
    editing = false,
  ): Promise<GeneratedImage> => {
    assertConfigured();
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
    try {
      const response = await doFetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json, image/*",
        },
        // Do not set Content-Type manually: fetch must add the multipart
        // boundary required by this model.
        body: form,
        signal,
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) {
        throw new ImageProviderError(
          `Cloudflare responded with HTTP ${response.status}`,
          editing && response.status === 422 ? "edit_input" : "upstream",
          response.status,
        );
      }
      return await readResponseImage(response);
    } catch (error) {
      throw requestError(error, signal);
    }
  };

  return {
    id: "cloudflare",
    label: `Cloudflare ${model.split("/").pop() ?? model}`,
    supportsEdit: configured,

    async generate(request: ImageGenerationRequest): Promise<GeneratedImage> {
      assertConfigured();
      const form = new FormData();
      form.set("prompt", request.prompt);
      form.set("width", String(dimension(request.width)));
      form.set("height", String(dimension(request.height)));
      return invoke(form, request.signal);
    },

    async edit(request: ImageEditRequest): Promise<GeneratedImage> {
      assertConfigured();
      if (!["image/png", "image/jpeg", "image/webp"].includes(request.image.mime)) {
        throw new ImageProviderError(
          "Cloudflare edits require a PNG, JPEG, or WebP source",
          "unsupported_source",
        );
      }

      let reference: Uint8Array;
      try {
        // Workers AI requires every reference to be smaller than 512×512.
        // Normalize orientation and encode as PNG so all accepted uploads work.
        reference = new Uint8Array(
          await sharp(Buffer.from(request.image.bytes))
            .rotate()
            .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
            .png()
            .toBuffer(),
        );
      } catch {
        throw new ImageProviderError(
          "Cloudflare could not prepare the source image",
          "edit_input",
        );
      }

      const form = new FormData();
      form.set("prompt", request.prompt);
      form.set("width", String(dimension(request.width)));
      form.set("height", String(dimension(request.height)));
      form.set(
        "input_image_0",
        new Blob([new Uint8Array(reference)], { type: "image/png" }),
        "source.png",
      );
      return invoke(form, request.signal, true);
    },
  };
}
