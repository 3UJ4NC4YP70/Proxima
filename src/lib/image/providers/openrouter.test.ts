/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import { createOpenRouterImageProvider } from "./openrouter";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const signal = () => new AbortController().signal;

describe("OpenRouter Images engine", () => {
  it("generates an image via the unified /images endpoint", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(Response.json({ data: [{ b64_json: PNG_BASE64 }] }));
    const provider = createOpenRouterImageProvider({ apiKey: "sk_or", fetchImpl });
    const image = await provider.generate({
      prompt: "a red apple",
      width: 1024,
      height: 1024,
      signal: signal(),
    });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/images");
    expect(init.headers).toMatchObject({ Authorization: "Bearer sk_or" });
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: "google/gemini-nano-banana-3",
      prompt: "a red apple",
    });
    expect(image.mime).toBe("image/png");
  });

  it("sends edits as input_references on the same endpoint", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(Response.json({ data: [{ b64_json: PNG_BASE64 }] }));
    const provider = createOpenRouterImageProvider({ apiKey: "sk_or", fetchImpl });
    await provider.edit!({
      prompt: "make the sky stormy",
      width: 1024,
      height: 1024,
      image: { bytes: new Uint8Array(), mime: "image/png", dataUrl: `data:image/png;base64,${PNG_BASE64}` },
      strength: 0.5,
      signal: signal(),
    });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body)).input_references).toEqual([
      { type: "image_url", image_url: { url: `data:image/png;base64,${PNG_BASE64}` } },
    ]);
  });

  it("maps upstream refusals without leaking the key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("nope", { status: 402 }));
    const provider = createOpenRouterImageProvider({ apiKey: "sk_or", fetchImpl });
    const error = await provider
      .generate({ prompt: "x", width: 1024, height: 1024, signal: signal() })
      .catch((e) => e);
    expect(error).toMatchObject({ code: "upstream", status: 402 });
    expect(error.message).not.toContain("sk_or");
  });
});
