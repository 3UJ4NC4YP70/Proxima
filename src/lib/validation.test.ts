/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { chatImageRequestSchema, imageImportSchema } from "./validation";
import { LIMITS } from "./limits";
import { chatRequestSchema, historyMessageSchema } from "./validation";

describe("chat request validation", () => {
  it("trims long earlier replies instead of rejecting the whole message", () => {
    const parsed = chatRequestSchema.safeParse({
      message: "What next?",
      history: [{ role: "assistant", content: "x".repeat(20_000) }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.history?.[0]?.content).toHaveLength(LIMITS.historyMessageMax);
  });

  it("still rejects an empty history message with a readable error", () => {
    const parsed = historyMessageSchema.safeParse({ role: "assistant", content: "   " });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toBe("A history message can't be empty.");
  });

  it("keeps the friendly message limit for a new message", () => {
    const parsed = chatRequestSchema.safeParse({ message: "x".repeat(LIMITS.messageMax + 1) });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe(
        `Message must be ${LIMITS.messageMax} characters or fewer.`,
      );
    }
  });

  it("accepts a thinking effort and rejects an unknown one", () => {
    const ok = chatRequestSchema.safeParse({ message: "hi", effort: "high" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.effort).toBe("high");

    const bad = chatRequestSchema.safeParse({ message: "hi", effort: "maximum" });
    expect(bad.success).toBe(false);
  });
});

describe("chat image request validation", () => {
  it("accepts the compact { id } references sent by chat", () => {
    const id = "cm00000000000000000000000";
    const parsed = chatImageRequestSchema.safeParse({
      prompt: "make it snowy",
      mode: "edit",
      sourceImageId: id,
      images: [{ id }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.images).toEqual([{ id }]);
  });

  it("requires a source for edits and enforces the distinct attachment limit", () => {
    expect(chatImageRequestSchema.safeParse({ prompt: "make it snowy", mode: "edit" }).success).toBe(
      false,
    );
    const ids = Array.from({ length: 5 }, (_, index) => `cm0000000000000000000000${index}`);
    expect(
      chatImageRequestSchema.safeParse({
        prompt: "make it snowy",
        images: ids.map((id) => ({ id })),
      }).success,
    ).toBe(false);
  });

  it("counts distinct references instead of duplicates or the browser result", () => {
    const ids = Array.from({ length: 4 }, (_, index) => `cm0000000000000000000000${index}`);
    const parsed = chatImageRequestSchema.safeParse({
      prompt: "make it snowy",
      mode: "edit",
      sourceImageId: ids[0],
      images: [...ids, ids[0]].map((id) => ({ id })),
      dataUrl: "data:image/png;base64,AA==",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.images).toHaveLength(4);
  });

  it("rejects a fifth distinct picture even when a browser result is present", () => {
    const ids = Array.from({ length: 5 }, (_, index) => `cm0000000000000000000000${index}`);
    const parsed = chatImageRequestSchema.safeParse({
      prompt: "make it snowy",
      sourceImageId: ids[0],
      images: ids.map((id) => ({ id })),
      dataUrl: "data:image/png;base64,AA==",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("image import validation", () => {
  it("requires an edit parent and rejects a parent on a generated import", () => {
    const id = "cm00000000000000000000000";
    const dataUrl = "data:image/png;base64,AA==";
    expect(
      imageImportSchema.safeParse({ dataUrl, source: "edited", parentId: id }).success,
    ).toBe(true);
    expect(imageImportSchema.safeParse({ dataUrl, source: "edited" }).success).toBe(false);
    expect(
      imageImportSchema.safeParse({ dataUrl, source: "generated", parentId: id }).success,
    ).toBe(false);
  });
});
