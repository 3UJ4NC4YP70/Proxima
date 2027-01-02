/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { AttachmentMeta } from "@/lib/chat/types";
import type { ChatImage } from "@/lib/image/store";
import type { ImageReference } from "./image-intent";

/**
 * Multi-turn image reference resolution.
 *
 * Follow-ups like "turn that picture into Ghibli art" or "make it darker"
 * carry no image bytes — the referenced picture must be found in the
 * conversation itself. This module works over the persisted turns
 * (newest first, as the chat route loads them) plus the pictures already
 * loaded for this request, and picks the ONE source image an edit should
 * start from. It never invents a picture: when nothing matches it returns
 * null and the caller asks the user to attach it again.
 *
 * Precedence:
 *   1. Pictures attached to THIS message ("turn this into …").
 *   2. The image Proxima returned last, when continuing from it
 *      ("make it darker", "edit the image you made").
 *   3. The most recent picture the user attached earlier ("that picture").
 *   4. Any earlier image-bearing turn, newest first.
 * Ordinals ("the second picture", "the last one") index within the
 * chosen set.
 */
export type PriorTurnLike = { role: string; content?: unknown; attachments?: unknown };

/** Image ids referenced by one persisted turn, in attachment order. */
export function imageIdsOf(turn: PriorTurnLike): string[] {
  if (!Array.isArray(turn.attachments)) return [];
  const ids: string[] = [];
  for (const item of turn.attachments as Partial<AttachmentMeta>[]) {
    if (item?.kind === "image" && typeof item.imageId === "string" && item.imageId) ids.push(item.imageId);
  }
  return ids;
}

export type ConversationImageContext = {
  /** Last four turns, oldest → newest, for grounding picture prompts. */
  recentTurns: { role: "user" | "assistant"; content: string }[];
  hasUsableImage: boolean;
  lastTurnWasImage: boolean;
};

export function conversationImageContext(
  priorMessages: readonly PriorTurnLike[],
): ConversationImageContext {
  const recentTurns = priorMessages
    .slice(0, 4)
    .slice()
    .reverse()
    .map((t) => ({
      role: (t.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
      content: typeof t.content === "string" ? t.content : "",
    }));
  const newest = priorMessages[0];
  return {
    recentTurns,
    hasUsableImage: priorMessages.some((t) => imageIdsOf(t).length > 0),
    lastTurnWasImage: Boolean(newest && newest.role === "assistant" && imageIdsOf(newest).length > 0),
  };
}

export type PickedImageSource = {
  sourceId: string;
  /** Already-loaded bytes when the source is among this request's pictures. */
  loaded?: ChatImage;
};

function pickIndex(ordinal: number | undefined, length: number): number {
  if (length === 0) return -1;
  if (ordinal === undefined) return 0;
  if (ordinal < 0) return length - 1;
  return Math.min(ordinal, length - 1);
}

export function pickImageSource(
  reference: ImageReference,
  args: {
    newPictures: readonly ChatImage[];
    contextPictures: readonly ChatImage[];
    priorMessages: readonly PriorTurnLike[];
  },
): PickedImageSource | null {
  const { newPictures, contextPictures, priorMessages } = args;

  // 1) Attached to this very message.
  if (newPictures.length) {
    const pic = newPictures[pickIndex(reference.ordinal, newPictures.length)];
    return { sourceId: pic.id, loaded: pic };
  }

  const ctx = conversationImageContext(priorMessages);

  // 2) Continue editing the picture Proxima just returned.
  const lastAssistantTurn = priorMessages.find((t) => t.role === "assistant" && imageIdsOf(t).length > 0);
  if (lastAssistantTurn && (reference.preferGenerated || ctx.lastTurnWasImage)) {
    const ids = imageIdsOf(lastAssistantTurn);
    return { sourceId: ids[pickIndex(reference.ordinal, ids.length)] };
  }

  // 3) The most recent picture the user attached in this conversation.
  if (contextPictures.length) {
    const pic = contextPictures[pickIndex(reference.ordinal, contextPictures.length)];
    return { sourceId: pic.id, loaded: pic };
  }

  // 4) Any earlier image turn, newest first — generated ones first when the
  //    user asked for "the previous image".
  const scan = (role?: string) =>
    priorMessages.find((t) => (!role || t.role === role) && imageIdsOf(t).length > 0);
  const turn = (reference.preferGenerated ? scan("assistant") : undefined) ?? scan();
  if (turn) {
    const ids = imageIdsOf(turn);
    return { sourceId: ids[pickIndex(reference.ordinal, ids.length)] };
  }
  return null;
}
