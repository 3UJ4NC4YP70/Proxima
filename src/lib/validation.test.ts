/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { chatImageRequestSchema } from "./validation";
import { IMAGE_LIMITS } from "./image/limits";
import { LIMITS } from "./limits";
import { chatRequestSchema, historyMessageSchema, projectZipUploadSchema } from "./validation";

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
    const ids = Array.from({ length: IMAGE_LIMITS.perMessage + 1 }, (_, index) =>
      `cm000000000000000000000${String(index).padStart(2, "0")}`,
    );
    expect(
      chatImageRequestSchema.safeParse({
        prompt: "make it snowy",
        images: ids.map((id) => ({ id })),
      }).success,
    ).toBe(false);
  });

  it("counts distinct references instead of duplicates", () => {
    const ids = Array.from({ length: 4 }, (_, index) => `cm0000000000000000000000${index}`);
    const parsed = chatImageRequestSchema.safeParse({
      prompt: "make it snowy",
      mode: "edit",
      sourceImageId: ids[0],
      images: [...ids, ids[0]].map((id) => ({ id })),
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.images).toHaveLength(4);
  });

  it("rejects more distinct pictures than the per-message limit", () => {
    const ids = Array.from({ length: IMAGE_LIMITS.perMessage + 1 }, (_, index) =>
      `cm000000000000000000000${String(index).padStart(2, "0")}`,
    );
    const parsed = chatImageRequestSchema.safeParse({
      prompt: "make it snowy",
      sourceImageId: ids[0],
      images: ids.map((id) => ({ id })),
    });
    expect(parsed.success).toBe(false);
  });
});


describe("project zip validation", () => {
  it("accepts a zip upload payload and the chat flag", () => {
    expect(projectZipUploadSchema.safeParse({ name: "app.zip", dataBase64: "aGVsbG8td29ybGQtdGVzdA==" }).success).toBe(true);
    const parsed = chatRequestSchema.safeParse({
      message: "fix the bug",
      agentMode: true,
      projectZip: { name: "app.zip", fileCount: 12 },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.projectZip).toEqual({ name: "app.zip", fileCount: 12 });
  });

  it("rejects oversized uploads and malformed flags", () => {
    expect(
      projectZipUploadSchema.safeParse({ name: "app.zip", dataBase64: "a".repeat(8_100_001) }).success,
    ).toBe(false);
    expect(chatRequestSchema.safeParse({ message: "hi", projectZip: { name: "app.zip", fileCount: -1 } }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: "hi", projectZip: { name: "app.zip" } }).success).toBe(false);
  });
});
