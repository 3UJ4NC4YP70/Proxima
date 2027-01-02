/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import type { ChatImage } from "@/lib/image/store";
import { conversationImageContext, historyTurnNote, imageIdsOf, pickImageSource, type PriorTurnLike } from "./image-context";

const pic = (id: string): ChatImage => ({
  id,
  mime: "image/png",
  width: 100,
  height: 100,
  bytes: new Uint8Array([1]),
  dataUrl: `data:image/png;base64,${id}`,
});
const imgAtt = (imageId: string) => ({ kind: "image", imageId, name: "x.png", size: 0, language: "" });
const turn = (role: string, content: string, attachments?: unknown): PriorTurnLike => ({ role, content, attachments });

describe("conversationImageContext", () => {
  it("summarizes recent turns, usable images and last-turn state", () => {
    // Newest first, as the chat route loads persisted turns.
    const prior = [
      turn("assistant", "I edited your image.", [imgAtt("gen1")]),
      turn("user", "make it darker", [imgAtt("up1")]),
      turn("assistant", "This is a lake at dawn."),
      turn("user", "What is this?"),
      turn("user", "earlier still"),
    ];
    const ctx = conversationImageContext(prior);
    expect(ctx.hasUsableImage).toBe(true);
    expect(ctx.lastTurnWasImage).toBe(true);
    // Newest four turns, oldest → newest (matching the manual image flow).
    expect(ctx.recentTurns.map((t) => t.content)).toEqual([
      "What is this?",
      "This is a lake at dawn.",
      "make it darker",
      "I edited your image.",
    ]);
  });

  it("reports no images for plain text conversations", () => {
    const ctx = conversationImageContext([turn("assistant", "Hello"), turn("user", "Hi")]);
    expect(ctx).toMatchObject({ hasUsableImage: false, lastTurnWasImage: false });
  });
});

describe("pickImageSource", () => {
  it("resolves 'that picture' to the most recent user upload after a description", () => {
    // Upload → "what is this?" → description → "turn that picture into Ghibli art."
    const prior = [
      turn("assistant", "This is a photograph of a lake at dawn."),
      turn("user", "What is this?", [imgAtt("lake1")]),
    ];
    const picked = pickImageSource({}, { newPictures: [], contextPictures: [pic("lake1")], priorMessages: prior });
    expect(picked).toMatchObject({ sourceId: "lake1" });
    expect(picked?.loaded?.id).toBe("lake1");
  });

  it("prefers pictures attached to the current message, honoring ordinals", () => {
    const picked = pickImageSource(
      { ordinal: 1 },
      { newPictures: [pic("a"), pic("b")], contextPictures: [pic("old")], priorMessages: [] },
    );
    expect(picked).toMatchObject({ sourceId: "b" });
  });

  it("continues from the generated image when the last turn was an image", () => {
    const prior = [
      turn("assistant", "I created an image for you.", [imgAtt("gen1")]),
      turn("user", "draw a castle", [imgAtt("up1")]),
    ];
    const picked = pickImageSource({}, { newPictures: [], contextPictures: [pic("up1")], priorMessages: prior });
    expect(picked).toMatchObject({ sourceId: "gen1" });
    expect(picked?.loaded).toBeUndefined(); // route loads bytes by id
  });

  it("finds a previously generated image when explicitly referenced", () => {
    const prior = [
      turn("assistant", "Here is the text answer."),
      turn("assistant", "I created an image for you.", [imgAtt("gen1")]),
      turn("user", "draw a castle"),
    ];
    const picked = pickImageSource(
      { preferGenerated: true },
      { newPictures: [], contextPictures: [], priorMessages: prior },
    );
    expect(picked).toMatchObject({ sourceId: "gen1" });
  });

  it("clamps ordinals and falls back to the newest turn with images", () => {
    const prior = [turn("user", "pics", [imgAtt("p1"), imgAtt("p2")])];
    expect(pickImageSource({ ordinal: 9 }, { newPictures: [], contextPictures: [], priorMessages: prior })).toMatchObject({
      sourceId: "p2",
    });
    expect(pickImageSource({ ordinal: -1 }, { newPictures: [], contextPictures: [], priorMessages: prior })).toMatchObject({
      sourceId: "p2",
    });
    expect(pickImageSource({}, { newPictures: [], contextPictures: [], priorMessages: prior })).toMatchObject({
      sourceId: "p1",
    });
  });

  it("prefers the user's upload when the request says 'uploaded', even after a generated image", () => {
    const prior = [
      turn("assistant", "I created an image for you.", [imgAtt("gen1")]),
      turn("user", "What is this?", [imgAtt("up1")]),
    ];
    const picked = pickImageSource(
      { preferUploaded: true },
      { newPictures: [], contextPictures: [pic("up1")], priorMessages: prior },
    );
    expect(picked).toMatchObject({ sourceId: "up1" });
  });

  it("never invents a missing picture", () => {
    const prior = [turn("assistant", "Hello"), turn("user", "Hi")];
    expect(pickImageSource({}, { newPictures: [], contextPictures: [], priorMessages: prior })).toBeNull();
    expect(imageIdsOf(turn("user", "x", "not-an-array"))).toEqual([]);
    expect(imageIdsOf(turn("user", "x", [{ kind: "file", name: "a.txt" }]))).toEqual([]);
  });
});

describe("historyTurnNote", () => {
  it("tells the model what it created, with the stored prompt", () => {
    const note = historyTurnNote(
      turn("assistant", "I created an image for you.", [
        { kind: "image", imageId: "g1", name: "image.png", size: 0, language: "", prompt: "a lighthouse at sunset" },
      ]),
    );
    expect(note).toContain("You created a picture in that reply");
    expect(note).toContain('prompt: "a lighthouse at sunset"');
  });

  it("distinguishes edits and user uploads, and stays silent otherwise", () => {
    expect(historyTurnNote(turn("assistant", "I edited your image.", [imgAtt("e1")]))).toContain(
      "You edited a picture",
    );
    expect(historyTurnNote(turn("user", "What is this?", [imgAtt("u1")]))).toBe(
      "[The user attached a picture to that message.]",
    );
    expect(historyTurnNote(turn("user", "hello"))).toBe("");
  });
});
