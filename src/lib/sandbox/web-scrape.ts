/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { lookup } from "node:dns/promises";
import net, { type LookupFunction } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 512_000;
const MAX_EXTRACTED_CHARS = 12_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type ScrapedPage = {
  url: string;
  status: number;
  title: string;
  description: string;
  headings: string[];
  text: string;
  wordCount: number;
};

export type PublicAddress = { address: string; family: 4 | 6 };
type SafePublicUrl = { url: URL; addresses: PublicAddress[] };
type PinnedResponse = { response: Response; close: () => Promise<void> };
type UndiciRequestInit = NonNullable<Parameters<typeof undiciFetch>[1]>;

function ipv4ToInt(ip: string): number | null {
  if (!net.isIPv4(ip)) return null;
  return ip.split(".").reduce((value, part) => value * 256 + Number(part), 0);
}

function inIpv4Cidr(value: number, base: number, prefix: number): boolean {
  const size = 2 ** (32 - prefix);
  return value >= base && value < base + size;
}

function isPrivateIpv4(ip: string): boolean {
  const value = ipv4ToInt(ip);
  if (value === null) return true;

  // Non-public/special-purpose space. Documentation and benchmarking ranges
  // are included so a resolver can never steer the scraper into lab networks.
  const blocked: Array<[number, number]> = [
    [0x00000000, 8], // "this" network
    [0x0a000000, 8], // private
    [0x64400000, 10], // carrier-grade NAT
    [0x7f000000, 8], // loopback
    [0xa9fe0000, 16], // link-local / cloud metadata
    [0xac100000, 12], // private
    [0xc0000000, 24], // IETF protocol assignments
    [0xc0000200, 24], // documentation
    [0xc0586300, 24], // 6to4 relay anycast
    [0xc0a80000, 16], // private
    [0xc6120000, 15], // benchmarking
    [0xc6336400, 24], // documentation
    [0xcb007100, 24], // documentation
    [0xe0000000, 3], // multicast + reserved
  ];
  return blocked.some(([base, prefix]) => inIpv4Cidr(value, base, prefix));
}

