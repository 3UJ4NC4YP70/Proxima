/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { beforeEach, describe, expect, it, vi } from "vitest";

const { txt2img, shrinkImageFile } = vi.hoisted(() => ({
  txt2img: vi.fn(),
  shrinkImageFile: vi.fn(),
}));

vi.mock("@heyputer/puter.js", () => ({ puter: { ai: { txt2img } } }));
vi.mock("@/lib/chat/client/images", () => ({ shrinkImageFile }));

import { generateWithPuter, puterImageErrorMessage } from "./puter";

const sourceBlob = new Blob(["source"], { type: "image/png" });
const shrunk = {
  dataUrl: "data:image/webp;base64,d2VicA==",
  width: 640,
  height: 480,
  bytes: 5,
};

function returnedImage(src: string): HTMLImageElement {
  return {
    src,
    complete: true,
    naturalWidth: 1024,
    naturalHeight: 768,
    width: 1024,
    height: 768,
  } as HTMLImageElement;
}

describe("generateWithPuter", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    txt2img.mockReset();
    shrinkImageFile.mockReset().mockResolvedValue(shrunk);
  });

  it("passes generation options to Puter and saves the returned data URI", async () => {
    txt2img.mockResolvedValue(returnedImage("data:image/png;base64,cG5n"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, blob: async () => sourceBlob }),
    );

    await expect(
      generateWithPuter({ prompt: "  a red boat  ", width: 1024, height: 768 }),
    ).resolves.toEqual(shrunk);
    expect(txt2img).toHaveBeenCalledWith({
      prompt: "a red boat",
      width: 1024,
      height: 768,
    });
    expect(shrinkImageFile).toHaveBeenCalledWith(sourceBlob, "webp");
  });

  it("passes an edit Blob and uses a canvas when hosted bytes are not CORS-readable", async () => {
    const inputImage = new Blob(["edit"], { type: "image/jpeg" });
    txt2img.mockResolvedValue(returnedImage("https://puter.example/temporary.png"));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("CORS")));
    const context = { drawImage: vi.fn() };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue(context),
      toBlob: vi.fn((callback: BlobCallback) => callback(sourceBlob)),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLCanvasElement);

    await generateWithPuter({
      prompt: "make it snowy",
      width: 1024,
      height: 1024,
      inputImage,
      strength: 0.55,
    });
    expect(txt2img).toHaveBeenCalledWith({
      prompt: "make it snowy",
      width: 1024,
      height: 1024,
      input_image: inputImage,
      input_image_mime_type: "image/jpeg",
      strength: 0.55,
    });
    expect(context.drawImage).toHaveBeenCalled();
    expect(canvas.toBlob).toHaveBeenCalled();
  });

  it("rejects an already-cancelled request without calling Puter", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("Request was cancelled", "AbortError"));
    await expect(
      generateWithPuter({ prompt: "a boat", width: 1024, height: 1024, signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(txt2img).not.toHaveBeenCalled();
  });
});

describe("puterImageErrorMessage", () => {
  it("explains balance and prompt failures without exposing an upstream response", () => {
    expect(puterImageErrorMessage({ errorCode: "insufficient_funds" })).toMatch(/balance/i);
    expect(puterImageErrorMessage({ code: "prompt_required" })).toMatch(/describe/i);
    expect(puterImageErrorMessage(new Error("private upstream details"))).not.toContain(
      "private upstream details",
    );
  });
});
