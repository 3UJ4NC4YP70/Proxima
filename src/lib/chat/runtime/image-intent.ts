/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { ImageSizeId } from "@/lib/image/limits";

/**
 * Deterministic image-intent detection for chat turns.
 *
 * The text model never decides whether an image gets created — clear
 * create/edit requests are detected here, resolved against the
 * conversation's pictures (image-context.ts), and executed by the image
 * engine (image-turn.ts). This module is pure text analysis: no I/O, no
 * provider calls, so it is fully unit-testable. When in doubt it returns
 * null and the turn flows to the normal conversational/vision pipeline
 * (describing a photo, answering questions about images, coding, ...).
 */
export type ImageReference = {
  /** 0-based index into the referenced picture set; -1 = last. */
  ordinal?: number;
  /** The referenced picture is one Proxima generated earlier. */
  preferGenerated?: boolean;
  /** The referenced picture is one the USER uploaded ("using the uploaded image"). */
  preferUploaded?: boolean;
};

export type DetectedImageIntent =
  | { kind: "generate"; subject: string; styleId?: string; sizeId: ImageSizeId }
  | {
      kind: "edit";
      /** The user's words, passed to the editing engine as the instruction. */
      instruction: string;
      styleId?: string;
      /** 0.1 (subtle) … 0.9 (bold) change strength for the engine. */
      strength: number;
      reference: ImageReference;
    };

export type ImageIntentContext = {
  /** Any usable picture exists in this conversation (attached or generated). */
  hasUsableImage: boolean;
  /** The immediately previous turn was an assistant image. */
  lastTurnWasImage: boolean;
};

const IMAGE_NOUNS =
  "image|picture|photo|drawing|illustration|artwork|painting|poster|wallpaper|portrait|logo|icon";
const COMPOUND_CODING =
  /\b(image|photo|picture)\s+(gallery|editor|viewer|uploader|generator|app|website|site|maker|creator|tool)\b/;
const CODE_NOUNS =
  /\b(code|bug|error|errors|function|component|script|stylesheet|css|html|database|api|algorithm|regex|compile|diagram|architecture|flowchart)\b/;
const APP_NOUNS = /\b(app|application|website|webpage|site|page)\b/;
const HOW_TO = /\bhow\s+(do|does|can|would|to)\b[^.!?\n]{0,40}\b(turn|convert|change|generate|create|edit|make)\b/;
const INTERROGATIVE = /^\s*(how|what|why|when|where|which|who)\b/;
const EXPLAIN_ASK = /^\s*(can|could|would)\s+you\s+(explain|tell|describe|show me how)\b/;

function detectStyleId(text: string): string | undefined {
  if (/\b(ghibli|anime|manga)\b/.test(text)) return "anime";
  if (/\b(cinematic|cinema|movie scene|film still)\b/.test(text)) return "cinematic";
  if (/\b3d\b|three-dimensional/.test(text)) return "3d";
  if (/\b(minimalist|minimal|flat design)\b/.test(text)) return "minimal";
  if (/\b(photorealistic|realistic photo|photograph|35mm)\b/.test(text)) return "photo";
  if (/\b(watercolou?r|oil painting|painting|illustration|pixel art|sketch|cartoon|comic|digital art)\b/.test(text))
    return "art";
  return undefined;
}

function detectSizeId(text: string): ImageSizeId {
  if (/\b(portrait|tall|vertical|phone wallpaper|mobile wallpaper)\b/.test(text)) return "portrait";
  if (/\b(landscape|wide|desktop wallpaper|16:9)\b/.test(text)) return "landscape";
  if (/\b4:3\b/.test(text)) return "classic";
  return "square";
}

function hasReference(text: string): boolean {
  return (
    /\b(it|this|that)\b/.test(text) ||
    /\b(the|that|this|your|previous|earlier|last|first|second|third|fourth)\s+(picture|photo|image|pic|illustration)\b/.test(
      text,
    )
  );
}

function referenceOf(text: string): ImageReference {
  const ref: ImageReference = {};
  if (/\b(first|1st)\b/.test(text)) ref.ordinal = 0;
  else if (/\b(second|2nd)\b/.test(text)) ref.ordinal = 1;
  else if (/\b(third|3rd)\b/.test(text)) ref.ordinal = 2;
  else if (/\b(fourth|4th)\b/.test(text)) ref.ordinal = 3;
  else if (/\bthe last\b/.test(text)) ref.ordinal = -1;
  if (/\b(you (made|created|generated)|generated (image|picture|one)|previous (image|picture|photo))\b/.test(text)) {
    ref.preferGenerated = true;
  }
  if (/\b(uploaded|attached)\b/.test(text)) ref.preferUploaded = true;
  return ref;
}

function strengthFor(text: string, base: number): number {
  if (/\b(subtle|subtly|slight|slightly|gentle|gently)\b/.test(text)) return Math.min(base, 0.35);
  if (/\b(completely|totally|dramatically|entirely|whole new)\b/.test(text)) return 0.85;
  return base;
}

