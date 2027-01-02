/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { lookup } from "node:dns/promises";
import type { WebIntent } from "./web-intent";

/**
 * Keyless public-web execution for chat turns: page fetching, web search,
 * Wikipedia and public GitHub reads.
 *
 * Sources are real public endpoints only — DuckDuckGo Lite HTML search,
 * the Wikipedia MediaWiki API, and the GitHub REST API (unauthenticated
 * public reads). No credentials are needed or stored; no endpoint is
 * invented. Fetches are SSRF-guarded (public http/https only, redirects
 * re-validated, size/time caps), results are returned as plain-text
 * sources for the answering model, and every failure is an honest,
 * specific error — never fabricated content.
 */
export type WebSource = { title: string; url: string; text: string };

export type WebAccessCode = "blocked" | "timeout" | "not_found" | "unavailable" | "unsupported";

export class WebAccessError extends Error {
  constructor(
    message: string,
    public readonly code: WebAccessCode,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "WebAccessError";
  }
}

export type WebFetchDeps = {
  fetchImpl?: typeof fetch;
  /** Hostname → IP addresses, for SSRF checks. Injectable in tests. */
  resolveHost?: (hostname: string) => Promise<string[]>;
  signal?: AbortSignal;
  timeoutMs?: number;
};

const USER_AGENT = "Proxima/1.0 (web research; +https://github.com/3UJ4NC4YP70/Proxima)";
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;
const SNIPPET_MAX = 1500;

const defaultResolveHost = async (hostname: string): Promise<string[]> =>
  (await lookup(hostname, { all: true })).map((r) => r.address);

function signalFor(deps: WebFetchDeps): AbortSignal {
  const timeout = AbortSignal.timeout(deps.timeoutMs ?? 15_000);
  return deps.signal ? AbortSignal.any([deps.signal, timeout]) : timeout;
}

function fetchOf(deps: WebFetchDeps): typeof fetch {
  return deps.fetchImpl ?? fetch;
}

// ── SSRF guards ─────────────────────────────────────────────────────────────

function ipv4Blocked(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  return (
    a === 10 || // private
    a === 127 || // loopback
    a === 0 || // "this host"
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 100 && b >= 64 && b <= 127) // CGNAT shared space
  );
}

function ipv6Blocked(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  // IPv4-mapped (::ffff:a.b.c.d) — judge the embedded address.
  const mapped = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return ipv4Blocked(mapped[1]);
  const first = lower.split(":")[0];
  const head = parseInt(first || "0", 16);
  return (
    (head & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (head & 0xfe00) === 0xfc00 // fc00::/7 unique-local
  );
}

export function isPrivateAddress(ip: string): boolean {
  return ip.includes(":") ? ipv6Blocked(ip) : ipv4Blocked(ip);
}

const BLOCKED_HOSTNAMES = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home|metadata\.google\.internal)$/i;

/** Literal checks only (no DNS): obviously non-public hosts are refused. */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.test(host)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return ipv4Blocked(host);
  if (host.includes(":")) return ipv6Blocked(host);
  return false;
}

async function assertPublicUrl(url: URL, deps: WebFetchDeps): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebAccessError("Only http(s) pages can be fetched.", "blocked");
  }
  if (url.username || url.password) {
    throw new WebAccessError("Urls with embedded credentials are not allowed.", "blocked");
  }
  const host = url.hostname;
  if (isBlockedHostname(host)) {
    throw new WebAccessError("That address is not a public page.", "blocked");
  }
  const isLiteral = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":");
  if (isLiteral) return; // already checked literally above
  const resolve = deps.resolveHost ?? defaultResolveHost;
  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    throw new WebAccessError("That site could not be reached.", "unavailable");
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new WebAccessError("That address resolves to a non-public location.", "blocked");
  }
}

// ── Reading helpers ─────────────────────────────────────────────────────────

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return (await res.text()).slice(0, MAX_BYTES);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
    if (out.length >= MAX_BYTES) {
      await reader.cancel().catch(() => {});
      break;
    }
  }
  out += decoder.decode();
  return out.slice(0, MAX_BYTES);
}

export function htmlToText(html: string): string {
  let s = html;
  s = s.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<(svg|head|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = s.replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)));
  return s
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 9000);
}

function pageTitle(html: string, fallback: string): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = match?.[1]?.replace(/\s+/g, " ").trim();
  return title ? title.slice(0, 200) : fallback;
}

