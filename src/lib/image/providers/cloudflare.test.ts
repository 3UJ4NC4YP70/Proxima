// @vitest-environment node
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  cloudflareImageConfigured,
  cloudflareImageModel,
} from "../settings";
import { createCloudflareImageProvider } from "./cloudflare";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const signal = () => new AbortController().signal;
const model = "@cf/black-forest-labs/flux-2-klein-4b";

describe("Cloudflare Workers AI image engine", () => {
  it("uses FLUX.2 klein 4B with multipart generation fields", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ result: { image: PNG_BASE64 } }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "cloudflare-token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const picture = await provider.generate({
      prompt: "a red apple",
      width: 1280,
      height: 720,
      signal: signal(),
    });

    expect(picture).toMatchObject({ mime: "image/png", width: 1, height: 1 });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/account-id/ai/run/${model}`,
    );
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer cloudflare-token");
    expect(new Headers(init.headers).get("content-type")).toBeNull();
    const form = init.body as FormData;
    expect(form.get("prompt")).toBe("a red apple");
    expect(form.get("width")).toBe("1280");
    expect(form.get("height")).toBe("720");
    expect(form.get("input_image_0")).toBeNull();
  });

  it("accepts a binary image response as well as the JSON envelope", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(Buffer.from(PNG_BASE64, "base64"), {
        headers: { "content-type": "image/png" },
      }),
    );
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      provider.generate({ prompt: "a lake", width: 1024, height: 1024, signal: signal() }),
    ).resolves.toMatchObject({ mime: "image/png", width: 1, height: 1 });
  });

  it("resizes edit references below Cloudflare's 512px input limit", async () => {
    const source = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "#ff0000" },
    })
      .png()
      .toBuffer();
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ image: PNG_BASE64 }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await provider.edit!({
      prompt: "make the sky stormy",
      width: 64,
      height: 2400,
      image: {
        bytes: new Uint8Array(source),
        mime: "image/png",
        dataUrl: `data:image/png;base64,${source.toString("base64")}`,
      },
      strength: 0.5,
      signal: signal(),
    });

    const form = (fetchImpl.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    const reference = form.get("input_image_0") as Blob;
    expect(reference.type).toBe("image/png");
    const metadata = await sharp(Buffer.from(await reference.arrayBuffer())).metadata();
    expect(metadata.width!).toBeLessThan(512);
    expect(metadata.height!).toBeLessThan(512);
    expect(form.get("prompt")).toBe("make the sky stormy");
    expect(form.get("width")).toBe("256");
    expect(form.get("height")).toBe("1920");
  });

  it("reports missing credentials without making a request", async () => {
    const fetchImpl = vi.fn();
    const provider = createCloudflareImageProvider({
      accountId: "",
      apiKey: "",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      provider.generate({ prompt: "x", width: 1024, height: 1024, signal: signal() }),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(provider.supportsEdit).toBe(false);
  });

  it("clamps output dimensions to the model's supported range", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ result: { image: PNG_BASE64 } }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await provider.generate({ prompt: "small output", width: 1, height: 2400, signal: signal() });
    const form = (fetchImpl.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(form.get("width")).toBe("256");
    expect(form.get("height")).toBe("1920");
  });

  it("snaps output dimensions to multiples of 16 (phone-photo sizes FLUX rejects unaligned)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ result: { image: PNG_BASE64 } }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await provider.generate({ prompt: "x", width: 591, height: 1279, signal: signal() });
    const form = (fetchImpl.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(form.get("width")).toBe("592");
    expect(form.get("height")).toBe("1280");
  });

  it("snaps edit reference dimensions to multiples of 16 as well", async () => {
    const source = await sharp({
      create: { width: 591, height: 1279, channels: 3, background: "#00ff00" },
    })
      .png()
      .toBuffer();
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ image: PNG_BASE64 }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "token",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await provider.edit!({
      prompt: "convert into ghibli",
      width: 591,
      height: 1279,
      image: {
        bytes: new Uint8Array(source),
        mime: "image/png",
        dataUrl: `data:image/png;base64,${source.toString("base64")}`,
      },
      strength: 0.75,
      signal: signal(),
    });

    const form = (fetchImpl.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(form.get("width")).toBe("592");
    expect(form.get("height")).toBe("1280");
    const reference = form.get("input_image_0") as Blob;
    const metadata = await sharp(Buffer.from(await reference.arrayBuffer())).metadata();
    expect(metadata.width! % 16).toBe(0);
    expect(metadata.height! % 16).toBe(0);
    expect(metadata.width!).toBeLessThan(512);
    expect(metadata.height!).toBeLessThan(512);
  });

  it("maps upstream failures without exposing the token or response body", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("private upstream detail", { status: 401 }));
    const provider = createCloudflareImageProvider({
      accountId: "account-id",
      apiKey: "cloudflare-secret",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const error = await provider
      .generate({ prompt: "x", width: 1024, height: 1024, signal: signal() })
      .catch((value) => value);
    expect(error).toMatchObject({ code: "upstream", status: 401 });
    expect(error.message).not.toContain("cloudflare-secret");
    expect(error.message).not.toContain("private upstream detail");
  });

  it("always uses the fixed code model and recognizes a complete configuration", () => {
    expect(cloudflareImageModel()).toBe(model);
    expect(
      cloudflareImageConfigured({
        CLOUDFLARE_ACCOUNT_ID: "account-id",
        CLOUDFLARE_API_TOKEN: "token",
      }),
    ).toBe(true);
    expect(cloudflareImageConfigured({ CLOUDFLARE_ACCOUNT_ID: "account-id" })).toBe(false);
  });
});
