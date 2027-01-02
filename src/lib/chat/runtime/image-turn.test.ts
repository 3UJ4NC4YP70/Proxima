/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import type { AttachmentMeta } from "@/lib/chat/types";
import type { ChatImage } from "@/lib/image/store";
import { ImageProviderError, type ImageProvider } from "@/lib/image/types";
import { runImageTurn, type ImageTurnDeps } from "./image-turn";

type Sent = [string, unknown];

const source: ChatImage = {
  id: "src1",
  mime: "image/png",
  width: 800,
  height: 600,
  bytes: new Uint8Array([9, 9]),
  dataUrl: "data:image/png;base64,CQk=",
};

function deps(overrides: Partial<ImageTurnDeps> = {}): { deps: ImageTurnDeps; sent: Sent[] } {
  const sent: Sent[] = [];
  const provider: ImageProvider = {
    id: "fake",
    label: "Fake",
    supportsEdit: true,
    generate: async () => ({ bytes: new Uint8Array([1]), mime: "image/png", width: 1024, height: 1024 }),
    edit: async () => ({ bytes: new Uint8Array([2]), mime: "image/png", width: 800, height: 600 }),
  };
  const full: ImageTurnDeps = {
    task: { kind: "generate", subject: "a lighthouse", width: 1024, height: 1024 },
    userId: "u1",
    conversationId: "c1",
    send: (event, data) => sent.push([event, data]),
    provider,
    saveImage: async (args) => ({ id: "img1", mime: args.mime, width: args.width, height: args.height }),
    attach: (img): AttachmentMeta => ({
      kind: "image",
      name: "image.png",
      size: 0,
      language: "",
      url: `/api/images/${img.id}`,
      imageId: img.id,
      width: img.width,
      height: img.height,
    }),
    signal: new AbortController().signal,
    ...overrides,
  };
  return { deps: full, sent };
}