function ipv6Groups(ip: string): number[] | null {
  if (!net.isIPv6(ip)) return null;
  let normalized = ip.toLowerCase().split("%")[0] ?? "";

  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const ipv4 = normalized.slice(lastColon + 1);
    const value = ipv4ToInt(ipv4);
    if (value === null || lastColon < 0) return null;
    normalized = `${normalized.slice(0, lastColon + 1)}${(value >>> 16).toString(16)}:${(value & 0xffff).toString(16)}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && left.length + right.length >= 8) return null;

  const groups =
    halves.length === 2
      ? [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right]
      : left;
  const parsed: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    parsed.push(Number.parseInt(group, 16));
  }
  return parsed;
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (net.isIPv4(normalized)) return isPrivateIpv4(normalized);

  const groups = ipv6Groups(normalized);
  if (!groups) return true;

  // IPv4-mapped addresses must obey the same IPv4 policy.
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const high = groups[6] ?? 0;
    const low = groups[7] ?? 0;
    return isPrivateIpv4(`${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`);
  }

  // Only global unicast (2000::/3) is public. This also rejects unspecified,
  // loopback, IPv4-compatible, NAT64, ULA, link-local, and multicast space.
  if ((groups[0]! & 0xe000) !== 0x2000) return true;

  // Special-purpose ranges inside 2000::/3 that must not be used as egress.
  if (groups[0] === 0x2002) return true; // 6to4 (can embed private IPv4)
  if (groups[0] === 0x2001 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true; // Teredo
  if (groups[0] === 0x2001 && ((groups[1]! & 0xfff0) === 0x0010 || (groups[1]! & 0xfff0) === 0x0020)) {
    return true; // ORCHID
  }
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true; // documentation
  if (groups[0] === 0x2001 && groups[1] === 2 && groups[2] === 0) return true; // benchmarking
  if (groups[0] === 0x3fff && (groups[1]! & 0xf000) === 0) return true; // documentation (3fff::/20)
  return false;
}

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/** Resolves and validates every address once; callers must pin this exact set. */
async function resolveSafePublicUrl(rawUrl: string, signal?: AbortSignal): Promise<SafePublicUrl> {
  signal?.throwIfAborted();
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed.");
  }

  const bracketedHost = url.hostname.toLowerCase();
  const host = bracketedHost.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error(`Blocked private or local host: "${host}"`);
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error(`Blocked private IP address: "${host}"`);
    return { url, addresses: [{ address: host, family: net.isIP(host) === 6 ? 6 : 4 }] };
  }

  try {
    const records = await abortable(lookup(host, { all: true }), signal);
    if (records.length === 0) throw new Error(`Could not resolve host "${host}".`);
    const addresses: PublicAddress[] = [];
    for (const rec of records) {
      const family = net.isIP(rec.address);
      if (!family || isPrivateIp(rec.address)) {
        throw new Error(`Blocked host "${host}" resolving to private IP.`);
      }
      addresses.push({ address: rec.address, family: family === 6 ? 6 : 4 });
    }
    return { url, addresses };
  } catch (err) {
    if (signal?.aborted) throw signal.reason;
    if (err instanceof Error && err.message.startsWith("Blocked")) throw err;
    throw new Error(`Could not resolve host "${host}".`);
  }
}

/** Validates a public http(s) URL and rejects localhost/private/metadata targets. */
export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  return (await resolveSafePublicUrl(rawUrl)).url;
}

function pinnedLookup(addresses: PublicAddress[]): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) {
      callback(
        null,
        addresses.map(({ address, family }) => ({ address, family })),
      );
      return;
    }
    const first = addresses[0];
    if (!first) {
      callback(
        Object.assign(new Error("No validated public address is available."), { code: "ENOTFOUND" }),
        "",
      );
      return;
    }
    callback(null, first.address, first.family);
  };
}

/**
 * Uses a per-hop Undici agent whose socket lookup can only return the addresses
 * validated for this URL. TLS still verifies the original hostname; no custom
 * CA or `rejectUnauthorized` override is used.
 */
export async function fetchWithPinnedAddresses(
  rawUrl: string,
  addresses: PublicAddress[],
  init: UndiciRequestInit = {},
): Promise<PinnedResponse> {
  const agent = new Agent({
    connect: { lookup: pinnedLookup(addresses), autoSelectFamily: true },
  });
  try {
    const response = await undiciFetch(rawUrl, { ...init, dispatcher: agent });
    return { response: response as unknown as Response, close: () => agent.close() };
  } catch (error) {
    await agent.destroy().catch(() => {});
    throw error;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number.parseInt(String(code), 10);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = Number.parseInt(String(hex), 16);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : "";
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Extracts clean, human-readable text, title, description, and headings from HTML. */
export function extractTextFromHtml(html: string, url: string, status = 200): ScrapedPage {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? stripTags(titleMatch[1] ?? "") : "";

  const descMatch =
    /<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["'][^>]*>/i.exec(html) ??
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*name=["']description["'][^>]*>/i.exec(html);
  const description = descMatch ? decodeHtmlEntities(descMatch[1] ?? "").trim() : "";

  // Remove non-content blocks first
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template|head)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const headings: string[] = [];
  const headingRe = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(cleaned)) !== null && headings.length < 25) {
    const h = stripTags(hm[1] ?? "");
    if (h && !headings.includes(h)) headings.push(h.slice(0, 180));
  }

  // Convert structural tags to newlines so paragraphs remain readable
  const withBreaks = cleaned
    .replace(/<(?:br|hr)\b[^>]*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|main|li|tr|h[1-6]|blockquote|pre|header|footer|dd|dt)>/gi, "\n");

  const lines = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, " "))
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0);

  // Deduplicate immediate repeated boilerplate lines
  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped.at(-1) !== line) deduped.push(line);
  }

  const rawText = deduped.join("\n");
  const text =
    rawText.length > MAX_EXTRACTED_CHARS
      ? `${rawText.slice(0, MAX_EXTRACTED_CHARS)}\n…[truncated at ${MAX_EXTRACTED_CHARS} chars]`
      : rawText;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return {
    url,
    status,
    title,
    description,
    headings,
    text,
    wordCount,
  };
}

/** Formats scraped page metadata and text cleanly for Proxima's command prompt output. */
export function formatScrapedPage(page: ScrapedPage): string {
  const parts: string[] = [`URL: ${page.url} (HTTP ${page.status}, ${page.wordCount} words)`];
  if (page.title) parts.push(`Title: ${page.title}`);
  if (page.description) parts.push(`Description: ${page.description}`);
  if (page.headings.length > 0) {
    parts.push(
      `Key Headings:\n${page.headings
        .slice(0, 12)
        .map((h) => `- ${h}`)
        .join("\n")}`,
    );
  }
  parts.push(`\nExtracted Text:\n${page.text}`);
  return parts.join("\n");
}

/**
 * Reads at most `maxBytes` from a fetch response, then cancels the stream.
 * Decoding incrementally avoids allocating the full upstream body while still
 * handling UTF-8 characters split across network chunks.
 */
async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      const remaining = maxBytes - totalBytes;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      if (chunk.byteLength > 0) parts.push(decoder.decode(chunk, { stream: true }));
      totalBytes += chunk.byteLength;

      if (totalBytes >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  parts.push(decoder.decode());
  return parts.join("");
}

/** Safely fetches a public web page and extracts clean readable text (SSRF-hardened). */
export async function fetchAndScrapeUrl(rawUrl: string, fetchImpl?: typeof fetch): Promise<ScrapedPage> {
  // One deadline covers DNS checks, every redirect hop, and the final body.
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let resolved = await resolveSafePublicUrl(rawUrl, signal);
  let redirects = 0;

  for (;;) {
    signal.throwIfAborted();
    const init = {
      method: "GET",
      // Automatic redirects would reach a private target before we could check
      // it. Follow them ourselves and validate each destination first.
      redirect: "manual",
      signal,
      headers: {
        "User-Agent": "ProximaBot/1.0 (+https://proxima.ai; text-extraction)",
        Accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5",
      },
    } as const;

    // Tests may inject a fetch double. Production always uses the pinned
    // transport, so a second resolver query cannot change the destination IP.
    const pinned: PinnedResponse | null = fetchImpl
      ? null
      : await fetchWithPinnedAddresses(resolved.url.toString(), resolved.addresses, init);
    const response = pinned?.response ?? (await fetchImpl!(resolved.url.toString(), init));
    const close = pinned?.close ?? (async () => {});

    try {
      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        if (!location) {
          await response.body?.cancel().catch(() => {});
          throw new Error("Redirect response did not include a destination.");
        }
        if (redirects >= MAX_REDIRECTS) {
          await response.body?.cancel().catch(() => {});
          throw new Error(`Too many redirects (maximum ${MAX_REDIRECTS}).`);
        }
        // Release the redirect response before resolving/requesting the next hop.
        await response.body?.cancel().catch(() => {});
        let destination: URL;
        try {
          destination = new URL(location, resolved.url);
        } catch {
          throw new Error("Redirect response included an invalid destination.");
        }
        resolved = await resolveSafePublicUrl(destination.toString(), signal);
        redirects += 1;
        continue;
      }

      const finalUrl = resolved.url.toString();
      const contentType = response.headers.get("content-type") ?? "";
      const bounded = await readBoundedResponseText(response, MAX_HTML_BYTES);

      if (contentType.includes("text/plain") || contentType.includes("application/json")) {
        const trimmed = bounded.slice(0, MAX_EXTRACTED_CHARS);
        return {
          url: finalUrl,
          status: response.status,
          title: "",
          description: "",
          headings: [],
          text: trimmed,
          wordCount: trimmed.trim() ? trimmed.trim().split(/\s+/).length : 0,
        };
      }

      return extractTextFromHtml(bounded, finalUrl, response.status);
    } finally {
      await close();
    }
  }
}