/** Fetches one public URL (redirects re-validated) and extracts readable text. */
export async function fetchUrlText(rawUrl: string, deps: WebFetchDeps = {}): Promise<WebSource> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new WebAccessError("That does not look like a valid web address.", "blocked");
  }
  const doFetch = fetchOf(deps);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicUrl(url, deps);
    let res: Response;
    try {
      res = await doFetch(url.href, {
        redirect: "manual",
        signal: signalFor(deps),
        headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain,text/markdown,application/json;q=0.8,*/*;q=0.5" },
      });
    } catch (error) {
      if ((error as { name?: string })?.name === "TimeoutError" || signalFor(deps).aborted) {
        throw new WebAccessError("That page took too long to respond.", "timeout");
      }
      throw new WebAccessError("That page could not be reached.", "unavailable");
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) break;
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) {
      throw new WebAccessError(
        res.status === 404 ? "That page was not found (404)." : `That page could not be loaded (HTTP ${res.status}).`,
        res.status === 404 ? "not_found" : "unavailable",
        res.status,
      );
    }
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    const body = await readCapped(res);
    if (contentType.includes("application/json") || contentType.startsWith("text/plain") || contentType.includes("markdown")) {
      return { title: url.hostname, url: url.href, text: body.replace(/\s+/g, " ").trim().slice(0, 9000) };
    }
    if (contentType.includes("html") || contentType === "") {
      const text = htmlToText(body);
      if (!text) throw new WebAccessError("That page had no readable text.", "unsupported");
      return { title: pageTitle(body, url.hostname), url: url.href, text };
    }
    throw new WebAccessError("That link is not a readable web page (not HTML/text).", "unsupported");
  }
  throw new WebAccessError("That page kept redirecting and never loaded.", "unavailable");
}

// ── Search sources ──────────────────────────────────────────────────────────

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeDdgHref(href: string): string | null {
  const queryStart = href.indexOf("?");
  if (queryStart === -1) return null;
  const params = new URLSearchParams(href.slice(queryStart + 1));
  const uddg = params.get("uddg");
  if (!uddg) return null;
  try {
    return decodeURIComponent(uddg);
  } catch {
    return uddg;
  }
}

async function searchDuckDuckGo(query: string, deps: WebFetchDeps): Promise<WebSource[]> {
  const res = await fetchOf(deps)(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    signal: signalFor(deps),
  });
  if (!res.ok) throw new WebAccessError(`Search failed (HTTP ${res.status}).`, "unavailable", res.status);
  const html = await res.text();
  const links: { title: string; url: string }[] = [];
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!/result-link/.test(match[0])) continue;
    const url = decodeDdgHref(match[1].replace(/&amp;/g, "&"));
    if (!url) continue;
    links.push({ title: stripTags(match[2]).slice(0, 200) || url, url });
    if (links.length >= 5) break;
  }
  const snippets = [...html.matchAll(/class=["'][^"']*result-snippet[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
    stripTags(m[1]).slice(0, SNIPPET_MAX),
  );
  return links.map((link, i) => ({ ...link, text: snippets[i] ?? "" }));
}

type WikiHit = { title: string; url: string; description: string };

async function wikiOpenSearch(query: string, deps: WebFetchDeps, limit = 5): Promise<WikiHit[]> {
  const api = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=${limit}&namespace=0&format=json`;
  const res = await fetchOf(deps)(api, { headers: { "User-Agent": USER_AGENT }, signal: signalFor(deps) });
  if (!res.ok) throw new WebAccessError(`Wikipedia search failed (HTTP ${res.status}).`, "unavailable", res.status);
  const data = (await res.json()) as [string, string[], string[], string[]];
  const titles = Array.isArray(data?.[1]) ? data[1] : [];
  const descriptions = Array.isArray(data?.[2]) ? data[2] : [];
  const urls = Array.isArray(data?.[3]) ? data[3] : [];
  return titles.map((title, i) => ({
    title,
    url: urls[i] ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
    description: (descriptions[i] ?? "").slice(0, SNIPPET_MAX),
  }));
}

async function fetchWikipediaExtract(title: string, deps: WebFetchDeps): Promise<string> {
  const api = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exintro=1&format=json&titles=${encodeURIComponent(title)}`;
  const res = await fetchOf(deps)(api, { headers: { "User-Agent": USER_AGENT }, signal: signalFor(deps) });
  if (!res.ok) return "";
  const data = (await res.json().catch(() => null)) as {
    query?: { pages?: Record<string, { extract?: string }> };
  } | null;
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  return (pages[0]?.extract ?? "").replace(/\s+/g, " ").trim().slice(0, 6000);
}

export async function fetchWikipedia(query: string, deps: WebFetchDeps = {}): Promise<WebSource[]> {
  const hits = await wikiOpenSearch(query, deps, 3);
  if (!hits.length) {
    throw new WebAccessError(`No Wikipedia article matches "${query.slice(0, 80)}".`, "not_found");
  }
  const [first, ...rest] = hits;
  const extract = await fetchWikipediaExtract(first.title, deps).catch(() => "");
  return [
    { title: first.title, url: first.url, text: extract || first.description },
    ...rest.map((h) => ({ title: h.title, url: h.url, text: h.description })),
  ];
}

async function searchWeb(query: string, deps: WebFetchDeps): Promise<WebSource[]> {
  // Fan out: general web (DuckDuckGo Lite) + Wikipedia. Either may fail on
  // its own; only a total failure is surfaced to the user.
  const settled = await Promise.allSettled([searchDuckDuckGo(query, deps), fetchWikipedia(query, deps)]);
  const sources: WebSource[] = [];
  for (const result of settled) {
    if (result.status === "fulfilled") sources.push(...result.value);
  }
  const deduped = sources.filter((s, i, all) => all.findIndex((o) => o.url === s.url) === i);
  if (!deduped.length) {
    throw new WebAccessError("The search services did not return any results just now.", "unavailable");
  }
  return deduped.slice(0, 6);
}

// ── GitHub public reads ─────────────────────────────────────────────────────

const GH_HEADERS = { "User-Agent": USER_AGENT, Accept: "application/vnd.github+json" };

async function githubJson(path: string, deps: WebFetchDeps): Promise<unknown> {
  const res = await fetchOf(deps)(`https://api.github.com${path}`, {
    headers: GH_HEADERS,
    signal: signalFor(deps),
  });
  if (res.status === 404) throw new WebAccessError("That GitHub repository was not found.", "not_found", 404);
  if (res.status === 403 || res.status === 429) {
    throw new WebAccessError("GitHub is rate-limiting public API requests right now. Try again in a minute.", "unavailable", res.status);
  }
  if (!res.ok) throw new WebAccessError(`GitHub could not be reached (HTTP ${res.status}).`, "unavailable", res.status);
  return res.json();
}

export async function fetchGithubRepo(owner: string, repo: string, deps: WebFetchDeps = {}): Promise<WebSource> {
  const meta = (await githubJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    deps,
  )) as {
    full_name?: string;
    description?: string | null;
    html_url?: string;
    language?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    license?: { spdx_id?: string } | null;
    homepage?: string | null;
  };
  let readme = "";
  try {
    const res = await fetchOf(deps)(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
      { headers: { ...GH_HEADERS, Accept: "application/vnd.github.raw" }, signal: signalFor(deps) },
    );
    if (res.ok) readme = (await res.text()).replace(/\s+/g, " ").trim().slice(0, 6000);
  } catch {
    readme = "";
  }
  const facts = [
    meta.description ?? "",
    `Language: ${meta.language ?? "n/a"} · Stars: ${meta.stargazers_count ?? 0} · Forks: ${meta.forks_count ?? 0}` +
      (meta.license?.spdx_id ? ` · License: ${meta.license.spdx_id}` : "") +
      (meta.homepage ? ` · Homepage: ${meta.homepage}` : ""),
    readme ? `README:\n${readme}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    title: meta.full_name ?? `${owner}/${repo}`,
    url: meta.html_url ?? `https://github.com/${owner}/${repo}`,
    text: facts,
  };
}

export async function searchGithubRepos(query: string, deps: WebFetchDeps = {}): Promise<WebSource[]> {
  const data = (await githubJson(
    `/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=5`,
    deps,
  )) as {
    items?: { full_name?: string; description?: string | null; html_url?: string; language?: string | null; stargazers_count?: number }[];
  };
  const items = data.items ?? [];
  if (!items.length) throw new WebAccessError(`No public GitHub repositories match "${query.slice(0, 80)}".`, "not_found");
  return items.map((item) => ({
    title: item.full_name ?? "",
    url: item.html_url ?? "",
    text: [
      item.description ?? "",
      `Language: ${item.language ?? "n/a"} · Stars: ${item.stargazers_count ?? 0}`,
    ]
      .filter(Boolean)
      .join("\n"),
  }));
}

// ── Dispatch + formatting ───────────────────────────────────────────────────

export async function executeWebIntent(intent: WebIntent, deps: WebFetchDeps = {}): Promise<WebSource[]> {
  switch (intent.kind) {
    case "search":
      return searchWeb(intent.query, deps);
    case "fetch":
      return [await fetchUrlText(intent.url, deps)];
    case "wikipedia":
      return fetchWikipedia(intent.query, deps);
    case "github-repo":
      return [await fetchGithubRepo(intent.owner, intent.repo, deps)];
    case "github-search":
      return searchGithubRepos(intent.query, deps);
  }
}

export function formatWebContext(sources: readonly WebSource[]): string {
  const body = sources
    .map((s, i) => `## ${i + 1}. ${s.title}\nURL: ${s.url}\n${s.text}`)
    .join("\n\n");
  return `[Web research results fetched just now for the user's request. Answer using these sources, and cite factual claims inline as Markdown links like [title](url) using the titles and URLs above. If they do not answer the question, say what is missing instead of inventing details.]\n\n${body}`;
}

export function webFailureText(intent: WebIntent, error: unknown): string {
  if (error instanceof WebAccessError) {
    switch (error.code) {
      case "blocked":
        return "I couldn't open that address — it isn't a public page I can fetch (non-public/internal addresses are blocked for security). Try a public https:// link instead.";
      case "not_found":
        return `I looked, but couldn't find that${intent.kind === "github-repo" ? " repository" : ""}. Check the name or link and try again.`;
      case "timeout":
        return "The lookup timed out — the site took too long to respond. Try me again in a moment.";
      case "unsupported":
        return "That link isn't a readable web page, so I couldn't extract anything from it. Try a regular article, docs or repository page.";
      case "unavailable":
        return `The web lookup failed just now (${error.message}) Please try again in a moment.`;
    }
  }
  return "The web lookup failed just now. Please try again in a moment.";
}
