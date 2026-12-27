/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import type { ChatImageReference } from "./api";
import type { UiMessage } from "./chat-state";
import type { DraftImage } from "./images";

export type ChatImageIntent = {
  mode: "generate" | "edit";
  /** The explicit Create in chat action, rather than prompt detection alone. */
  forced: boolean;
};

const IMAGE_NOUN = String.raw`(?:image|picture|photo|photograph|artwork|illustration|visual|art)`;
const GENERATE_VERB = String.raw`(?:generate|create|draw|paint|render|design|make)`;
const EDIT_VERB = String.raw`(?:edit|change|modify|transform|turn|remove|replace|restore|recolou?r|retouch|adjust|add|put|swap|give)`;

const GENERATE_WITH_IMAGE_NOUN = new RegExp(
  String.raw`\b${GENERATE_VERB}\b[^\n.!?]{0,100}\b${IMAGE_NOUN}\b`,
  "i",
);
const DRAW_PROMPT = /\b(?:draw|paint)\b/i;
// “A picture of a cat” is a useful generation prompt, but “describe the
// picture of my cat” is a question about an existing picture.
const IMAGE_PHRASE = new RegExp(
  String.raw`^(?:an?\s+)?${IMAGE_NOUN}\s+(?:of|for|with)\b`,
  "i",
);
const QUESTION = /^(?:what|why|how|where|when|who|describe|explain|tell me)\b/i;
const QUESTION_MARK = /\?\s*$/;

const IMAGE_EDIT_VERB = String.raw`(?:edit|change|modify|transform|remove|replace|restore|recolou?r|retouch)`;
const EXPLICIT_IMAGE_EDIT = new RegExp(
  String.raw`\b${IMAGE_EDIT_VERB}\b[^\n.!?]{0,100}\b${IMAGE_NOUN}\b|\b${IMAGE_NOUN}\b[^\n.!?]{0,50}\b${IMAGE_EDIT_VERB}\b`,
  "i",
);
const EDIT_VERB_ONLY = new RegExp(String.raw`\b${EDIT_VERB}\b`, "i");
// “make my suit red”, “make him wear a hat”, “turn her hair blue” — the
// determiner after “make” is often possessive, not it/this/the.
const EDIT_PHRASE =
  /\b(?:make\s+(?:it|this|that|the|my|his|her|their|your|our|him|them)|turn\s+(?:it|this|that)|edit\s+(?:this|that|it)|change\s+(?:this|that|it))\b/i;
// Colour changes phrased around the word itself: “make my suit colour red”,
// “change the colour of the car to blue”, “recolor the dress”.
const COLOUR_CHANGE =
  /\b(?:make|change|turn|paint|dye|recolou?r|recolor|shift)\b[^.!?\n]{0,80}\bcolou?rs?\b|\bcolou?rs?\b\s*(?:to|into)\b/i;
// With a picture attached to *this* message, even a fragment (“my suit
// colour red”) is an instruction about that picture — unless the prompt
// clearly asks for a brand-new image or is a question/text task.
const ATTACHED_EDIT_HINT =
  /\b(?:make|change|turn|put|add|remove|replace|swap|give|wear|edit|modify|transform|adjust|colour|color|red|blue|green|black|white|yellow|pink|purple|orange|brown|golden|silver|grey|gray)\b/i;
const IMAGE_NOUN_ONLY = new RegExp(String.raw`\b${IMAGE_NOUN}\b`, "i");
const TEXT_TASK = /\b(?:code|coding|website|web app|app|text|reply|answer|email|essay|story|stories|poem|poetry|article|blog|novel|script|summary)\b/i;

/**
 * Detect an image request without hijacking ordinary coding/writing prompts.
 * An attached picture supplies edit context; the latest chat image can do the
 * same for a follow-up such as “make the sky stormy”.
 */
/** Prefer the picture being composed, then the latest saved chat picture. */
export function findChatImageSource(
  images: DraftImage[],
  messages: UiMessage[],
): ChatImageReference | null {
  const attached = images
    .filter((image) => image.status === "ready" && image.imageId && image.url)
    .at(-1);
  if (attached?.imageId) {
    return {
      id: attached.imageId,
      url: attached.url,
      width: attached.width || 1024,
      height: attached.height || 1024,
      name: attached.name,
    };
  }
  for (let index = messages.length - 1; index >= 0; index--) {
    const picture = (messages[index]?.attachments ?? [])
      .filter((file) => file.kind === "image" && file.imageId && file.url)
      .at(-1);
    if (picture?.imageId && picture.url) {
      return {
        id: picture.imageId,
        url: picture.url,
        width: picture.width ?? 1024,
        height: picture.height ?? 1024,
        name: picture.name ?? "chat picture",
      };
    }
  }
  return null;
}

export function detectChatImageIntent(
  text: string,
  {
    hasImage = false,
    hasAttachedImage = false,
    imageMode = false,
  }: { hasImage?: boolean; hasAttachedImage?: boolean; imageMode?: boolean } = {},
): ChatImageIntent | null {
  const prompt = text.trim();
  if (!prompt) return null;

  const isQuestion = QUESTION.test(prompt) || QUESTION_MARK.test(prompt);
  const imageNounAt = prompt.search(new RegExp(String.raw`\b${IMAGE_NOUN}\b`, "i"));
  const textTaskAt = prompt.search(TEXT_TASK);
  // If an app/website/code task comes before the image noun, the image is
  // merely an accessory to that task ("make an app with a picture"). If the
  // image noun comes first, "create an image of a website" is still an image
  // request. Draw/paint without an image noun never overrides a text task.
  const imageIsMainObject =
    imageNounAt >= 0 && (textTaskAt < 0 || imageNounAt < textTaskAt);
  const generatesImage =
    !isQuestion &&
    ((GENERATE_WITH_IMAGE_NOUN.test(prompt) && imageIsMainObject) ||
      (DRAW_PROMPT.test(prompt) && !TEXT_TASK.test(prompt)) ||
      IMAGE_PHRASE.test(prompt));

  const hasEditContext = hasImage || IMAGE_NOUN_ONLY.test(prompt);
  const editsImage =
    !isQuestion &&
    hasEditContext &&
    (EXPLICIT_IMAGE_EDIT.test(prompt) ||
      (!TEXT_TASK.test(prompt) &&
        (COLOUR_CHANGE.test(prompt) || EDIT_PHRASE.test(prompt) || EDIT_VERB_ONLY.test(prompt))));
  // A picture attached to this very message + an instruction-like fragment
  // that is not a new-image request: treat it as "change this picture".
  const attachedImageEdit =
    !isQuestion &&
    hasAttachedImage &&
    !generatesImage &&
    !TEXT_TASK.test(prompt) &&
    ATTACHED_EDIT_HINT.test(prompt);

  if (imageMode) {
    if (editsImage || attachedImageEdit) return { mode: "edit", forced: true };
    if (generatesImage) return { mode: "generate", forced: true };
    // The explicit action is a useful shortcut: with a source, a short follow-up
    // is an edit; without one, it is a fresh generation.
    return { mode: hasImage ? "edit" : "generate", forced: true };
  }

  // When a source picture exists, an edit request wins even if the wording
  // also sounds like generation (“create image — make my suit colour red”
  // must edit the attached suit photo, not invent a new suit). Without a
  // source, a generation reading is the useful one.
  if (editsImage && (hasImage || !generatesImage)) return { mode: "edit", forced: false };
  if (attachedImageEdit) return { mode: "edit", forced: false };
  if (generatesImage) return { mode: "generate", forced: false };
  return null;
}
