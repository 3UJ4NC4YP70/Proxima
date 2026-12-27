/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageApiError } from "./errors";
import { buildImagePrompt, findImageStyle, IMAGE_LIMITS } from "./limits";
import {
  CLOUDFLARE_IMAGE_MODEL,
  cloudflareImageConfigured,
  cloudflareImageModel,
} from "./settings";
import { getImageProvider, resetImageProviderCache } from "./index";
import { ImageProviderError } from "./types";

const signal = () => new AbortController().signal;

describe("prompt building", () => {
  it("adds the chosen style and clamps the length", () => {
    expect(buildImagePrompt("  a red  boat ")).toBe("a red boat");
    expect(buildImagePrompt("a red boat", "photo")).toContain("photorealistic");
    expect(findImageStyle("nope")).toBeNull();
    expect(buildImagePrompt("x".repeat(5000)).length).toBe(IMAGE_LIMITS.promptMax);
  });
});

describe("Cloudflare-only engine settings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetImageProviderCache();
  });

  it("fixes the image model in code", () => {
    expect(CLOUDFLARE_IMAGE_MODEL).toBe("@cf/black-forest-labs/flux-2-klein-4b");
    expect(cloudflareImageModel()).toBe(CLOUDFLARE_IMAGE_MODEL);
  });

  it("recognizes a complete Cloudflare configuration", () => {
    expect(
      cloudflareImageConfigured({ CLOUDFLARE_ACCOUNT_ID: "account", CLOUDFLARE_API_TOKEN: "token" }),
    ).toBe(true);
    expect(cloudflareImageConfigured({ CLOUDFLARE_ACCOUNT_ID: "account" })).toBe(false);
    expect(cloudflareImageConfigured({ CLOUDFLARE_API_TOKEN: "token" })).toBe(false);
    expect(cloudflareImageConfigured({})).toBe(false);
  });

  it("always returns the Cloudflare engine, whatever IMAGE_PROVIDER says", () => {
    vi.stubEnv("IMAGE_PROVIDER", "pollinations");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account-id");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
    resetImageProviderCache();
    const provider = getImageProvider();
    expect(provider.id).toBe("cloudflare");
    expect(provider.label).toContain("flux-2-klein-4b");
    expect(provider.supportsEdit).toBe(true);
  });

  it("reports missing credentials instead of falling back to another engine", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
    resetImageProviderCache();
    expect(getImageProvider().id).toBe("cloudflare");
    expect(getImageProvider().supportsEdit).toBe(false);
    await expect(
      getImageProvider().generate({ prompt: "x", width: 64, height: 64, signal: signal() }),
    ).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("Cloudflare error messages", () => {
  it("a 404 points at the account/token pair", () => {
    expect(imageApiError(new ImageProviderError("nope", "upstream", 404))).toMatchObject({
      message: expect.stringContaining("CLOUDFLARE_ACCOUNT_ID"),
    });
  });

  it("a 401 points at the token's Workers AI permission", () => {
    expect(imageApiError(new ImageProviderError("nope", "upstream", 401))).toMatchObject({
      message: expect.stringContaining("Workers AI permission"),
    });
  });
});