describe("runImageTurn", () => {
  it("generates, saves, streams the image event, then the caption", async () => {
    const generate = vi.fn(async () => ({ bytes: new Uint8Array([1]), mime: "image/png", width: 1024, height: 1024 }));
    const { deps: d, sent } = deps({
      provider: { id: "fake", label: "Fake", supportsEdit: true, generate } as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(sent.map(([e]) => e)).toEqual(["status", "image", "token"]);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ prompt: expect.stringContaining("lighthouse") }));
    expect(outcome).toMatchObject({ errorSent: false, text: "I created an image for you." });
    if (!outcome.errorSent) expect(outcome.attachments?.[0].imageId).toBe("img1");
  });

  it("edits the resolved source image with its bytes and strength", async () => {
    const edit = vi.fn(async () => ({ bytes: new Uint8Array([2]), mime: "image/png", width: 800, height: 600 }));
    const saveImage = vi.fn(async (args: { parentId?: string | null }) => ({
      id: "img2",
      mime: "image/png",
      width: 800,
      height: 600,
      parentId: args.parentId,
    }));
    const { deps: d, sent } = deps({
      task: { kind: "edit", instruction: "Turn that picture into Ghibli art.", styleId: "anime", strength: 0.75, source },
      provider: { id: "fake", label: "Fake", supportsEdit: true, edit } as unknown as ImageProvider,
      saveImage: saveImage as never,
    });
    const outcome = await runImageTurn(d);
    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 800,
        height: 600,
        strength: 0.75,
        image: expect.objectContaining({ dataUrl: source.dataUrl, mime: "image/png" }),
      }),
    );
    expect(saveImage).toHaveBeenCalledWith(expect.objectContaining({ parentId: "src1", source: "edited" }));
    expect(outcome).toMatchObject({ errorSent: false, text: "I edited your image." });
    expect(sent.map(([e]) => e)).toEqual(["status", "image", "token"]);
  });

  it("reports an honest, specific error when the provider is unavailable", async () => {
    const { deps: d, sent } = deps({
      provider: {
        id: "fake",
        label: "Fake",
        supportsEdit: true,
        generate: async () => {
          throw new ImageProviderError("Cloudflare Workers AI is not configured", "unavailable");
        },
      } as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(outcome).toEqual({ errorSent: true });
    const errorEvent = sent.find(([e]) => e === "error");
    expect(errorEvent?.[1]).toMatchObject({
      code: "image_unavailable",
      message: expect.stringContaining("CLOUDFLARE_ACCOUNT_ID"),
    });
    expect(sent.some(([e]) => e === "image")).toBe(false); // never a fake result
  });

  it("answers honestly without calling the provider when no source exists", async () => {
    const generate = vi.fn();
    const { deps: d, sent } = deps({
      task: { kind: "missing-source", instruction: "Turn that picture into Ghibli art." },
      provider: { id: "fake", label: "Fake", supportsEdit: true, generate } as unknown as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(generate).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ errorSent: false, attachments: null });
    expect(sent).toEqual([["token", { text: expect.stringContaining("attach it again") }]]);
  });

  it("sends the engine a cleaned instruction, not chatbot phrasing", async () => {
    let sentPrompt = "";
    const edit = vi.fn(async (req: { prompt: string }) => {
      sentPrompt = req.prompt;
      return { bytes: new Uint8Array([2]), mime: "image/png", width: 800, height: 600 };
    });
    const { deps: d } = deps({
      task: { kind: "edit", instruction: "Can you convert that image into gibli?", strength: 0.75, source },
      provider: { id: "fake", label: "Fake", supportsEdit: true, edit } as unknown as ImageProvider,
    });
    await runImageTurn(d);
    expect(sentPrompt).toContain("Convert that image into gibli");
    expect(sentPrompt).not.toContain("Can you");
    expect(sentPrompt).not.toContain("?");
  });

  it("retries once on transient 5xx, then succeeds", async () => {
    let n = 0;
    const generate = vi.fn(async () => {
      n += 1;
      if (n === 1) throw new ImageProviderError("Cloudflare responded with HTTP 503", "upstream", 503);
      return { bytes: new Uint8Array([1]), mime: "image/png", width: 1024, height: 1024 };
    });
    const { deps: d } = deps({
      provider: { id: "fake", label: "Fake", supportsEdit: true, generate } as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(outcome.errorSent).toBe(false);
  });

  it("does not retry deterministic 400s and names the HTTP status", async () => {
    const generate = vi.fn(async () => {
      throw new ImageProviderError("Cloudflare responded with HTTP 400", "upstream", 400);
    });
    const { deps: d, sent } = deps({
      provider: { id: "fake", label: "Fake", supportsEdit: true, generate } as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ errorSent: true });
    expect(sent.find(([e]) => e === "error")?.[1]).toMatchObject({
      code: "image_upstream",
      message: expect.stringContaining("HTTP 400"),
    });
  });

  it("refuses duplicate concurrent generation in the same chat", async () => {
    let release!: (v: { bytes: Uint8Array; mime: string; width: number; height: number }) => void;
    const pending = new Promise<{ bytes: Uint8Array; mime: string; width: number; height: number }>((resolve) => {
      release = resolve;
    });
    const provider = {
      id: "fake",
      label: "Fake",
      supportsEdit: true,
      generate: () => pending,
    } as unknown as ImageProvider;
    const first = deps({ provider });
    const second = deps({ provider });
    const p1 = runImageTurn(first.deps);
    const outcome2 = await runImageTurn(second.deps);
    expect(outcome2).toEqual({ errorSent: true });
    expect(second.sent).toContainEqual(["error", expect.objectContaining({ code: "image_busy" })]);
    release({ bytes: new Uint8Array([1]), mime: "image/png", width: 1024, height: 1024 });
    const outcome1 = await p1;
    expect(outcome1.errorSent).toBe(false);
  });

  it("labels offline placeholder results honestly", async () => {
    const { deps: d, sent } = deps({
      provider: {
        id: "fake",
        label: "Fake",
        supportsEdit: true,
        generate: async () => ({ bytes: new Uint8Array([1]), mime: "image/svg+xml", width: 512, height: 512 }),
      } as ImageProvider,
    });
    const outcome = await runImageTurn(d);
    expect(outcome).toMatchObject({ errorSent: false, text: expect.stringContaining("offline preview") });
    expect(sent.some(([e]) => e === "token")).toBe(true);
  });
});
