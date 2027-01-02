/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { detectWebIntent } from "./web-intent";

describe("detectWebIntent — searches", () => {
  it("detects imperative searches and cleans the query", () => {
    expect(detectWebIntent("search for the latest react news")).toMatchObject({ kind: "search" });
    const intent = detectWebIntent("google the weather in Kathmandu today");
    expect(intent?.kind).toBe("search");
    if (intent?.kind === "search") expect(intent.query).toContain("Kathmandu");
    expect(detectWebIntent("Can you search for information about Nikola Tesla")?.kind).toBe("search");
  });

  it("detects recency asks", () => {
    expect(detectWebIntent("tell me about the latest news on electric bikes")?.kind).toBe("search");
  });
});

describe("detectWebIntent — sites", () => {
  it("fetches explicit urls when asked to open/read them", () => {
    expect(detectWebIntent("summarize https://example.com/article")).toEqual({
      kind: "fetch",
      url: "https://example.com/article",
    });
    expect(detectWebIntent("example.com")).toEqual({ kind: "fetch", url: "https://example.com" });
  });

  it("routes wikipedia lookups and article urls to wikipedia", () => {
    const byName = detectWebIntent("search wikipedia for Marie Curie");
    expect(byName?.kind).toBe("wikipedia");
    if (byName?.kind === "wikipedia") expect(byName.query).toContain("Marie Curie");
    expect(detectWebIntent("check https://en.wikipedia.org/wiki/Nikola_Tesla")).toEqual({
      kind: "wikipedia",
      query: "Nikola Tesla",
    });
    expect(detectWebIntent("Look up the Eiffel Tower on Wikipedia")?.kind).toBe("wikipedia");
  });

  it("routes github urls to repo reads and github asks to repo search", () => {
    expect(detectWebIntent("open github.com/facebook/react please")).toEqual({
      kind: "github-repo",
      owner: "facebook",
      repo: "react",
    });
    const search = detectWebIntent("search github for chat ui libraries");
    expect(search?.kind).toBe("github-search");
    if (search?.kind === "github-search") expect(search.query).toContain("chat ui");
  });
});

describe("detectWebIntent — never routes these", () => {
  it("ordinary conversation, coding and local searches stay local", () => {
    expect(detectWebIntent("What is this?")).toBeNull();
    expect(detectWebIntent("draw a cat")).toBeNull();
    expect(detectWebIntent("build a search engine app")).toBeNull();
    expect(detectWebIntent("search the codebase for auth handling")).toBeNull();
    expect(detectWebIntent("Google released a new AI model today")).toBeNull();
  });

  it("how-to questions about searching are questions, not searches", () => {
    expect(detectWebIntent("How do I search Google for images?")).toBeNull();
    expect(detectWebIntent("explain how to fetch a page with curl")).toBeNull();
  });
});
