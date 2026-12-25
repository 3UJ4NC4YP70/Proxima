/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { json, readJson, withApi, apiErrors } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { getVideoProviders, imageEngineInfo, imageTimeoutMs } from "@/lib/image";
import { encodeBase64, toImageDataUrl } from "@/lib/image/data-url";
import { imageApiError } from "@/lib/image/errors";
import { loadOwnedImage, saveImage } from "@/lib/image/store";
import { ImageProviderError } from "@/lib/image/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { imageVideoSchema } from "@/lib/validation";

/**
 * POST /api/images/video — Cosmos3 Nano text-to-video or image-to-video.
 *
 * Body: { prompt, resolution?, numFrames?, fps?, sourceImageId? }
 * Returns { image, engine, offline: false } with `image.mime === "video/mp4"`.
 * Only the owner's images can be used as a conditioning source.
 */
export const maxDuration = 300;

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(
    `image:user:${userId}`,
    RATE_LIMITS.image,
    "You're creating videos quickly — please wait a moment (limit: 6 per minute).",
  );

  const providers = getVideoProviders();
  if (providers.length === 0) {
    throw imageApiError(
      new ImageProviderError("No video engine is configured", "unsupported"),
    );
  }

  const input = imageVideoSchema.parse(await readJson(request, 32 * 1024));
  let inputReference: string | undefined;
  let parentId: string | null = null;
  if (input.sourceImageId) {
    const source = await loadOwnedImage(userId, input.sourceImageId);
    if (!source) throw apiErrors.notFound("Image");
    if (!source.mime.startsWith("image/")) {
      throw imageApiError(new ImageProviderError("Source must be an image", "unsupported_source"));
    }
    const bytes = new Uint8Array(source.bytes);
    inputReference = toImageDataUrl(source.mime, encodeBase64(bytes));
    parentId = source.id;
  }

  const timeout = AbortSignal.timeout(Math.min(275_000, Math.max(imageTimeoutMs(), 180_000)));
  const signal = AbortSignal.any([request.signal, timeout]);

  let result;
  let chosenProvider = providers[0]!;
  let lastError: unknown;
  const failures: string[] = [];
  for (const provider of providers) {
    try {
      result = await provider.generateVideo({
        prompt: input.prompt,
        resolution: input.resolution,
        numFrames: input.numFrames,
        fps: input.fps,
        inputReference,
        signal,
      });
      chosenProvider = provider;
      lastError = undefined;
      break;
    } catch (error) {
      if (error instanceof ImageProviderError && error.code === "aborted") throw error;
      lastError = error;
      const status =
        error instanceof ImageProviderError
          ? error.status
            ? `HTTP ${error.status}`
            : error.code
          : "failed";
      failures.push(`${provider.id}: ${status}`);
      console.warn(`[images] ${provider.id} could not generate video (${status})`);
    }
  }
  if (!result) {
    if (lastError instanceof ImageProviderError) {
      throw imageApiError(
        new ImageProviderError(lastError.message, lastError.code, lastError.status, failures.join("; ")),
      );
    }
    throw imageApiError(lastError);
  }

  const video = await saveImage({
    userId,
    bytes: result.bytes,
    mime: result.mime,
    width: result.width,
    height: result.height,
    source: "generated",
    prompt: input.prompt,
    parentId,
  });

  return json({ image: video, engine: imageEngineInfo(chosenProvider), offline: false });
});
