/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { detectImageIntent, type ImageIntentContext } from "./image-intent";

const NOCTX: ImageIntentContext = { hasUsableImage: false, lastTurnWasImage: false };
const IMGCTX: ImageIntentContext = { hasUsableImage: true, lastTurnWasImage: false };
const GENCTX: ImageIntentContext = { hasUsableImage: true, lastTurnWasImage: true };

describe("detectImageIntent — edits", () => {
  it("turns a referenced picture into a style (the Ghibli case)", () => {
    const intent = detectImageIntent("Turn that picture into Ghibli art.", IMGCTX);
    expect(intent).toMatchObject({ kind: "edit", strength: 0.75, styleId: "anime" });
  });

  it("handles can-you phrasing and ordinal references", () => {
    const intent = detectImageIntent("Can you turn the second picture into a cartoon?", IMGCTX);
    expect(intent).toMatchObject({ kind: "edit", reference: { ordinal: 1 } });
  });

  it("removes backgrounds and edits explicitly-named pictures", () => {
    expect(detectImageIntent("Remove the background please", IMGCTX)).toMatchObject({ kind: "edit", strength: 0.7 });
    expect(detectImageIntent("Edit this photo: make the sky stormy", IMGCTX)).toMatchObject({ kind: "edit" });
  });

  it("follows up on the last image with tweaks and variations", () => {
    expect(detectImageIntent("Make it darker", GENCTX)).toMatchObject({ kind: "edit", strength: 0.4 });
    expect(detectImageIntent("Make another version", GENCTX)).toMatchObject({ kind: "edit", strength: 0.6 });
    expect(detectImageIntent("Use the previous image and make it brighter", GENCTX)).toMatchObject({
      kind: "edit",
      reference: { preferGenerated: true },
    });
  });

  it("treats generate-from-uploaded phrasing as an edit of the upload, never a fresh generation", () => {
    expect(detectImageIntent("Generate an image using the recently uploaded image", IMGCTX)).toMatchObject({
      kind: "edit",
      reference: { preferUploaded: true },
    });
    expect(detectImageIntent("Use the uploaded photo and turn it into a painting", IMGCTX)).toMatchObject({
      kind: "edit",
    });
    expect(detectImageIntent("make a new version of the uploaded image", IMGCTX)).toMatchObject({ kind: "edit" });
    expect(detectImageIntent("generate a castle based on the attached photo", IMGCTX)).toMatchObject({ kind: "edit" });
  });

  it("does not treat bare tweaks as edits without any image context", () => {
    expect(detectImageIntent("Make it darker", NOCTX)).toBeNull();
    expect(detectImageIntent("Make another version", NOCTX)).toBeNull();
  });
});

describe("detectImageIntent — generation", () => {
  it("draws from imperative verbs, with subject extracted", () => {
    const intent = detectImageIntent("draw a lighthouse at sunset", NOCTX);
    expect(intent).toMatchObject({ kind: "generate", sizeId: "square" });
    if (intent?.kind === "generate") expect(intent.subject).toContain("lighthouse");
  });

  it("generates from image-of phrasing and wants", () => {
    const car = detectImageIntent("Generate an image of a red sports car", NOCTX);
    expect(car?.kind).toBe("generate");
    if (car?.kind === "generate") expect(car.subject).toContain("red sports car");

    const portrait = detectImageIntent("I want a portrait picture of a mountaineer", NOCTX);
    expect(portrait).toMatchObject({ kind: "generate", sizeId: "portrait" });

    const logo = detectImageIntent("make a logo for my bakery", NOCTX);
    expect(logo?.kind).toBe("generate");
    if (logo?.kind === "generate") expect(logo.subject).toContain("logo");
  });
});

describe("detectImageIntent — never routes these", () => {
  it("describing and asking about pictures stays conversational/vision", () => {
    expect(detectImageIntent("What is this?", IMGCTX)).toBeNull();
    expect(detectImageIntent("Describe this photo in detail", IMGCTX)).toBeNull();
    expect(detectImageIntent("How do I turn a photo into anime in Photoshop?", IMGCTX)).toBeNull();
    expect(detectImageIntent("explain how to generate images with python", NOCTX)).toBeNull();
  });

  it("coding requests never become picture requests", () => {
    expect(detectImageIntent("build an image gallery app", NOCTX)).toBeNull();
    expect(detectImageIntent("generate a dashboard for sales", NOCTX)).toBeNull();
    expect(detectImageIntent("turn this app into a dark mode version", NOCTX)).toBeNull();
    expect(detectImageIntent("fix this bug in my code", NOCTX)).toBeNull();
    expect(detectImageIntent("draw a diagram of the app architecture", NOCTX)).toBeNull();
    expect(detectImageIntent("Now write the code for it", GENCTX)).toBeNull();
    expect(detectImageIntent("Change its name to WeatherPi", GENCTX)).toBeNull();
  });

  it("code payloads and empty messages are ignored", () => {
    expect(detectImageIntent("```js\nconst x = 1;\n```\ndraw a cat", NOCTX)).toBeNull();
    expect(detectImageIntent("   ", IMGCTX)).toBeNull();
  });
});
