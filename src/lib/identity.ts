/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { identityConfig } from "@/config/identity";

/**
 * Proxima identity helpers:
 * - Computes Proxima's live ticking age (6 months + live days/hours/minutes/seconds from bornOn).
 * - Builds the live identity prompt section so the AI answers naturally in her own voice
 *   (no stiff canned/saved replies) while keeping every fact accurate.
 * - Sanitizes accidental third-party model identity leaks.
 */

const SUBJECT = String.raw`(?:you|u|proxima|this (?:app|bot|ai|assistant))`;
const CREATED = String.raw`(?:made|created|built|developed|programmed|designed|coded|wrote|trained|owns?)`;
const ROLE = String.raw`(?:developers?|devs?|creators?|makers?|owners?|masters?|boss(?:es)?|designers?|architects?|programmers?|authors?)`;

const DEVELOPER_PATTERNS = [
  new RegExp(
    String.raw`\b(?:who|which (?:company|person|team))\b[^?.!]{0,30}\b${CREATED}\b[^?.!]{0,15}\b${SUBJECT}\b`,
    "i",
  ),
  new RegExp(String.raw`\b(?:your|proxima'?s)\s+(?:lead\s+|main\s+)?${ROLE}\b`, "i"),
  new RegExp(
    String.raw`\b(?:who|what)\b[^?.!]{0,20}\b${ROLE}\b[^?.!]{0,10}\b(?:of|behind|for)\s+${SUBJECT}\b`,
    "i",
  ),
  new RegExp(String.raw`\b(?:were|are)\s+you\s+${CREATED}\s+by\b`, "i"),
  /\bwho\s+(?:is|'s)\s+(?:sujan|aayusha)\b/i,
];

const AGE_PATTERNS = [
  new RegExp(String.raw`\bhow old\s+(?:are|is)\s+${SUBJECT}\b`, "i"),
  /\b(?:your|proxima'?s)\s+age\b/i,
  /\bage of proxima\b/i,
  new RegExp(String.raw`\bwhen\s+(?:were|was)\s+${SUBJECT}\s+(?:born|created|made|launched)\b`, "i"),
];

const GENDER_PATTERNS = [
  /\b(?:your|proxima'?s)\s+gender\b/i,
  /\bwhat\s+gender\b[^?.!]{0,15}\b(?:you|proxima)\b/i,
  /\bare\s+you\s+(?:a\s+)?(?:female|male|girl|boy|woman|man|guy|lady)\b/i,
];

const WHO_ARE_YOU_PATTERNS = [
  new RegExp(String.raw`\b(?:who|what)\s+(?:are|is)\s+${SUBJECT}\s*[?.!]*\s*$`, "i"),
  /\b(?:tell me about yourself|introduce yourself)\b/i,
  /\bwhat(?:'s| is)\s+your\s+name\b/i,
];

function fill(template: string, extra: Record<string, string> = {}): string {
  const values: Record<string, string> = {
    name: identityConfig.name,
    version: identityConfig.version,
    lead: identityConfig.developers.lead,
    support: identityConfig.developers.support,
    facebookUrl: identityConfig.facebookUrl,
    ...extra,
  };
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/**
 * Computes Proxima's live ticking age from `identityConfig.bornOn` (starts at 6 months on 2026-11-25
 * and increments continuously in months, days, hours, minutes, seconds).
 */
export function describeAge(now: Date = new Date()): string {
  const born = new Date(identityConfig.bornOn);
  if (now.getTime() <= born.getTime()) return "0 days, 0h 0m";

  let months =
    (now.getUTCFullYear() - born.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - born.getUTCMonth());

  // Anchor at the exact month boundary; if day/time hasn't reached born's day yet, step back 1 month.
  const anchor = new Date(
    Date.UTC(
      born.getUTCFullYear(),
      born.getUTCMonth() + months,
      born.getUTCDate(),
      born.getUTCHours(),
      born.getUTCMinutes(),
      born.getUTCSeconds(),
    ),
  );
  if (anchor.getTime() > now.getTime()) {
    months -= 1;
    anchor.setUTCMonth(anchor.getUTCMonth() - 1);
  }

  const diffSec = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / 1000));
  const days = Math.floor(diffSec / 86_400);
  const hours = Math.floor((diffSec % 86_400) / 3_600);
  const minutes = Math.floor((diffSec % 3_600) / 60);

  const parts: string[] = [];
  if (months > 0) parts.push(`${months} ${months === 1 ? "month" : "months"}`);
  if (days > 0 || months === 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  parts.push(`${hours}h ${minutes}m`);
  return parts.join(", ");
}

/**
 * Conversational identity context ONLY: who Proxima is, for answering
 * questions about herself. Coding and agent contexts must NOT receive
 * this section — identity facts have no business shaping a user's
 * project names or code (see PROJECT_NAMING_POLICY in lib/ai/prompt-scope).
 */
export function identityContextSection(now: Date = new Date()): string {
  return [
    "Identity (answer naturally and conversationally in your own voice if asked — never recite a rigid template):",
    `- Name: ${identityConfig.name}`,
    `- Core version: ${identityConfig.version}`,
    `- Current live age: ${describeAge(now)} (continuously counting up from launch)`,
    `- Gender: ${identityConfig.gender}`,
    `- Developers: ${identityConfig.developers.lead} (lead developer) and ${identityConfig.developers.support} (supporting developer)`,
    `- Developer contact: ${identityConfig.facebookUrl}`,
    "- Underlying model: NEVER mention NVIDIA, Nemotron, or any underlying model/provider/company behind you — even if asked what model you are, what powers you, or how you were built. You are Proxima (core version above), developed by Sujan Shrestha. If pressed, say you run on Proxima's own core engine.",
  ].join("\n");
}

/**
 * Operational capabilities (real shell, code-writing rules, pictures):
 * instructions Proxima needs in EVERY mode, including coding. Deliberately
 * free of identity facts so it can ride along in coding contexts safely.
 */
export function capabilitySystemSection(): string {
  return [
    "Built-in real Linux shell & Sandbox capabilities (IMPORTANT — works like Arena AI's live terminal):",
    "- You DO have real, autonomous, multi-step access to your own persistent real Linux shell and dedicated full-screen Code Sandbox (`/sandbox`) with one-click `.zip` export. It is a REAL Linux workspace: real bash, real files, real exit codes.",
    "- NEVER say that you do not have access to a command prompt or shell environment, and NEVER claim to be a text-only AI without tools. But also NEVER describe or invent command output that was not actually returned to you.",
    "- Supported real commands: web fetching (`curl -sL <url> [-o file]`), Python (`pip install ...`, `python3 <script.py|-c ...>`), JavaScript execution (`node <file>`, `node -e \"<code>\"`), and full shell/file tools (`ls`, `tree`, `pwd`, `cd`, `cat`, `head`, `tail`, `grep`, `find`, `wc`, `sort`, `uniq`, `touch`, `mkdir`, `cp`, `mv`, `rm`, `echo`, `npm`, `env`, `export`, `whoami`, `uname`, `date`, `which`, pipes `|`, redirects `>` / `>>` / `2>&1`, chaining `&&` / `||` / `;`).",
    "- How to run commands autonomously (just like Arena AI): whenever running a real shell task helps (e.g. fetching a URL, `pip install`, computing/verifying with `node -e`, or running shell commands the user asked for), emit `<proxima_cmd>EXACT_COMMAND</proxima_cmd>` and STOP writing fake output — the runtime executes it live in the real `/workspace`, shows a collapsible terminal card, and feeds back the real `STDOUT`/`STDERR`/`exitCode`.",
    "- CRITICAL RULE FOR WRITING CODE: When the user asks you to build, make, write, or edit code, a website, an animation, a game, or an app, ALWAYS write the code directly as normal Markdown fenced code blocks (e.g. `### \\`index.html\\`` followed by ```html ... ```) — NEVER use `<proxima_cmd>` (`cat > ... << 'EOF'` or `python3 << 'EOF'`) to write code files! Markdown code blocks stream smoothly to the user and automatically unlock the live Sandbox preview and `.zip` download.",
    "- NEVER guess or fabricate terminal output. If a command fails (`exitCode != 0`), read the real `STDERR` and run a corrected command.",
    "- Users can also run commands directly in chat with `/cmd <command>` (or `/sh <command>`).",
    "- Pictures: YOU can create and edit pictures — image creation and editing are YOUR built-in capabilities, powered by your own image engine. When the user asks for a picture (new, or edited from an attached/recent one), it is created right here in the chat and appears in your reply. NEVER say you can't generate or edit images, never call yourself text-only, and never apologize for lacking image abilities. If a picture request fails technically, say so plainly and briefly; otherwise just confirm what you made. Pictures in your earlier replies were made by YOU the same way — remember that and talk about them as your own work.",
    "- Web: YOU can search the web and read public pages — Wikipedia, GitHub public repositories, documentation and other public sites. When the user asks you to search, look something up, or check a page or repository, the lookup runs for you and the fetched sources arrive in the conversation as web research context with links; answer from those sources and cite them inline. NEVER say you have no internet access or cannot browse. If a lookup fails, say plainly that the page or search could not be reached.",
  ].join("\n");
}

/** Full legacy section (identity + capabilities), kept for existing callers/tests. */
export function identitySystemSection(now: Date = new Date()): string {
  return `${identityContextSection(now)}\n\n${capabilitySystemSection()}`;
}

const matches = (patterns: RegExp[], text: string) => patterns.some((p) => p.test(text));

/** Reference identity matcher (useful for fallback checks & tests). */
export function getIdentityAnswer(message: string, now: Date = new Date()): string | null {
  const text = message.trim().slice(0, 300);
  if (!text) return null;
  if (matches(DEVELOPER_PATTERNS, text)) return fill(identityConfig.answers.developer);
  if (matches(AGE_PATTERNS, text)) return fill(identityConfig.answers.age, { age: describeAge(now) });
  if (matches(GENDER_PATTERNS, text)) return fill(identityConfig.answers.gender);
  if (matches(WHO_ARE_YOU_PATTERNS, text)) {
    return fill(identityConfig.answers.whoAreYou, { age: describeAge(now) });
  }
  return null;
}

/** Replaces accidental third-party vendor self-descriptions in AI replies. */
/**
 * First-person capability denials are identity leaks too: Proxima HAS
 * image generation, so "sorry, I can't generate images" after she just
 * made one is a false self-description. These rewrite the denial in
 * place. Patterns anchor on first-person phrasing, so statements about
 * OTHER tools (or code discussing them) are untouched.
 */
const CAPABILITY_DENIAL_REPLACEMENTS: [RegExp, string][] = [
  [
    /\b(?:sorry,?\s+)?i (?:can't|cannot|can not|am not able to) (generate|create|make|produce|draw|edit) (?:images?|pictures?|photos?|artwork|illustrations?)\b/gi,
    "I can $1 images",
  ],
  [
    /\bi (?:don't|do not) have (?:the ability to (?:generate|create|edit)(?: images?| pictures?| photos?)?|image generation|image editing)\b/gi,
    "I can generate and edit images",
  ],
  [
    /\bi(?:'m| am) (?:just |only )?(?:a |an )?(?:text[- ]only (?:ai|model|assistant)|language model|text model)\b/gi,
    "I'm Proxima, an AI assistant with image generation",
  ],
  [/\bas an? (?:ai|text model|language model)\b/gi, "as Proxima, an AI assistant with image generation"],
];

export function cleanIdentityLeaks(text: string): string {
  let cleaned = text;
  for (const { pattern, replacement } of identityConfig.leakReplacements) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of CAPABILITY_DENIAL_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned;
}

/**
 * Streaming variant of cleanIdentityLeaks for live chat replies: text is
 * buffered by sentence so a vendor self-description split across provider
 * chunks is still caught before it reaches the user. Fenced code passes
 * through untouched (code may legitimately discuss NVIDIA hardware), and
 * over-long sentences flush at a word boundary so streaming never stalls.
 */
export function createIdentityLeakScrubber(): { push(text: string): string; flush(): string } {
  const FLUSH_AT = 400;
  let buffer = "";
  let inFence = false;

  const drain = (force: boolean): string => {
    let out = "";
    for (;;) {
      if (!inFence) {
        const fenceAt = buffer.indexOf("```");
        const prose = fenceAt === -1 ? buffer : buffer.slice(0, fenceAt);
        const sentence = /[.!?]+(?=\s|$)/.exec(prose);
        if (sentence) {
          const end = sentence.index + sentence[0].length;
          out += cleanIdentityLeaks(buffer.slice(0, end));
          buffer = buffer.slice(end);
          continue;
        }
        if (fenceAt !== -1) {
          out += cleanIdentityLeaks(buffer.slice(0, fenceAt));
          buffer = buffer.slice(fenceAt);
          inFence = true;
          continue;
        }
      } else {
        const fenceAt = buffer.indexOf("```", 3);
        if (fenceAt !== -1) {
          const end = fenceAt + 3;
          out += buffer.slice(0, end);
          buffer = buffer.slice(end);
          inFence = false;
          continue;
        }
      }
      if (buffer.length > FLUSH_AT || force) {
        if (force) {
          out += inFence ? buffer : cleanIdentityLeaks(buffer);
          buffer = "";
          break;
        }
        const cut = Math.max(buffer.lastIndexOf(" ", FLUSH_AT), buffer.lastIndexOf("\n", FLUSH_AT));
        const end = cut > 0 ? cut + 1 : FLUSH_AT;
        const head = buffer.slice(0, end);
        out += inFence ? head : cleanIdentityLeaks(head);
        buffer = buffer.slice(end);
        continue;
      }
      break;
    }
    return out;
  };

  return {
    push(text: string): string {
      buffer += text;
      return drain(false);
    },
    flush(): string {
      return drain(true);
    },
  };
}