export function detectImageIntent(message: string, ctx: ImageIntentContext): DetectedImageIntent | null {
  const raw = message.replace(/\s+/g, " ").trim();
  if (!raw || raw.length > 1000) return null;
  // Code payloads and obvious code messages are never picture requests.
  if (/```/.test(raw)) return null;
  if (/^\s*(import|export|def |class |function |const |let |var |type |interface |<\/?[a-z][\w-]*[\s>])/.test(raw)) {
    return null;
  }
  const text = raw.toLowerCase();
  // "Explain how to turn a photo into anime" is a question, not a request
  // to run the edit — the conversational pipeline answers those.
  if (EXPLAIN_ASK.test(text) || HOW_TO.test(text)) return null;
  if (INTERROGATIVE.test(text) && !/^\s*(can|could|would|please)\b/.test(text)) return null;

  const ref = hasReference(text);
  const styleId = detectStyleId(text);
  const codeNouns = CODE_NOUNS.test(text);
  const pictureNoun = new RegExp(`\\b(${IMAGE_NOUNS})\\b`).test(text);
  const edit = (base: number): DetectedImageIntent => ({
    kind: "edit",
    instruction: raw,
    styleId,
    strength: strengthFor(text, base),
    reference: referenceOf(text),
  });

  // Edit: "turn that picture into Ghibli art", "convert this photo into …".
  if (
    /\b(turn|convert|change|transform|redraw|recolou?r|restyle|remix|morph)\b[^.!?\n]{0,60}\binto\b/.test(text) &&
    (pictureNoun || (ref && !APP_NOUNS.test(text) && !codeNouns))
  ) {
    return edit(0.75);
  }
  // Edit: background swaps ("remove the background", "change the background to a beach").
  if (/\b(remove|change|replace|swap|blur|hide)\b[^.!?\n]{0,40}\bbackground\b/.test(text) && !codeNouns) {
    return edit(0.7);
  }
  // Edit: explicit edit verbs aimed at the picture ("edit this photo", "enhance the image").
  if (
    /\b(edit|modify|retouch|enhance|restore|upscale|improve|sharpen|fix)\b[^.!?\n]{0,40}\b(picture|photo|image|it|this|that)\b/.test(
      text,
    ) &&
    !codeNouns
  ) {
    return edit(0.55);
  }
  // Edit: create-from-upload phrasing ("generate an image using the recently
  // uploaded image", "use the uploaded photo and turn it into…"). The user is
  // pointing at their upload — that is NEVER a text-to-image generation.
  if (
    /\b(using|based on|from|with)\s+(the\s+)?(recently\s+)?(uploaded|attached|recent)\s+(image|picture|photo|pic)\b/.test(text) ||
    /\buse\s+(the|that|this)\s+(recently\s+)?(uploaded|attached|recent|previous)?\s*(image|picture|photo|pic)\b/.test(text) ||
    /\b(generate|create|make|draw|edit|turn|convert|change|produce|design)\b[^.!?\n]{0,40}\b(uploaded|attached)\s+(image|picture|photo|pic)\b/.test(text)
  ) {
    return edit(0.7);
  }
  // Edit: remove an object from the referenced picture.
  if (
    /\b(remove|delete|erase)\b[^.!?\n]{0,40}\b(person|people|man|woman|boy|girl|object|watermark|text|logo|car|dog|cat|bird)\b/.test(
      text,
    ) &&
    !codeNouns &&
    (ref || ctx.hasUsableImage || ctx.lastTurnWasImage)
  ) {
    return edit(0.7);
  }
  // Edit: a style applied to a referenced picture ("make it anime", "that photo in watercolor style").
  if (styleId && ref && !codeNouns && /\b(turn|make|into|in|like|style)\b/.test(text)) {
    return edit(0.75);
  }
  // Follow-ups on the referenced/just-generated image ("make it darker", "another version").
  if (
    (ctx.hasUsableImage || ctx.lastTurnWasImage) &&
    /(?:^|\b)(make|turn|keep making)\s+(it|this|that)?\s*(darker|brighter|bigger|smaller|warmer|cooler|sharper|softer|clearer|bolder|more colourful|more colorful|more saturated|less saturated|more dramatic|less dramatic)\b/.test(
      text,
    )
  ) {
    return edit(0.4);
  }
  if ((ctx.hasUsableImage || ctx.lastTurnWasImage) && /\b(another version|another one|one more|variation|vary it)\b/.test(text)) {
    return edit(0.6);
  }

  // Coding-shaped requests never route to the image engine, however they
  // are phrased ("build an image gallery app", "generate a dashboard").
  const codingApp =
    /\b(build|create|make|generate|write|develop|design|code)\b[^.!?\n]{0,50}\b(app|application|website|webpage|site|project|program|script|api|component|game|calculator|dashboard|portfolio|database)\b/.test(
      text,
    );
  if (COMPOUND_CODING.test(text) || (codingApp && !ref)) return null;
  if (codeNouns && !pictureNoun) return null;

  // Generate: imperative drawing verbs carry their subject ("draw a lighthouse").
  const genVerb = raw.match(
    /^(?:please\s+)?(draw|paint|illustrate|sketch|render|create|generate|make|design|produce|craft|show me|give me)\b\s*(.*)$/i,
  );
  if (genVerb) {
    const verb = genVerb[1].toLowerCase();
    const drawingVerb = ["draw", "paint", "illustrate", "sketch", "render"].includes(verb);
    if (drawingVerb || pictureNoun) {
      const rest = (genVerb[2] ?? "").trim();
      const noArticle = rest.replace(/^(?:me\s+)?(?:an?|the)\s+/i, "");
      const subject =
        noArticle
          .replace(
            /^(?:image|picture|photo|drawing|illustration|artwork|painting|poster|wallpaper|portrait)\s+of\s+/i,
            "",
          )
          .trim() || noArticle || raw;
      return { kind: "generate", subject, styleId, sizeId: detectSizeId(text) };
    }
  }
  // Generate: "I want a picture of …".
  if (/\b(i want|i need|i'd like|show me|give me)\b[^.!?\n]{0,30}\b(image|picture|photo|illustration|drawing|poster|wallpaper)\s+of\b/.test(text)) {
    const subject = raw.replace(/^.*?\bof\s+/i, "").trim() || raw;
    return { kind: "generate", subject, styleId, sizeId: detectSizeId(text) };
  }
  return null;
}
