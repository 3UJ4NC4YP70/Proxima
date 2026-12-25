/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { decodeBase64, sniffImageMime } from "../data-url";
import { cosmosApiKey, cosmosUrl } from "../settings";
import { readImageSize } from "../size";
import {
  ImageProviderError,
  type GeneratedImage,
  type ImageEditRequest,
  type ImageGenerationRequest,
  type ImageProvider,
} from "../types";

/**
 * NVIDIA Cosmos3 Nano — images, video, and image-conditioned video editing.
 *
 *   POST https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano
 *   { "model_mode": "text2image", "prompt": "…", "resolution": "720_1_1" }
 *     → { "b64_image": "<JPEG base64>" }
 *   { "model_mode": "text2video", "prompt": "…", "resolution": "480_16_9",
 *     "num_frames": 25, "fps": 24, "num_inference_steps": 35 }
 *     → { "b64_video": "<MP4 base64>" }
 *   { "model_mode": "image2video", "prompt": "…",
 *     "input_reference": "data:image/jpeg;base64,…" }
 *     → { "b64_video": "<MP4 base64>" }
 *
 * `seed` and `messages` are not part of this endpoint's documented generator
 * contract (a `seed` field is rejected with HTTP 422). Resolution combines a
 * tier (256/480/720) with an optional aspect suffix (16_9, 1_1, 9_16, 4_3, 3_4);
 * a bare tier means 16_9. All media carries SynthID watermarking and mandatory
 * safety screening on NVIDIA's side.
 */
export type CosmosVideoRequest = {
  prompt: string;
  resolution?: string;
  numFrames?: number;
  fps?: number;
  numInferenceSteps?: number;
  /** Base64, data URI, or public HTTP(S) URL of a conditioning image. */
  inputReference?: string;
  signal: AbortSignal;
};

export interface VideoCapableImageProvider extends ImageProvider {
  generateVideo(request: CosmosVideoRequest): Promise<GeneratedImage>;
}

export function isVideoCapableImageProvider(
  provider: ImageProvider,
): provider is VideoCapableImageProvider {
  return typeof (provider as VideoCapableImageProvider).generateVideo === "function";
}

/** Backwards-compatible alias for the first video-capable provider. */
export type CosmosImageProvider = VideoCapableImageProvider;

export type CosmosOptions = {
  apiKey?: string;
  url?: string;
  fetchImpl?: typeof fetch;
};

type CosmosResponse = {
  b64_image?: string;
  b64_video?: string;
  error?: string;
  message?: string;
};

/** Picks a documented tier_aspect token from the studio's pixel dimensions. */
function resolutionFor(width: number, height: number, tier: "480" | "720"): string {
  const ratio = width / Math.max(1, height);
  const aspect =
    ratio >= 1.4 ? "16_9" : ratio >= 1.1 ? "4_3" : ratio <= 0.72 ? "9_16" : ratio <= 0.91 ? "3_4" : "1_1";
  return `${tier}_${aspect}`;
}

const DIMENSIONS: Record<string, { width: number; height: number }> = {
  "480_16_9": { width: 832, height: 480 },
  "480_1_1": { width: 640, height: 640 },
  "480_9_16": { width: 480, height: 832 },
  "480_4_3": { width: 640, height: 480 },
  "480_3_4": { width: 480, height: 640 },
  "720_16_9": { width: 1280, height: 720 },
  "720_1_1": { width: 720, height: 720 },
  "720_9_16": { width: 720, height: 1280 },
  "720_4_3": { width: 960, height: 720 },
  "720_3_4": { width: 720, height: 960 },
};

const RESOLUTION_RE = /^(256|480|720)(?:_(16_9|1_1|9_16|4_3|3_4))?$/;
const DEFAULT_FPS = 24;
const DEFAULT_VIDEO_FRAMES = 25;
const DEFAULT_VIDEO_STEPS = 35;
const DEFAULT_IMAGE_STEPS = 50;
const MAX_VIDEO_FRAMES: Record<string, number> = { "256": 397, "480": 297, "720": 197 };

function isMp4(bytes: Uint8Array): boolean {
  return (
    bytes.length > 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  );
}

