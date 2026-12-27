/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { OpenRouter } from "@openrouter/sdk";
import { describe, expect, it, vi } from "vitest";
import { openRouterImageEditModel, openRouterImageModel } from "../settings";
import { createOpenRouterImageProvider } from "./openrouter";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const signal = () => new AbortController().signal;
const clientWith = (generate: unknown) =>
  ({ images: { generate } }) as unknown as OpenRouter;

type GenerateRequest = {
  imageGenerationRequest: {
    model?: string;
    prompt?: string;
    size?: string;
    n?: number;
    responseFormat?: string;
    stream?: boolean;
    inputReferences?: unknown;
  };
};
type GenerateOptions = {
  signal?: AbortSignal;
  retries?: { strategy: string };
};

describe("OpenRouter Images SDK engine", () => {
  it("uses the requested generation model and SDK image request shape", async () => {
    const generate = vi.fn().mockResolvedValue({ data: [{ b64Json: PNG_BASE64 }] });
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      model: "black-forest-labs/flux-3-image-klein",
      client: clientWith(generate),
    });
    const requestSignal = signal();
    const image = await provider.generate({
      prompt: "a red apple",
      width: 1024,
      height: 1024,
      signal: requestSignal,
    });

    const [request, options] = generate.mock.calls[0] as [GenerateRequest, GenerateOptions];
    expect(request.imageGenerationRequest).toMatchObject({
      model: "black-forest-labs/flux-3-image-klein",
      prompt: "a red apple",
      size: "1024x1024",
      n: 1,
      responseFormat: "url",
      stream: false,
    });
    expect(options).toMatchObject({
      signal: requestSignal,
      retries: { strategy: "none" },
    });
    expect(image.mime).toBe("image/png");
    expect(image.width).toBe(1);
    expect(image.height).toBe(1);
  });

  it("serializes the real SDK request to OpenRouter with the server key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ created: 1, data: [{ b64_json: PNG_BASE64 }] }),
    );
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      model: "black-forest-labs/flux-3-image-klein",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await provider.generate({
      prompt: "a red apple",
      width: 1024,
      height: 1024,
      signal: signal(),
    });

    const [request] = fetchMock.mock.calls[0] as [Request];
    expect(request.url).toBe("https://openrouter.ai/api/v1/images");
    expect(request.headers.get("authorization")).toBe("Bearer sk_or");
    const body = JSON.parse(await request.clone().text()) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "black-forest-labs/flux-3-image-klein",
      prompt: "a red apple",
      size: "1024x1024",
      n: 1,
      response_format: "url",
      stream: false,
    });
    expect(body).not.toHaveProperty("imageGenerationRequest");
  });

  it("uses the new generation default without changing the edit default", () => {
    expect(openRouterImageModel({})).toBe("black-forest-labs/flux-3-image-klein");
    expect(openRouterImageEditModel({})).toBe("google/gemini-nano-banana-3");
    expect(openRouterImageEditModel({ OPENROUTER_IMAGE_MODEL: "legacy-model" })).toBe("legacy-model");
    expect(
      openRouterImageEditModel({
        OPENROUTER_IMAGE_MODEL: "generation-model",
        OPENROUTER_IMAGE_EDIT_MODEL: "edit-model",
      }),
    ).toBe("edit-model");
  });

  it("downloads and validates a signed URL when the SDK returns one", async () => {
    const generate = vi.fn().mockResolvedValue({
      data: [{ url: "https://images.example.test/generated.png" }],
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(Buffer.from(PNG_BASE64, "base64"), {
        headers: { "content-type": "image/png" },
      }),
    );
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      client: clientWith(generate),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const image = await provider.generate({
      prompt: "a mountain",
      width: 1024,
      height: 1024,
      signal: signal(),
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://images.example.test/generated.png",
      expect.objectContaining({ redirect: "error", method: "GET" }),
    );
    expect(image.mime).toBe("image/png");
  });

  it("sends edits as SDK inputReferences with the separate edit model", async () => {
    const generate = vi.fn().mockResolvedValue({ data: [{ b64Json: PNG_BASE64 }] });
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      model: "generation-model",
      editModel: "edit-model",
      client: clientWith(generate),
    });
    const dataUrl = `data:image/png;base64,${PNG_BASE64}`;
    await provider.edit!({
      prompt: "make the sky stormy",
      width: 1024,
      height: 1024,
      image: { bytes: new Uint8Array(), mime: "image/png", dataUrl },
      strength: 0.5,
      signal: signal(),
    });

    const [request] = generate.mock.calls[0] as [GenerateRequest];
    expect(request.imageGenerationRequest).toMatchObject({
      model: "edit-model",
      prompt: "make the sky stormy",
      inputReferences: [{ type: "image_url", imageUrl: { url: dataUrl } }],
      responseFormat: "url",
      stream: false,
    });
  });

  it("maps upstream failures without leaking the key", async () => {
    const generate = vi.fn().mockRejectedValue(
      Object.assign(new Error("private upstream detail"), { statusCode: 402 }),
    );
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      client: clientWith(generate),
    });
    const error = await provider
      .generate({ prompt: "x", width: 1024, height: 1024, signal: signal() })
      .catch((e) => e);
    expect(error).toMatchObject({ code: "upstream", status: 402 });
    expect(error.message).not.toContain("sk_or");
    expect(error.message).not.toContain("private upstream detail");
  });

  it("rejects an unsafe signed URL instead of fetching it", async () => {
    const generate = vi.fn().mockResolvedValue({ data: [{ url: "http://127.0.0.1/private" }] });
    const fetchImpl = vi.fn();
    const provider = createOpenRouterImageProvider({
      apiKey: "sk_or",
      client: clientWith(generate),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      provider.generate({ prompt: "x", width: 1024, height: 1024, signal: signal() }),
    ).rejects.toMatchObject({ code: "bad_response" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
