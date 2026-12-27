/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { api, type ChatImageReference, type ChatImageResult } from "./api";

export type CreateChatImageInput = {
  text: string;
  mode: "generate" | "edit";
  conversationId?: string;
  attachments?: { name: string; content: string }[];
  images?: ChatImageReference[];
  sourceImage?: ChatImageReference;
  signal: AbortSignal;
};

export type ChatImageInput = Omit<CreateChatImageInput, "conversationId" | "signal">;

/**
 * Loaded only for an image request. The hook owns conversation state and the
 * abort controller; this module builds the request payload. Pictures are
 * always created and edited by the server engine (Cloudflare Workers AI) —
 * there is no browser-side generation path. For an edit, the server loads
 * the owned source picture from the gallery itself.
 */
export async function createChatImage({
  text,
  mode,
  conversationId,
  attachments = [],
  images = [],
  sourceImage,
  signal,
}: CreateChatImageInput): Promise<ChatImageResult> {
  const source = mode === "edit" ? sourceImage : undefined;
  const dimension = (value: number) => Math.max(256, Math.min(1536, Math.round(value || 1024)));
  const width = source ? dimension(source.width) : 1024;
  const height = source ? dimension(source.height) : 1024;

  const imageReferences = [
    ...new Map(
      [...images, ...(source ? [source] : [])].map((image) => [image.id, image]),
    ).values(),
  ];
  return api.chatImage(
    {
      prompt: text,
      conversationId,
      mode,
      sourceImageId: source?.id,
      images: imageReferences.map((image) => ({ id: image.id })),
      attachments,
      width,
      height,
    },
    signal,
  );
}