export function createCosmosImageProvider(options: CosmosOptions = {}): VideoCapableImageProvider {
  const key = (options.apiKey ?? cosmosApiKey()).trim();
  const url = options.url ?? cosmosUrl();
  const doFetch = options.fetchImpl ?? fetch;

  const invoke = async (
    body: Record<string, unknown>,
    kind: "image" | "video",
    fallbackSize: { width: number; height: number },
    signal: AbortSignal,
  ): Promise<GeneratedImage> => {
    let response: Response;
    try {
      response = await doFetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
        cache: "no-store",
      });
    } catch (error) {
      if (signal.aborted) {
        const reason = signal.reason as { name?: string } | undefined;
        throw reason?.name === "TimeoutError"
          ? new ImageProviderError("Cosmos request timed out", "timeout")
          : new ImageProviderError("Request was cancelled", "aborted");
      }
      throw new ImageProviderError(
        `Cosmos request failed: ${(error as Error)?.message ?? "unknown error"}`,
        "unavailable",
      );
    }

    if (!response.ok) {
      if (response.status === 404) {
        throw new ImageProviderError(
          "Cosmos3 Nano is not provisioned for this NVIDIA account (HTTP 404).",
          "upstream",
          404,
        );
      }
      if (response.status === 422) {
        throw new ImageProviderError("Cosmos3 Nano rejected the media or prompt", "edit_input", 422);
      }
      throw new ImageProviderError(
        `Cosmos responded with HTTP ${response.status}`,
        "upstream",
        response.status,
      );
    }

    let parsed: CosmosResponse;
    try {
      parsed = (await response.json()) as CosmosResponse;
    } catch {
      throw new ImageProviderError("Cosmos sent an unreadable answer", "bad_response");
    }

    const encoded = kind === "image" ? parsed?.b64_image : parsed?.b64_video;
    if (!encoded || typeof encoded !== "string") {
      throw new ImageProviderError(`Cosmos returned no ${kind}`, "bad_response");
    }

    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(encoded);
    } catch {
      throw new ImageProviderError(`Cosmos sent an invalid ${kind}`, "bad_response");
    }

    if (kind === "image") {
      const mime = sniffImageMime(bytes);
      if (!mime || mime === "image/svg+xml") {
        throw new ImageProviderError("Cosmos sent an invalid image", "bad_response");
      }
      const size = readImageSize(bytes) ?? fallbackSize;
      return { bytes, mime, ...size };
    }

    if (!isMp4(bytes)) {
      throw new ImageProviderError("Cosmos sent an invalid video", "bad_response");
    }
    return { bytes, mime: "video/mp4", ...fallbackSize };
  };

  return {
    id: "cosmos",
    label: "NVIDIA Cosmos3 Nano",
    supportsEdit: true,

    async generate(request: ImageGenerationRequest): Promise<GeneratedImage> {
      if (!key) throw new ImageProviderError("COSMOS_API_KEY / NVIDIA_API_KEY is not set", "unavailable");
      const resolution = resolutionFor(request.width, request.height, "720");
      const size = DIMENSIONS[resolution] ?? { width: request.width, height: request.height };
      return invoke(
        {
          model_mode: "text2image",
          prompt: request.prompt,
          resolution,
          num_frames: 1,
          num_inference_steps: DEFAULT_IMAGE_STEPS,
        },
        "image",
        size,
        request.signal,
      );
    },

    async edit(request: ImageEditRequest): Promise<GeneratedImage> {
      if (!key) throw new ImageProviderError("COSMOS_API_KEY / NVIDIA_API_KEY is not set", "unavailable");
      const resolution = resolutionFor(request.width, request.height, "480");
      const size = DIMENSIONS[resolution] ?? { width: request.width, height: request.height };
      return invoke(
        {
          model_mode: "image2video",
          prompt: request.prompt,
          input_reference: request.image.dataUrl,
          resolution,
          num_frames: DEFAULT_VIDEO_FRAMES,
          num_inference_steps: DEFAULT_VIDEO_STEPS,
          fps: DEFAULT_FPS,
        },
        "video",
        size,
        request.signal,
      );
    },

    async generateVideo(request: CosmosVideoRequest): Promise<GeneratedImage> {
      if (!key) throw new ImageProviderError("COSMOS_API_KEY / NVIDIA_API_KEY is not set", "unavailable");
      const resolution = request.resolution?.trim() || "480_16_9";
      const tier = RESOLUTION_RE.exec(resolution)?.[1] ?? "480";
      const numFrames = Math.max(
        5,
        Math.min(MAX_VIDEO_FRAMES[tier] ?? 189, Math.round(request.numFrames ?? DEFAULT_VIDEO_FRAMES)),
      );
      const body: Record<string, unknown> = {
        model_mode: request.inputReference ? "image2video" : "text2video",
        prompt: request.prompt,
        resolution,
        num_frames: numFrames,
        num_inference_steps: Math.max(
          1,
          Math.min(100, Math.round(request.numInferenceSteps ?? DEFAULT_VIDEO_STEPS)),
        ),
        fps: Math.max(1, Math.min(60, Math.round(request.fps ?? DEFAULT_FPS))),
      };
      if (request.inputReference) body.input_reference = request.inputReference;
      return invoke(body, "video", DIMENSIONS[resolution] ?? { width: 832, height: 480 }, request.signal);
    },
  };
}
