/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * Deterministic web-intent detection for chat turns.
 *
 * Clear lookup requests ("search for X", "check this page", "look up Y on
 * Wikipedia", "search GitHub for Z") are detected here and executed by the
 * fetch layer (web-fetch.ts) — the text model never decides whether the
 * web gets consulted, and never improvises results it didn't fetch.
 * Conservative by design: questions, coding requests and local searches
 * ("search the codebase") return null and flow to the normal pipeline.
 */
export type WebIntent =
  | { kind: "search"; query: string }
  | { kind: "fetch"; url: string }
  | { kind: "wikipedia"; query: string }
  | { kind: "github-repo"; owner: string; repo: string }
  | { kind: "github-search"; query: string };

const CODE_FENCE = /```/;
const CODE_START = /^\s*(import|export|def |class |function |const |let |var |type |interface |<\/?[a-z][\w-]*[\s>])/;
const HOW_TO = /\bhow\s+(do|does|can|would|to)\b[^.!?\n]{0,40}\b(search|google|fetch|find|look up)\b/;
const EXPLAIN_ASK = /^\s*(can|could|would)\s+you\s+(explain|tell|describe|show me how)\b/;
const LOCAL_SEARCH =
  /\b(codebase|code base|my (files|messages|notes|memory|chats|code)|this repo('s)? (code|files)|the (codebase|repository files))\b/;
const GITHUB_REPO_URL = /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i;
const WIKI_URL = /wikipedia\.org\/wiki\/([^\s?#<>"')]+)/i;
const URL_TOKEN =
  /(https?:\/\/[^\s<>"')]+|www\.[^\s<>"')]+|\b[a-z0-9][a-z0-9-]*\.(?:com|org|io|dev|net|ai|so|md|co|gg|app|site|tech)(?:\/[^\s<>"')\]]*)?)/i;
const FETCH_VERB = /\b(fetch|open|read|summarize|summarise|check|look at|go to|visit|load)\b/;
const SEARCH_VERB_START = /^(?:please\s+)?(search|google|look\s+up|research|find|check|fetch|browse|open)\b\s*(.*)$/i;
const SCAFFOLD = new Set([
  "please", "search", "google", "look", "up", "find", "check", "fetch", "open", "read",
  "tell", "me", "what", "does", "is", "say", "about", "for", "on", "in", "the",
]);

function stripScaffold(text: string, keepThe = false): string {
  let rest = text.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 8; i++) {
    const match = /^([a-z]+)\b\s*/i.exec(rest);
    if (!match) break;
    const word = match[1].toLowerCase();
    if (!SCAFFOLD.has(word) || (keepThe && word === "the")) break;
    rest = rest.slice(match[0].length).trim();
  }
  return rest.replace(/[.?!]+\s*$/, "").trim();
}

function cleanSearchQuery(rest: string): string {
  let q = rest.replace(/\s+/g, " ").trim();
  q = q.replace(/^(for|about|on)\b\s*/i, "");
  q = q.replace(/\s+(on google|on the web|online|please|for me)\s*$/i, "");
  return q.replace(/[.?!]+\s*$/, "").trim();
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.replace(/[.?!]+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^www\./i, "")}`;
}

export function detectWebIntent(message: string): WebIntent | null {
  const raw = message.replace(/\s+/g, " ").trim();
  if (!raw || raw.length > 1000) return null;
  if (CODE_FENCE.test(raw) || CODE_START.test(raw)) return null;
  const text = raw.toLowerCase();

  // Explicit site references win anywhere in the message (even questions).
  const gh = GITHUB_REPO_URL.exec(raw);
  if (gh) {
    return { kind: "github-repo", owner: gh[1], repo: gh[2].replace(/\.git$/i, "").replace(/[.?!]+$/, "") };
  }
  const wikiPage = WIKI_URL.exec(raw);
  if (wikiPage) {
    const title = decodeURIComponent(wikiPage[1]).replace(/_/g, " ").trim();
    if (title) return { kind: "wikipedia", query: title };
  }

  // "How do I search Google for…" is a question about searching, not a search.
  if (EXPLAIN_ASK.test(text) || HOW_TO.test(text)) return null;
  if (LOCAL_SEARCH.test(text)) return null;
  // "Google released…" mentions the company; it is not a search.
  if (/^google\s+(released|launched|announced|is|was|has|killed|bought)\b/i.test(raw)) return null;

  const hasFetchVerb = FETCH_VERB.test(text);
  const urlMatch = URL_TOKEN.exec(raw);
  if (urlMatch && (hasFetchVerb || raw.split(/\s+/).length <= 3)) {
    return { kind: "fetch", url: normalizeUrl(urlMatch[0]) };
  }

  // Wikipedia-scoped lookups.
  if (/\b(wikipedia|wiki)\b/.test(text)) {
    const query = stripScaffold(raw.replace(/\b(wikipedia|wiki)\b/gi, " "), true);
    if (query) return { kind: "wikipedia", query };
  }

  // GitHub-scoped searches (a repo URL was already handled above).
  if (/\bgithub\b/.test(text) && /\b(search|find|look|repositories|repos|projects|libraries)\b/.test(text)) {
    const query = cleanSearchQuery(stripScaffold(raw.replace(/\bgithub\b/gi, " ")));
    if (query) return { kind: "github-search", query };
  }

  // Imperative web searches: "search for X", "google the weather", "look up Y".
  const verb = SEARCH_VERB_START.exec(raw);
  if (verb) {
    const query = cleanSearchQuery(verb[2] ?? "");
    if (query) return { kind: "search", query };
  }
  const midSearch = /\b(search|google)\b[^.!?\n]{0,24}\bfor\b\s*([^.!?\n]+)/i.exec(raw);
  if (midSearch) {
    const query = cleanSearchQuery(midSearch[2]);
    if (query) return { kind: "search", query };
  }

  // Recency asks: "latest news about X", "what's happening with Y".
  const latest = /\b(latest|current|today's|breaking)\b[^.!?\n]{0,40}\b(news|updates?|happening|price|weather|score)\b/i.exec(text);
  if (latest) {
    const query = raw
      .replace(/^(?:please\s+)?(?:what(?:'s| is)(?:\s+the)?\s+|\bthe\s+)?(latest|current|today's|breaking)\b[^.!?\n]{0,40}\b(news|updates?|happening|price|weather|score)\b\s*(?:about|on)?\s*/i, "")
      .trim()
      .replace(/[.?!]+\s*$/, "");
    if (query) return { kind: "search", query };
  }
  return null;
}
