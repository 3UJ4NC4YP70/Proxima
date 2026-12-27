/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import type { Content, GenerateContentParameters, GenerateContentResponse } from "@google/genai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiDelta, AiProvider, AiRequest } from "../types";
import { resetAiProviderCache } from "../index";
import {
  createGeminiVisionReader,
  resolveGeminiVisionSettings,
  withGeminiVision,
  type GeminiVisionClient,
} from "./gemini";

const image = {
  dataUrl: "data:image/png;base64,AAAA",
  mime: "image/png",
  width: 1,
  height: 1,
};
const request: AiRequest = {
  message: "What does this picture show?",
  sessionId: "vision-test",
  signal: new AbortController().signal,
};

const collect = async (iterable: AsyncIterable<AiDelta>) => {
  const result: AiDelta[] = [];
  for await (const delta of iterable) result.push(delta);
  return result;
};

afterEach(() => {
  resetAiProviderCache();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Gemini vision settings", () => {
  it("uses the documented model default and key alias", () => {
    expect(resolveGeminiVisionSettings({})).toEqual({
      apiKey: "",
      model: "gemini-3.1-flash-lite",
    });
    expect(
      resolveGeminiVisionSettings({
        GEMINI_API_KEY: `GEMINI_API_KEY="gemini-test"`,
        GOOGLE_API_KEY: "google-test",
        GEMINI_VISION_MODEL: "gemini-custom",
      }),
    ).toEqual({ apiKey: "google-test", model: "gemini-custom" });
  });
});

describe("Gemini vision reader", () => {
  it("sends base64 images to the official SDK and returns a description", async () => {
    let sent: GenerateContentParameters | undefined;
    const client: GeminiVisionClient = {
      models: {
        generateContent: vi.fn(async (params: GenerateContentParameters) => {
          sent = params;
          return { text: "Visible text: 42" } as unknown as GenerateContentResponse;
        }),
      },
    };
    const reader = createGeminiVisionReader({
      client,
      settings: { apiKey: "gemini-test", model: "gemini-test-model" },
    });

    await expect(
      reader({ images: [image], question: "Read this", signal: request.signal }),
    ).resolves.toBe("Visible text: 42");
    expect(sent?.model).toBe("gemini-test-model");
    expect(sent?.config?.maxOutputTokens).toBe(2048);
    expect(sent?.config?.thinkingConfig).toEqual({
      includeThoughts: false,
      thinkingBudget: 0,
    });
    const contents = sent?.contents as Content[];
    expect(contents[0]?.role).toBe("user");
    expect(contents[0]?.parts?.[1]).toMatchObject({
      inlineData: { mimeType: "image/png", data: "AAAA" },
    });
  });

  it("uses Google's API endpoint and authorization header", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        candidates: [
          {
            content: { role: "model", parts: [{ text: "OK" }] },
            finishReason: "STOP",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const reader = createGeminiVisionReader({
      settings: { apiKey: "gemini-test-key", model: "gemini-test-model" },
    });

    await expect(
      reader({ images: [], question: "Say ok", signal: request.signal }),
    ).resolves.toBe("OK");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [input, init] = fetchMock.mock.calls[0] as unknown as [
      RequestInfo | URL,
      RequestInit | undefined,
    ];
    const url = input instanceof Request ? input.url : String(input);
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).toContain("gemini-test-model:generateContent");
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    expect(headers.get("x-goog-api-key")).toBe("gemini-test-key");
    expect(String(init?.body ?? "")).not.toContain("gemini-test-key");
  });

  it("reports missing keys and vision outages without exposing the key", async () => {
    const missing = createGeminiVisionReader({
      settings: { apiKey: "", model: "gemini-test-model" },
    });
    await expect(
      missing({ images: [image], question: "Read", signal: request.signal }),
    ).rejects.toMatchObject({ code: "unavailable" });

    const client: GeminiVisionClient = {
      models: {
        generateContent: vi.fn(async () => {
          throw Object.assign(new Error("private upstream detail"), { status: 503 });
        }),
      },
    };
    const reader = createGeminiVisionReader({
      client,
      settings: { apiKey: "gemini-secret", model: "gemini-test-model" },
    });
    await expect(
      reader({ images: [image], question: "Read", signal: request.signal }),
    ).rejects.toMatchObject({ code: "vision_unavailable", status: 503 });
  });
});

