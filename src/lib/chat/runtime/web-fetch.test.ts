/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import {
  executeWebIntent,
  fetchGithubRepo,
  fetchUrlText,
  fetchWikipedia,
  htmlToText,
  isBlockedHostname,
  isPrivateAddress,
} from "./web-fetch";

const publicResolve = async () => ["93.184.216.34"];
const asFetch = (impl: (url: string) => Promise<Response>) => impl as unknown as typeof fetch;

describe("SSRF guards", () => {
  it("blocks private, loopback, link-local and metadata hosts", () => {
    for (const host of ["localhost", "192.168.1.1", "10.0.0.5", "172.16.0.9", "169.254.169.254", "metadata.google.internal", "[::1]", "printer.local"]) {
      expect(isBlockedHostname(host), host).toBe(true);
    }
    expect(isBlockedHostname("example.com")).toBe(false);
    expect(isBlockedHostname("8.8.8.8")).toBe(false);
  });

  it("classifies private addresses across ranges", () => {
    expect(isPrivateAddress("172.20.1.1")).toBe(true);
    expect(isPrivateAddress("172.32.0.1")).toBe(false);
    expect(isPrivateAddress("fe80::1")).toBe(true);
    expect(isPrivateAddress("::ffff:192.168.0.1")).toBe(true);
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
  });

  it("refuses a hostname that resolves to a private address, without fetching", async () => {
    const fetchImpl = vi.fn(async () => new Response("secret"));
    await expect(
      fetchUrlText("https://example.com/", {
        fetchImpl: asFetch(fetchImpl),
        resolveHost: async () => ["10.1.2.3"],
      }),
    ).rejects.toMatchObject({ code: "blocked" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses redirects into private space", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.redirect("http://192.168.1.1/admin", 302),
    );
    await expect(
      fetchUrlText("https://example.com/start", {
        fetchImpl: asFetch(fetchImpl),
        resolveHost: publicResolve,
      }),
    ).rejects.toMatchObject({ code: "blocked" });
  });
});

describe("htmlToText", () => {
  it("keeps readable content, drops navigation and scripts", () => {
    const html =
      "<html><head><title>T</title><style>.x{}</style></head><body><nav>Menu links</nav><p>Hello <b>brave</b> world.</p><script>track()</script><footer>Copyright</footer></body></html>";
    const text = htmlToText(html);
    expect(text).toContain("Hello brave world.");
    expect(text).not.toContain("Menu links");
    expect(text).not.toContain("track()");
    expect(text).not.toContain("Copyright");
  });
});

describe("fetchUrlText", () => {
  it("extracts title and text from an HTML page", async () => {
    const html = "<html><head><title>Example Page</title></head><body><p>Readable body text.</p></body></html>";
    const src = await fetchUrlText("https://example.com/a", {
      fetchImpl: asFetch(async () => new Response(html, { headers: { "content-type": "text/html" } })),
      resolveHost: publicResolve,
    });
    expect(src).toMatchObject({ title: "Example Page", url: "https://example.com/a" });
    expect(src.text).toContain("Readable body text.");
  });

  it("maps 404 to not_found", async () => {
    await expect(
      fetchUrlText("https://example.com/missing", {
        fetchImpl: asFetch(async () => new Response("nope", { status: 404 })),
        resolveHost: publicResolve,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

const DDG_HTML = `<table>
<tr><td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Ftesla&amp;rut=abc" class='result-link'>Nikola Tesla — Example</a></td></tr>
<tr><td class='result-snippet'>Tesla was a Serbian-American inventor and electrical engineer.</td></tr>
</table>`;

function routerFetch() {
  return asFetch(async (url: string) => {
    if (url.includes("lite.duckduckgo.com")) {
      return new Response(DDG_HTML, { headers: { "content-type": "text/html" } });
    }
    if (url.includes("opensearch")) {
      return Response.json([
        "nikola tesla",
        ["Nikola Tesla"],
        ["Inventor and electrical engineer"],
        ["https://en.wikipedia.org/wiki/Nikola_Tesla"],
      ]);
    }
    if (url.includes("extracts")) {
      return Response.json({
        query: { pages: { "1": { extract: "Nikola Tesla was a Serbian-American inventor known for alternating current." } } },
      });
    }
    return new Response("no", { status: 404 });
  });
}

describe("search + wikipedia", () => {
  it("fans out to web search and Wikipedia, deduped and capped", async () => {
    const sources = await executeWebIntent(
      { kind: "search", query: "nikola tesla" },
      { fetchImpl: routerFetch(), resolveHost: publicResolve },
    );
    expect(sources.some((s) => s.url === "https://example.com/tesla")).toBe(true);
    expect(sources.some((s) => s.text.includes("Serbian-American inventor"))).toBe(true);
    expect(sources.length).toBeLessThanOrEqual(6);
  });

  it("wikipedia lookup returns the lead extract for the top hit", async () => {
    const sources = await fetchWikipedia("nikola tesla", { fetchImpl: routerFetch() });
    expect(sources[0]).toMatchObject({ title: "Nikola Tesla" });
    expect(sources[0].text).toContain("alternating current");
  });

  it("reports not_found when Wikipedia has no matching article", async () => {
    const empty = asFetch(async () => Response.json(["zzz", [], [], []]));
    await expect(fetchWikipedia("zzzznothing", { fetchImpl: empty })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("github public reads", () => {
  it("composes repo facts and README into one source", async () => {
    const fetchImpl = asFetch(async (url: string) => {
      if (url.endsWith("/readme")) return new Response("# Demo\n\nA demo project README body.", { headers: { "content-type": "text/plain" } });
      return Response.json({
        full_name: "sujanxwd/demo",
        description: "A demo project",
        html_url: "https://github.com/sujanxwd/demo",
        language: "TypeScript",
        stargazers_count: 42,
        forks_count: 3,
        license: { spdx_id: "MIT" },
        homepage: null,
      });
    });
    const src = await fetchGithubRepo("sujanxwd", "demo", { fetchImpl });
    expect(src.title).toBe("sujanxwd/demo");
    expect(src.text).toContain("A demo project");
    expect(src.text).toContain("Stars: 42");
    expect(src.text).toContain("A demo project README body.");
  });

  it("maps a missing repository to not_found", async () => {
    const fetchImpl = asFetch(async () => new Response("{}", { status: 404 }));
    await expect(fetchGithubRepo("sujanxwd", "missing", { fetchImpl })).rejects.toMatchObject({ code: "not_found" });
  });
});
