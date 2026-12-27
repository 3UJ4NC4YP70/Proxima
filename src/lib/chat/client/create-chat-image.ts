/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { buildImagePrompt } from "@/lib/image/limits";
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
 * abort controller; this module owns provider fallback and the API payload.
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
  const prompt = buildImagePrompt(text);
  const dimension = (value: number) => Math.max(256, Math.min(1536, Math.round(value || 1024)));
  const width = source ? dimension(source.width) : 1024;
  const height = source ? dimension(source.height) : 1024;
  let inputImage: Blob | undefined;

  if (source) {
    try {
      const response = await fetch(source.url, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("The source picture could not be read.");
      inputImage = await response.blob();
    } catch (error) {
      if (signal.aborted) throw error;
      // The server can still edit the owned source from its database.
    }
  }

  let dataUrl: string | undefined;
  if (!source || inputImage) {
    try {
      const { generateWithPuter } = await import("@/lib/image/client/puter");
      const result = await generateWithPuter({
        prompt,
        width,
        height,
        inputImage,
        strength: source ? 0.55 : undefined,
        signal,
      });
      dataUrl = result.dataUrl;
    } catch (error) {
      if (signal.aborted) throw error;
      // A Puter sign-in/popup failure should not make the server engine
      // unusable. The API request below tries that engine instead.
    }
  }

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
      dataUrl,
      width,
      height,
    },
    signal,
  );
}
