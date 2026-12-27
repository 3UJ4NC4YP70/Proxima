/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { ImageDataError, parseImageDataUrl } from "@/lib/image/data-url";
import { buildImagePrompt, IMAGE_LIMITS } from "@/lib/image/limits";
import { loadOwnedImage, saveImage } from "@/lib/image/store";
import { readImageSize } from "@/lib/image/size";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { imageImportSchema } from "@/lib/validation";

/**
 * Save an image produced by Puter.js in the browser.
 *
 * The browser still has to send bytes (never just a temporary hosted URL), and
 * the server verifies the actual MIME type, dimensions and decoded size. This
 * is deliberately separate from ordinary uploads so a generated/edited result
 * keeps its gallery provenance and edit parent.
 */
export const maxDuration = 60;

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(
    `image:user:${userId}`,
    RATE_LIMITS.image,
    "You're creating pictures quickly — please wait a moment (limit: 6 per minute).",
  );

  const input = imageImportSchema.parse(await readJson(request, IMAGE_LIMITS.dataUrlMax + 1024));
  let parsed;
  try {
    parsed = parseImageDataUrl(input.dataUrl, { maxBytes: IMAGE_LIMITS.storedBytesMax });
  } catch (error) {
    if (error instanceof ImageDataError) throw apiErrors.badRequest(error.message);
    throw error;
  }
  const size = readImageSize(parsed.bytes);
  if (!size) {
    throw apiErrors.badRequest("We couldn't read that picture. Try saving it as PNG, JPEG or WebP.");
  }

  if (input.source === "edited") {
    const parent = input.parentId ? await loadOwnedImage(userId, input.parentId) : null;
    if (!parent) throw apiErrors.notFound("Image");
  }

  const image = await saveImage({
    userId,
    bytes: parsed.bytes,
    mime: parsed.mime,
    width: size.width,
    height: size.height,
    source: input.source,
    prompt: input.prompt ? buildImagePrompt(input.prompt) : null,
    parentId: input.source === "edited" ? input.parentId : null,
  });
  return json({ image }, { status: 201 });
});
