/* eslint-disable @typescript-eslint/no-explicit-any */
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createCosmosImageProvider } from "./cosmos";
import { ImageProviderError } from "../types";

const signal = () => new AbortController().signal;

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
// Minimal ftyp MP4 header — enough for the provider's container check.
const MP4_BASE64 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]).toString("base64");

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("Cosmos3 Nano provider", () => {
  it("uses text2image and returns the JPEG from b64_image", async () => {
    const doFetch = vi.fn().mockResolvedValue(jsonResponse({ b64_image: PNG_BASE64 }));
    const provider = createCosmosImageProvider({ apiKey: "test-key", fetchImpl: doFetch as any });
    const result = await provider.generate({
      prompt: "a red kite",
      width: 1024,
      height: 1024,
      signal: signal(),
    });

    expect(doFetch).toHaveBeenCalledTimes(1);
    const [url, init] = doFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano");
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-key" });
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model_mode: "text2image", prompt: "a red kite", resolution: "720_1_1" });
    expect(body).not.toHaveProperty("seed");
    expect(body).not.toHaveProperty("messages");
    expect(result.mime).toBe("image/png");
  });

  it("uses text2video and returns the MP4 from b64_video", async () => {
    const doFetch = vi.fn().mockResolvedValue(jsonResponse({ b64_video: MP4_BASE64 }));
    const provider = createCosmosImageProvider({ apiKey: "test-key", fetchImpl: doFetch as any });
    const result = await provider.generateVideo({ prompt: "a boat drifting", signal: signal() });

    const body = JSON.parse((doFetch.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({
      model_mode: "text2video",
      prompt: "a boat drifting",
      resolution: "480_16_9",
      num_frames: 25,
    });
    expect(result.mime).toBe("video/mp4");
    expect(result.width).toBe(832);
    expect(result.height).toBe(480);
  });

  it("uses image2video with input_reference when editing a picture", async () => {
    const doFetch = vi.fn().mockResolvedValue(jsonResponse({ b64_video: MP4_BASE64 }));
    const provider = createCosmosImageProvider({ apiKey: "test-key", fetchImpl: doFetch as any });
    const dataUrl = `data:image/png;base64,${PNG_BASE64}`;
    await provider.edit!({
      prompt: "make it rain",
      width: 1280,
      height: 720,
      image: { bytes: Uint8Array.from(Buffer.from(PNG_BASE64, "base64")), mime: "image/png", dataUrl },
      strength: 0.5,
      signal: signal(),
    });

    const body = JSON.parse((doFetch.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.model_mode).toBe("image2video");
    expect(body.input_reference).toBe(dataUrl);
    expect(body.resolution).toBe("480_16_9");
  });

  it("surfaces an unprovisioned endpoint as a clear 404 error", async () => {
    const doFetch = vi.fn().mockResolvedValue(new Response("404 page not found", { status: 404 }));
    const provider = createCosmosImageProvider({ apiKey: "test-key", fetchImpl: doFetch as any });
    await expect(provider.generateVideo({ prompt: "a boat", signal: signal() })).rejects.toMatchObject({
      code: "upstream",
      status: 404,
    } satisfies Partial<ImageProviderError>);
  });

  it("rejects invalid media with edit_input", async () => {
    const doFetch = vi.fn().mockResolvedValue(jsonResponse({ detail: "blocked" }, 422));
    const provider = createCosmosImageProvider({ apiKey: "test-key", fetchImpl: doFetch as any });
    await expect(provider.generateVideo({ prompt: "a boat", signal: signal() })).rejects.toMatchObject({
      code: "edit_input",
      status: 422,
    } satisfies Partial<ImageProviderError>);
  });
});