describe("withGeminiVision", () => {
  it("describes pictures before the main engine and removes image bytes", async () => {
    let received: AiRequest | undefined;
    const primary: AiProvider = {
      id: "nvidia",
      label: "NVIDIA",
      stream: async function* (input: AiRequest) {
        received = input;
        yield { type: "text", text: "Main engine answer" };
      },
    };
    const describeImages = vi.fn(async () => "A screenshot showing 42");
    const provider = withGeminiVision(primary, { describeImages });

    const deltas = await collect(
      provider.stream!({ ...request, images: [image] }),
    );
    expect(deltas).toEqual([{ type: "text", text: "Main engine answer" }]);
    expect(describeImages).toHaveBeenCalledOnce();
    expect(received?.images).toEqual([]);
    expect(received?.message).toContain("A screenshot showing 42");
    expect(received?.message).toContain("observation only");
  });

  it("does not call Gemini for text-only requests", async () => {
    const describeImages = vi.fn();
    const primary: AiProvider = {
      id: "nvidia",
      label: "NVIDIA",
      stream: async function* () {
        yield { type: "text", text: "Text answer" };
      },
    };
    const provider = withGeminiVision(primary, { describeImages });
    await collect(provider.stream!(request));
    expect(describeImages).not.toHaveBeenCalled();
  });

  it("supports providers that return a complete answer", async () => {
    let received: AiRequest | undefined;
    const primary: AiProvider = {
      id: "nvidia",
      label: "NVIDIA",
      complete: async (input: AiRequest) => {
        received = input;
        return "Complete answer";
      },
    };
    const provider = withGeminiVision(primary, {
      describeImages: async () => "A picture of a cat",
    });
    await expect(
      provider.complete!({ ...request, images: [image] }),
    ).resolves.toBe("Complete answer");
    expect(received?.images).toEqual([]);
    expect(received?.message).toContain("A picture of a cat");
  });
});

describe("Proxima provider integration", () => {
  it("uses Gemini for pictures while NVIDIA remains the answering engine", async () => {
    vi.stubEnv("AI_PROVIDER", "nvidia");
    vi.stubEnv("NVIDIA_API_KEY", "nvapi-test");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
    vi.stubEnv("GOOGLE_API_KEY", "");
    const { getAiProvider } = await import("../index");
    const calls: { url: string; body: unknown }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes("generativelanguage.googleapis.com")) {
        return Response.json({
          candidates: [
            { content: { role: "model", parts: [{ text: "A screenshot showing 42" }] } },
          ],
        });
      }
      if (url.includes("integrate.api.nvidia.com")) {
        const first = JSON.stringify({
          choices: [{ delta: { content: "Main engine answer" }, finish_reason: null }],
        });
        const last = JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] });
        return new Response(`data: ${first}\n\ndata: ${last}\n\ndata: [DONE]\n\n`, {
          headers: { "content-type": "text/event-stream" },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    resetAiProviderCache();

    const provider = getAiProvider();
    const deltas = await collect(provider.stream!({ ...request, images: [image] }));
    expect(deltas.map((delta) => delta.text).join("")).toBe("Main engine answer");
    expect(provider.id).toBe("nvidia");
    expect(calls).toHaveLength(2);
    const googleBody = calls.find((call) => call.url.includes("generativelanguage"))?.body as {
      contents: Content[];
    };
    expect(googleBody.contents[0]?.parts?.[1]).toMatchObject({
      inlineData: { mimeType: "image/png", data: "AAAA" },
    });
    const nvidiaBody = calls.find((call) => call.url.includes("integrate.api.nvidia"))?.body as {
      messages: { content: unknown }[];
    };
    expect(JSON.stringify(nvidiaBody.messages)).toContain("A screenshot showing 42");
    expect(JSON.stringify(nvidiaBody.messages)).not.toContain("image_url");
  });
});
