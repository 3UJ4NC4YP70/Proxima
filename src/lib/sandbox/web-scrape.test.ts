// @vitest-environment node
import { lookup } from "node:dns/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAndScrapeUrl } from "./web-scrape";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));

const lookupMock = vi.mocked(lookup);
const PUBLIC_IP = "93.184.216.34";

function htmlResponse(html: string, init: ResponseInit = {}): Response {
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
    ...init,
  });
}

function openStreamedResponse(chunks: Uint8Array[], contentType = "text/html; charset=utf-8", close = false) {
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      // Large-response tests leave the stream open: the scraper must cancel it
      // at the byte cap. Small finite responses close normally.
      if (close) controller.close();
    },
    cancel,
  });
  const response = new Response(body, { status: 200, headers: { "content-type": contentType } });
  return { response, cancel };
}

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: PUBLIC_IP, family: 4 }] as never);
});

describe("fetchAndScrapeUrl redirect safety", () => {
  it("follows relative public redirects manually and returns the final page", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(htmlResponse("", { status: 302, headers: { location: "/docs" } }))
      .mockResolvedValueOnce(
        htmlResponse("<html><head><title>Safe docs</title></head><body>Hello</body></html>"),
      );

    const page = await fetchAndScrapeUrl("https://public.example/start", fetchImpl);

    expect(page.url).toBe("https://public.example/docs");
    expect(page.title).toBe("Safe docs");
    expect(page.text).toContain("Hello");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual([
      "https://public.example/start",
      "https://public.example/docs",
    ]);
    for (const [, init] of fetchImpl.mock.calls) expect(init?.redirect).toBe("manual");
  });

  it("blocks a private redirect before requesting the private destination", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        htmlResponse("", { status: 302, headers: { location: "http://127.0.0.1/secret" } }),
      );

    await expect(fetchAndScrapeUrl("https://public.example/start", fetchImpl)).rejects.toThrow(
      /Blocked private IP/i,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("blocks a redirect to the cloud metadata address", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      htmlResponse("", {
        status: 307,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );

    await expect(fetchAndScrapeUrl("https://public.example/start", fetchImpl)).rejects.toThrow(
      /Blocked private IP/i,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("blocks a hostname redirect when DNS resolves it to a private address", async () => {
    lookupMock
      .mockResolvedValueOnce([{ address: PUBLIC_IP, family: 4 }] as never)
      .mockResolvedValue([{ address: "10.0.0.8", family: 4 }] as never);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        htmlResponse("", { status: 302, headers: { location: "http://internal.example/admin" } }),
      );

    await expect(fetchAndScrapeUrl("https://public.example/start", fetchImpl)).rejects.toThrow(
      /resolving to private IP/i,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("stops redirect loops after a bounded number of hops", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => htmlResponse("", { status: 302, headers: { location: "/loop" } }));

    await expect(fetchAndScrapeUrl("https://public.example/loop", fetchImpl)).rejects.toThrow(
      /Too many redirects/i,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(6); // initial request + at most five redirects
  });

  it("rejects a redirect without a destination instead of fetching it", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(htmlResponse("", { status: 302 }));

    await expect(fetchAndScrapeUrl("https://public.example/start", fetchImpl)).rejects.toThrow(
      /did not include a destination/i,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("fetchAndScrapeUrl response bounds", () => {
  it("caps streamed bytes, cancels the body, and never calls response.text()", async () => {
    const encoder = new TextEncoder();
    const { response, cancel } = openStreamedResponse([
      encoder.encode("<html><body>"),
      encoder.encode("a".repeat(600_000)),
      encoder.encode("<h1>NEVER_INCLUDED</h1></body></html>"),
    ]);
    const textSpy = vi.spyOn(response, "text");
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);

    const page = await fetchAndScrapeUrl("https://public.example/large", fetchImpl);

    expect(page.text).toContain("a");
    expect(page.text).not.toContain("NEVER_INCLUDED");
    expect(textSpy).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("decodes UTF-8 characters split across chunks", async () => {
    const { response } = openStreamedResponse(
      [new Uint8Array([0x43, 0x3a, 0x20, 0xc3]), new Uint8Array([0xa9])],
      "text/plain; charset=utf-8",
      true,
    );
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);

    const page = await fetchAndScrapeUrl("https://public.example/unicode", fetchImpl);

    expect(page.text).toBe("C: é");
  });

  it("handles responses without a body", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204, headers: { "content-type": "text/plain" } }));

    const page = await fetchAndScrapeUrl("https://public.example/empty", fetchImpl);

    expect(page.text).toBe("");
    expect(page.wordCount).toBe(0);
  });
});

describe("fetchAndScrapeUrl DNS safety", () => {
  it("blocks an initial hostname when any DNS answer is private", async () => {
    lookupMock.mockResolvedValue([
      { address: PUBLIC_IP, family: 4 },
      { address: "10.0.0.8", family: 4 },
    ] as never);
    const fetchImpl = vi.fn<typeof fetch>();

    await expect(fetchAndScrapeUrl("https://mixed.example/secret", fetchImpl)).rejects.toThrow(
      /resolving to private IP/i,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
