/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Prisma } from "@/generated/prisma/client";
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { attachmentMeta, DEFAULT_TITLE, makeTitle } from "@/lib/chat/compose";
import type { AttachmentMeta, ChatMessageDTO } from "@/lib/chat/types";
import { db } from "@/lib/db";
import { getImageProvider, imageEngineInfo, imageTimeoutMs, resolveImageSettings } from "@/lib/image";
import { imageApiError } from "@/lib/image/errors";
import { ImageDataError, parseImageDataUrl, encodeBase64, toImageDataUrl } from "@/lib/image/data-url";
import { buildImagePrompt, IMAGE_LIMITS } from "@/lib/image/limits";
import { signedImageUrl } from "@/lib/image/public-url";
import { chatImageAttachment, loadChatImages, saveImage } from "@/lib/image/store";
import { readImageSize } from "@/lib/image/size";
import { ImageProviderError, type GeneratedImage } from "@/lib/image/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { chatImageRequestSchema } from "@/lib/validation";

/** A signed-in chat turn that creates or edits a picture without leaving chat. */
export const maxDuration = 120;

const messageSelect = {
  id: true,
  role: true,
  content: true,
  attachments: true,
  latencyMs: true,
  createdAt: true,
} as const;

type MessageRow = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Prisma.JsonValue | null;
  latencyMs: number | null;
  createdAt: Date;
};

