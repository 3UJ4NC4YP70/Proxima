/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import type { ChatMessageDTO } from "../types";
import { detectChatImageIntent, findChatImageSource } from "./image-intent";
import type { DraftImage } from "./images";

const draftImage = (overrides: Partial<DraftImage> = {}): DraftImage => ({
  key: "draft",
  name: "cat.jpg",
  size: 100,
  width: 640,
  height: 480,
  url: "/api/images/draft",
  imageId: "draft-image",
  status: "ready",
  ...overrides,
});

const savedMessage = (id: string, imageId: string): ChatMessageDTO => ({
  id,
  role: "user",
  content: "picture",
  attachments: [
    {
      kind: "image",
      name: "saved.jpg",
      size: 100,
      language: "",
      url: `/api/images/${imageId}`,
      imageId,
      width: 800,
      height: 600,
    },
  ],
  latencyMs: null,
  complete: true,
  createdAt: "2026-11-19T10:00:00.000Z",
});

describe("findChatImageSource", () => {
  it("prefers the picture being composed over an older saved picture", () => {
    expect(findChatImageSource([draftImage()], [savedMessage("old", "saved-image")])).toMatchObject({
      id: "draft-image",
      width: 640,
      height: 480,
    });
  });

  it("falls back to the latest saved picture and ignores unfinished uploads", () => {
    expect(
      findChatImageSource(
        [draftImage({ status: "uploading", imageId: undefined })],
        [savedMessage("old", "saved-image")],
      ),
    ).toMatchObject({ id: "saved-image", width: 800, height: 600 });
  });

  it("returns null when there is no usable picture", () => {
    expect(findChatImageSource([], [])).toBeNull();
  });
});

describe("detectChatImageIntent", () => {
  it("detects generation prompts without opening Image Studio", () => {
    expect(detectChatImageIntent("create an image of a cat")).toEqual({
      mode: "generate",
      forced: false,
    });
    expect(detectChatImageIntent("draw a castle at sunrise")).toEqual({
      mode: "generate",
      forced: false,
    });
  });

  it("uses an attached or recent picture for edit follow-ups", () => {
    expect(detectChatImageIntent("make the sky stormy", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("change the colors", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("edit this picture")).toEqual({ mode: "edit", forced: false });
  });

  it("does not hijack ordinary text and coding requests", () => {
    expect(detectChatImageIntent("write a story about a picture")).toBeNull();
    expect(detectChatImageIntent("make a story about a picture")).toBeNull();
    expect(detectChatImageIntent("make it a poem", { hasImage: true })).toBeNull();
    expect(detectChatImageIntent("add a picture to my article")).toBeNull();
    expect(detectChatImageIntent("make a website")).toBeNull();
    expect(detectChatImageIntent("draw a website")).toBeNull();
    expect(detectChatImageIntent("make an app with a picture")).toBeNull();
    expect(detectChatImageIntent("add it to the code", { hasImage: true })).toBeNull();
    expect(detectChatImageIntent("what is in this picture?", { hasImage: true })).toBeNull();
    expect(detectChatImageIntent("describe the picture of my cat")).toBeNull();
    expect(detectChatImageIntent("picture of my cat?")).toBeNull();
    expect(detectChatImageIntent("can you edit this picture?", { hasImage: true })).toBeNull();
  });

  it("keeps explicit image prompts when the requested style mentions a website", () => {
    expect(detectChatImageIntent("create an image of a website")).toEqual({
      mode: "generate",
      forced: false,
    });
    expect(detectChatImageIntent("edit this picture to look like a website", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("make it a website", { hasImage: true })).toBeNull();
    expect(detectChatImageIntent("edit this")).toBeNull();
  });

  it("treats natural edit phrasing on an attached picture as an edit, not a text question", () => {
    // The reported bug: an uploaded photo + “make my suit colour red” fell
    // through to the text model, which replied it had no image-editing access.
    expect(detectChatImageIntent("make my suit colour red", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(
      detectChatImageIntent("make my suit colour red", { hasImage: true, hasAttachedImage: true }),
    ).toEqual({ mode: "edit", forced: false });
    expect(detectChatImageIntent("make my suit red", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("make the car color blue", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("change the colour of the car to green", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    expect(detectChatImageIntent("make him wear a red suit", { hasImage: true })).toEqual({
      mode: "edit",
      forced: false,
    });
    // Even a verb-less fragment edits when the picture is attached to this
    // message, but stays a text/vision message without an attachment.
    expect(
      detectChatImageIntent("my suit colour red", { hasImage: true, hasAttachedImage: true }),
    ).toEqual({ mode: "edit", forced: false });
    expect(detectChatImageIntent("my suit colour red", { hasImage: true })).toBeNull();
  });

  it("edits the attached picture instead of generating a new one when both readings match", () => {
    // The second reported bug: adding “create image” to the edit prompt used
    // to generate a brand-new suit, ignoring the uploaded photo.
    expect(
      detectChatImageIntent("create image make my suit colour red", {
        hasImage: true,
        hasAttachedImage: true,
      }),
    ).toEqual({ mode: "edit", forced: false });
    expect(
      detectChatImageIntent("create image make my suit colour red", {
        hasImage: true,
        hasAttachedImage: true,
        imageMode: true,
      }),
    ).toEqual({ mode: "edit", forced: true });
    // A genuinely new subject still generates, even with a picture around.
    expect(detectChatImageIntent("create an image of a mountain", { hasImage: true })).toEqual({
      mode: "generate",
      forced: false,
    });
    expect(
      detectChatImageIntent("create an image of a black cat", {
        hasImage: true,
        hasAttachedImage: true,
      }),
    ).toEqual({ mode: "generate", forced: false });
    // Questions about an attached picture stay vision questions.
    expect(
      detectChatImageIntent("what colour is this?", { hasImage: true, hasAttachedImage: true }),
    ).toBeNull();
    expect(
      detectChatImageIntent("describe my suit", { hasImage: true, hasAttachedImage: true }),
    ).toBeNull();
  });

  it("supports the explicit Create in chat action", () => {
    expect(detectChatImageIntent("a quiet forest", { imageMode: true })).toEqual({
      mode: "generate",
      forced: true,
    });
    expect(detectChatImageIntent("make it blue", { hasImage: true, imageMode: true })).toEqual({
      mode: "edit",
      forced: true,
    });
  });
});
