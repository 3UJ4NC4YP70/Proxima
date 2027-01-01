"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { Check, Copy, TextAlignLeft } from "@phosphor-icons/react";
import { Fragment, memo, useEffect, useState } from "react";
import { languageLabel, normalizeLanguage } from "@/lib/chat/client/code-languages";
import { cn } from "@/lib/cn";
import { useCopy } from "./use-copy";

/** Languages rendered as a real terminal: dark surface, prompt-aware lines. */
const SHELL_LANGUAGES = new Set(["bash", "powershell"]);

export type ShellLine =
  | { kind: "cmd"; userHost?: string; path?: string; glyph: string; text: string }
  | { kind: "out"; text: string }
  | { kind: "comment"; text: string };

/**
 * A phone-friendly code block with language label, Wrap toggle, and Copy button.
 *  - Auto-wraps long lines on mobile viewports (< 640px) so phone users never
 *    have to scroll sideways, with a one-tap Wrap toggle on both mobile & desktop.
 *  - Colouring loads on demand once the block finishes streaming (`live = false`)
 *    so live streaming stays 60fps smooth with zero layout stutter.
 */
export const CodeBlock = memo(function CodeBlock({
  code,
  language: rawLanguage,
  live = false,
}: {
  code: string;
  language?: string | null;
  live?: boolean;
}) {
  const language = normalizeLanguage(rawLanguage);
  const { copied, copy } = useCopy();
  const [highlighted, setHighlighted] = useState<{ key: string; html: string } | null>(null);
  // Default to wrapped on phones automatically; user can toggle anytime.
  const [wrapped, setWrapped] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 639px)").matches : false,
  );
  const key = `${language}:${code}`;
  const isShell = language !== null && SHELL_LANGUAGES.has(language);

  useEffect(() => {
    if (live || !language || SHELL_LANGUAGES.has(language)) return;
    let cancelled = false;
    import("@/lib/chat/client/highlight")
      .then(({ highlight }) => {
        const html = highlight(code, language);
        if (!cancelled && html) setHighlighted({ key, html });
      })
      .catch(() => {
        /* colouring is optional — plain code still shows */
      });
    return () => {
      cancelled = true;
    };
  }, [code, language, live, key]);

  const html = !live && highlighted?.key === key ? highlighted.html : null;

  return (
    <figure
      className={cn(
        "code-block group/code my-4 overflow-hidden rounded-lg border animate-[fade-up_0.28s_var(--ease-premium)_both]",
        isShell ? "code-shell border-white/10" : "border-line bg-well",
      )}
    >
      <figcaption
        className={cn(
          "flex items-center justify-between gap-2 border-b py-1 pr-1.5 pl-3.5 sm:pl-4",
          isShell ? "border-white/10 bg-[var(--term-head)]" : "border-line bg-plate",
        )}
      >
        <span
          className={cn(
            "truncate font-mono text-[10.5px] font-medium tracking-[0.14em] uppercase",
            isShell ? "text-[var(--term-faint)]" : "text-subtle",
          )}
        >
          {languageLabel(language)}
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setWrapped((prev) => !prev)}
            aria-pressed={wrapped}
            aria-label={wrapped ? "Disable code line wrap" : "Wrap code lines"}
            title={wrapped ? "Unwrap lines" : "Wrap lines"}
            className={cn(
              "inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-[color,background-color] duration-200 pointer-fine:h-8",
              wrapped
                ? isShell
                  ? "bg-white/10 text-white"
                  : "bg-surface text-fg shadow-xs"
                : isShell
                  ? "text-[var(--term-dim)] hover:bg-white/10 hover:text-white"
                  : "text-muted hover:bg-surface-hover hover:text-fg",
            )}
          >
            <TextAlignLeft weight="bold" className="size-3.5" aria-hidden />
            <span>{wrapped ? "Wrapped" : "Wrap"}</span>
          </button>
          <button
            type="button"
            onClick={() => copy(code)}
            aria-label={copied ? "Code copied" : "Copy code"}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold pointer-fine:h-8",
              "transition-[color,background-color] duration-200",
              isShell
                ? "text-[var(--term-dim)] hover:bg-white/10 hover:text-white"
                : "text-muted hover:bg-surface-hover hover:text-fg",
            )}
          >
            {copied ? (
              <Check
                weight="bold"
                className={cn("size-3.5", isShell ? "text-[var(--term-green)]" : "text-emerald-500")}
                aria-hidden
              />
            ) : (
              <Copy weight="bold" className="size-3.5" aria-hidden />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </figcaption>
      <pre
        className={cn(
          "p-3.5 text-[12.5px] leading-relaxed sm:p-4 sm:text-[13px]",
          wrapped ? "overflow-x-hidden whitespace-pre-wrap break-words" : "overflow-x-auto whitespace-pre",
        )}
      >
        {isShell ? (
          <ShellCode code={code} />
        ) : html ? (
          <code className={`language-${language}`} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <code className={language ? `language-${language}` : undefined}>{code}</code>
        )}
      </pre>
    </figure>
  );
});

