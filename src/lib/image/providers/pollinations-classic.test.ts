/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import { createPollinationsClassicProvider } from "./pollinations-classic";

const PNG_BYTES = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

describe("Pollinations Classic engine", () => {
  it("generates a keyless JPEG from the Classic prompt URL", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(PNG_BYTES, { status: 200 }));
    const provider = createPollinationsClassicProvider({ fetchImpl });
    const image = await provider.generate({
      prompt: "a red apple",
      width: 1024,
      height: 1024,
      signal: new AbortController().signal,
    });
    const [url, init] = fetchImpl.mock.calls[0] as [URL, RequestInit];
    expect(url.hostname).toBe("image.pollinations.ai");
    expect(url.pathname).toContain("a%20red%20apple");
    expect(url.searchParams.get("width")).toBe("768");
    expect(init.headers).toBeUndefined();
    expect(image.mime).toBe("image/png");
    expect(provider.supportsEdit).toBe(false);
  });

  it("reports the free-tier 402 wait window", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(Response.json({ code: "FREE_LIMIT" }, { status: 402 }));
    const provider = createPollinationsClassicProvider({ fetchImpl });
    await expect(
      provider.generate({
        prompt: "a red apple",
        width: 1024,
        height: 1024,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ code: "upstream", status: 402 });
  });
});