function toMessageDTO(row: MessageRow): ChatMessageDTO {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    attachments: Array.isArray(row.attachments) ? (row.attachments as AttachmentMeta[]) : null,
    latencyMs: row.latencyMs,
    complete: true,
    createdAt: row.createdAt.toISOString(),
  };
}

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(
    `image:user:${userId}`,
    RATE_LIMITS.image,
    "You're creating pictures quickly — please wait a moment (limit: 6 per minute).",
  );

  const input = chatImageRequestSchema.parse(
    await readJson(request, IMAGE_LIMITS.dataUrlMax + 64 * 1024),
  );
  if (input.temporary) {
    throw apiErrors.badRequest("Turn off Temporary chat to save an image turn.");
  }
  const attachments = input.attachments ?? [];
  const requestedImageIds = [
    ...new Set([
      ...(input.images ?? []).map((image) => image.id),
      ...(input.sourceImageId ? [input.sourceImageId] : []),
    ]),
  ];
  const pictures = requestedImageIds.length ? await loadChatImages(userId, requestedImageIds) : [];
  if (pictures.length !== requestedImageIds.length) {
    throw apiErrors.badRequest("One of those pictures is no longer available. Please attach it again.");
  }

  const edit = input.mode ? input.mode === "edit" : Boolean(input.sourceImageId);
  const source = edit
    ? pictures.find((picture) => picture.id === input.sourceImageId) ?? pictures[0]
    : undefined;
  if (edit && !source) throw apiErrors.badRequest("Choose a picture to edit.");

  // Validate the destination conversation before spending an image credit.
  const existing = input.conversationId
    ? await db.conversation.findFirst({
        where: { id: input.conversationId, userId },
        select: { id: true, title: true, _count: { select: { messages: true } } },
      })
    : null;
  if (input.conversationId && !existing) throw apiErrors.notFound("Conversation");

  const startedAt = Date.now();
  const prompt = buildImagePrompt(input.prompt, input.style);
  let picture: GeneratedImage;
  let engine: { id: string; label: string; note?: string | null };
  let offline = false;

  if (input.dataUrl) {
    // Puter.js produced this in the browser. Validate it just like an upload;
    // a browser can never claim a MIME type or dimensions the bytes don't have.
    let parsed;
    try {
      parsed = parseImageDataUrl(input.dataUrl, { maxBytes: IMAGE_LIMITS.storedBytesMax });
    } catch (error) {
      if (error instanceof ImageDataError) throw apiErrors.badRequest(error.message);
      throw error;
    }
    const size = readImageSize(parsed.bytes);
    if (!size) throw apiErrors.badRequest("We couldn't read that picture. Try another image.");
    picture = { bytes: parsed.bytes, mime: parsed.mime, ...size };
    engine = { id: "puter", label: "Puter.js", note: "Created in your browser with Puter.js." };
  } else {
    const provider = getImageProvider();
    const timeout = AbortSignal.timeout(imageTimeoutMs());
    const signal = AbortSignal.any([request.signal, timeout]);
    try {
      if (edit && source) {
        if (!provider.edit) {
          throw new ApiError(422, "image_unsupported", "This image engine can't edit pictures.");
        }
        const bytes = new Uint8Array(source.bytes);
        picture = await provider.edit({
          prompt,
          width: source.width,
          height: source.height,
          image: {
            bytes,
            mime: source.mime,
            dataUrl: toImageDataUrl(source.mime, encodeBase64(bytes)),
          },
          strength: input.strength ?? 0.55,
          sourceUrl: signedImageUrl(source.id, request),
          signal,
        });
      } else {
        picture = await provider.generate({
          prompt,
          width: input.width ?? 1024,
          height: input.height ?? 1024,
          signal,
        });
      }
    } catch (error) {
      throw imageApiError(error);
    }
    engine = imageEngineInfo(provider);
    offline = picture.mime === "image/svg+xml";
    if (edit && offline && resolveImageSettings().id !== "mock") {
      throw imageApiError(
        new ImageProviderError(
          "No AI engine could change the picture (only the offline preview answered)",
          "unsupported",
        ),
      );
    }
  }

  const image = await saveImage({
    userId,
    bytes: picture.bytes,
    mime: picture.mime,
    width: picture.width,
    height: picture.height,
    source: edit ? "edited" : "generated",
    prompt,
    parentId: edit ? source!.id : null,
  });

  const messageAttachments = [
    ...attachmentMeta(attachments),
    ...pictures.map((picture) => chatImageAttachment(picture)),
  ];
  const userMessage = {
    role: "user" as const,
    content: input.prompt,
    ...(messageAttachments.length ? { attachments: messageAttachments } : {}),
  };
  const assistantMessage = {
    role: "assistant" as const,
    content: offline
      ? "I saved an offline preview. Configure a live image engine for a generated result."
      : edit
        ? "I edited your image."
        : "I created an image for you.",
    attachments: [chatImageAttachment(image)],
    latencyMs: Date.now() - startedAt,
  };

  let conversationId = input.conversationId ?? null;
  let title = existing?.title ?? makeTitle(input.prompt);
  if (existing && existing._count.messages === 0 && existing.title === DEFAULT_TITLE) {
    title = makeTitle(input.prompt);
  }

  if (conversationId) {
    const [userRow, assistantRow] = await db.$transaction([
      db.message.create({
        data: { ...userMessage, conversationId },
        select: messageSelect,
      }),
      db.message.create({
        data: { ...assistantMessage, conversationId },
        select: messageSelect,
      }),
      db.conversation.update({
        where: { id: conversationId },
        data: { title, updatedAt: new Date() },
      }),
    ]);
    return json(
      {
        conversationId,
        title,
        userMessage: toMessageDTO(userRow),
        assistantMessage: toMessageDTO(assistantRow),
        image,
        engine,
        offline,
      },
      { status: 201 },
    );
  }

  const created = await db.conversation.create({
    data: {
      userId,
      title,
      messages: { create: [userMessage, assistantMessage] },
    },
    select: { id: true, title: true, messages: { select: messageSelect } },
  });
  conversationId = created.id;
  title = created.title;
  const userRow = created.messages.find((message) => message.role === "user");
  const assistantRow = created.messages.find((message) => message.role === "assistant");
  if (!userRow || !assistantRow) throw new Error("The chat image messages could not be saved.");

  return json(
    {
      conversationId,
      title,
      userMessage: toMessageDTO(userRow),
      assistantMessage: toMessageDTO(assistantRow),
      image,
      engine,
      offline,
    },
    { status: 201 },
  );
});