/** Splits a shell prompt line (`$ ls`, `me@mac:~$ ls`, `C:\\x>dir`) into its pieces. */
function matchShellPrompt(line: string): Extract<ShellLine, { kind: "cmd" }> | null {
  // user@host:path$ command  /  user@host$ command
  let m = line.match(/^([\w.+-]+@[\w.-]+)(?::([^\s$#]*))?([$#])(?:\s+(.*))?$/);
  if (m) {
    return {
      kind: "cmd",
      userHost: m[1],
      path: m[2] !== undefined ? `:${m[2]}` : undefined,
      glyph: m[3],
      text: m[4] ?? "",
    };
  }
  // user@host path$ command
  m = line.match(/^([\w.+-]+@[\w.-]+)\s+(\S*[$#])(?:\s+(.*))?$/);
  if (m) {
    const token = m[2];
    return {
      kind: "cmd",
      userHost: m[1],
      path: ` ${token.slice(0, -1)}`,
      glyph: token.slice(-1),
      text: m[3] ?? "",
    };
  }
  // C:\path>command  /  PS C:\path>command
  m = line.match(/^(PS\s*)?([A-Za-z]:\\.*?>)\s*(.*)$/);
  if (m) {
    return { kind: "cmd", path: `${m[1] ?? ""}${m[2].slice(0, -1)}`, glyph: ">", text: m[3] ?? "" };
  }
  // PS2 continuation prompt: "> command" / ">> command"
  m = line.match(/^(>>?)(?:\s+(.*))?$/);
  if (m) return { kind: "cmd", glyph: m[1], text: m[2] ?? "" };
  // Bare prompt glyph: "$ npm run dev"
  m = line.match(/^([$›❯➜»%])(?:\s+(.*))?$/);
  if (m) return { kind: "cmd", glyph: m[1], text: m[2] ?? "" };
  return null;
}

/**
 * Splits shell text into prompt / command / output / comment lines.
 * Sessions with prompts dim their output; plain scripts (no prompts at all)
 * stay all-command so they don't look greyed out.
 */
export function classifyShellLines(code: string): ShellLine[] {
  const lines = code.split("\n");
  const prompted = lines.some((line) => matchShellPrompt(line) !== null);
  let afterCommand = false;
  return lines.map((line) => {
    const prompt = matchShellPrompt(line);
    if (prompt) {
      afterCommand = true;
      return prompt;
    }
    if (/^\s*#/.test(line)) {
      afterCommand = false;
      return { kind: "comment", text: line };
    }
    if (prompted && !(afterCommand && /^\s+\S/.test(line))) {
      afterCommand = false;
      return { kind: "out", text: line };
    }
    return { kind: "cmd", glyph: "", text: line };
  });
}

/** Terminal-style rendering: coloured prompt, bright command, dimmed output. */
function ShellCode({ code }: { code: string }) {
  const lines = classifyShellLines(code);
  return (
    <code>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && "\n"}
          {line.kind === "cmd" ? (
            <>
              {line.userHost && <span className="shell-prompt-user">{line.userHost}</span>}
              {line.path && <span className="shell-prompt-path">{line.path}</span>}
              {line.glyph && <span className="shell-prompt-glyph">{line.glyph} </span>}
              <span className="shell-cmd">{line.text}</span>
            </>
          ) : line.kind === "comment" ? (
            <span className="shell-comment">{line.text}</span>
          ) : (
            <span className="shell-out">{line.text}</span>
          )}
        </Fragment>
      ))}
    </code>
  );
}
