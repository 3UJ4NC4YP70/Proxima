"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  ArrowClockwise,
  Brain,
  CaretDown,
  Check,
  Copy,
  DownloadSimple,
  FileCode,
  FileText,
  ImageSquare,
  Lightbulb,
  ListChecks,
  Planet,
  Play,
  SpeakerHigh,
  TerminalWindow,
  TextAlignLeft,
  WarningCircle,
} from "@phosphor-icons/react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { memo, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { MODE_CONFIG } from "@/lib/ai/modes";
import type { UiMessage } from "@/lib/chat/client/chat-state";
import { extractGeneratedFiles, type GeneratedFile } from "@/lib/chat/client/code-bundle";
import { hasUnclosedCodeFence } from "@/lib/chat/client/markdown-blocks";
import { formatBytes } from "@/lib/chat/client/files";
import { cn } from "@/lib/cn";
import { EASE } from "@/lib/motion/tokens";
import { api } from "@/lib/chat/client/api";
import { site } from "@/lib/site";
import { useCopy } from "./use-copy";

// Markdown + its parser load the first time a reply is shown (not on page load).
const Markdown = dynamic(() => import("./markdown"), {
  loading: () => <div className="h-5 w-40 animate-pulse rounded-md bg-surface-hover" aria-hidden />,
});

export const MessageItem = memo(function MessageItem({
  message,
  projectFiles,
  onRetry,
  onApproveStep,
  canRetry,
  speaking,
  onRead,
  onQuickAction,
  onOpenSandbox,
}: {
  message: UiMessage;
  /** Cumulative generated project files merged from earlier turns + this reply. */
  projectFiles?: GeneratedFile[];
  onRetry: (id: string) => void;
  onApproveStep?: (id: string) => void;
  canRetry: boolean;
  /** This reply is being read aloud right now. */
  speaking?: boolean;
  onRead?: (id: string, text: string) => void;
  onQuickAction?: (instruction: string) => void;
  onOpenSandbox?: (files: GeneratedFile[]) => void;
}) {
  return message.role === "user" ? (
    <UserMessage message={message} />
  ) : (
    <AssistantMessage
      message={message}
      projectFiles={projectFiles}
      onRetry={onRetry}
      onApproveStep={onApproveStep}
      canRetry={canRetry}
      speaking={speaking}
      onRead={onRead}
      onQuickAction={onQuickAction}
      onOpenSandbox={onOpenSandbox}
    />
  );
});

function UserMessage({ message }: { message: UiMessage }) {
  const attachments = message.attachments ?? [];
  const pictures = attachments.filter((file) => file.kind === "image" && file.url);
  const files = attachments.filter((file) => file.kind !== "image");

  return (
    <m.div
      className="flex justify-end"
      initial={message.fresh ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE }}
    >
      <div className="flex max-w-[92%] flex-col items-end gap-2 sm:max-w-[80%]">
        {pictures.length > 0 && (
          <ul className="flex flex-wrap justify-end gap-2" aria-label="Attached pictures">
            {pictures.map((picture) => (
              <li key={picture.imageId ?? picture.url}>
                <a
                  href={picture.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Open ${picture.name ?? "picture"} in a new tab`}
                  className="block overflow-hidden rounded-2xl border border-line bg-surface-hover"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={picture.url}
                    alt={picture.name ?? "Attached picture"}
                    width={picture.width ?? 512}
                    height={picture.height ?? 512}
                    loading="lazy"
                    decoding="async"
                    className="max-h-44 w-auto max-w-[min(15rem,62vw)] object-cover sm:max-h-56 sm:max-w-[min(18rem,70vw)]"
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {files.length > 0 && (
          <ul className="flex flex-wrap justify-end gap-1.5" aria-label="Attached files">
            {files.map((file) => (
              <li
                key={file.name}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-hover px-3 py-1 text-xs font-semibold text-muted"
              >
                <FileText weight="bold" className="size-3.5" aria-hidden />
                <span className="max-w-40 truncate">{file.name}</span>
                <span className="text-subtle">· {formatBytes(file.size)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="message-text rounded-3xl rounded-br-lg bg-inverse px-3.5 py-2 text-[13.5px] leading-relaxed font-black tracking-tight break-words whitespace-pre-wrap text-on-inverse shadow-glow sm:px-4 sm:py-2.5 sm:text-[14.5px]">
          <span className="sr-only">You said: </span>
          {message.content}
        </div>
      </div>
    </m.div>
  );
}

function AssistantMessage({
  message,
  projectFiles,
  onRetry,
  onApproveStep,
  canRetry,
  speaking,
  onRead,
  onQuickAction,
  onOpenSandbox,
}: {
  message: UiMessage;
  projectFiles?: GeneratedFile[];
  onRetry: (id: string) => void;
  onApproveStep?: (id: string) => void;
  canRetry: boolean;
  speaking?: boolean;
  onRead?: (id: string, text: string) => void;
  onQuickAction?: (instruction: string) => void;
  onOpenSandbox?: (files: GeneratedFile[]) => void;
}) {
  const streaming = message.status === "streaming";
  const waiting = streaming && !message.content;
  const { copied, copy } = useCopy();
  const [zipping, setZipping] = useState(false);
  // Reply actions (read aloud / copy / regenerate / simplify / checklist)
  // stay hidden until the message itself is clicked or tapped.
  const [actionsVisible, setActionsVisible] = useState(false);

  const toggleActions = (event: ReactMouseEvent<HTMLDivElement>) => {
    // Clicks on controls or links keep their own behaviour, and an active
    // text selection (copying by hand) must never toggle the row.
    if ((event.target as HTMLElement).closest("button, a, input, textarea, select")) return;
    if (window.getSelection()?.toString().trim()) return;
    setActionsVisible((visible) => !visible);
  };
  const done = !message.status && Boolean(message.content);
  // A reply that ends inside a fence was cut off. Offer the one action that
  // actually helps, instead of leaving half a file on screen.
  const cutOffCode = done && hasUnclosedCodeFence(message.content);
  const generatedFiles = useMemo(() => {
    if (!done) return [];
    if (projectFiles && projectFiles.length > 0) return projectFiles;
    return extractGeneratedFiles(message.content);
  }, [done, message.content, projectFiles]);
  const pictures = (message.attachments ?? []).filter(
    (file) => file.kind === "image" && file.imageId && file.url,
  );
  // While Cloudflare is making the picture this turn shows an image-shaped
  // skeleton where the result is about to land — never "Thinking" text.
  const pendingImage = message.imagePending;

  const downloadZip = async () => {
    if (!generatedFiles.length || zipping) return;
    setZipping(true);
    try {
      const { downloadFilesAsZip } = await import("@/lib/chat/client/zip");
      downloadFilesAsZip(
        generatedFiles.map((f) => ({ path: f.path, content: f.content })),
        "proxima-code-project.zip",
      );
    } finally {
      setZipping(false);
    }
  };

  return (
    <m.div
      className="flex gap-2.5 sm:gap-3"
      initial={message.fresh ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE }}
      onClick={toggleActions}
      // Keyboard users tab into the message content first; reveal the
      // actions then so the buttons can receive focus at all.
      onFocusCapture={() => setActionsVisible(true)}
    >
      <div
        aria-hidden
        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-hover text-[var(--accent-text)] sm:size-8"
      >
        <Planet weight="fill" className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex min-w-0 items-center gap-2 text-[10px] font-bold tracking-[0.16em] text-subtle uppercase">
          <span className="shrink-0">{site.shortName}</span>
          <span className="sr-only">{message.status === "error" ? " error:" : " replied:"}</span>
          {message.mode && message.mode !== "thinking" && message.status !== "error" && (
            // Nowrap + shrink-0: on a narrow phone a squeezed badge used to
            // wrap "Analyze" one letter per line.
            <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.12em] whitespace-nowrap text-muted">
              {MODE_CONFIG[message.mode].label}
            </span>
          )}
        </p>

        {pictures.length > 0 && (
          <div className="mb-3 flex flex-col gap-3">
            {pictures.map((picture) => (
              <figure
                key={picture.imageId ?? picture.url}
                className="group overflow-hidden rounded-3xl border border-line bg-surface-hover/45 shadow-panel transition-shadow duration-300 hover:shadow-glow"
              >
                <a
                  href={picture.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block overflow-hidden bg-surface-solid"
                  aria-label={`Open ${picture.name ?? "generated picture"} in a new tab`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={picture.url}
                    alt={picture.name ?? "Generated picture"}
                    width={picture.width ?? 1024}
                    height={picture.height ?? 1024}
                    loading="lazy"
                    decoding="async"
                    className="max-h-[min(32rem,58svh)] w-full object-contain motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover:scale-[1.015]"
                  />
                </a>
                <figcaption className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted">
                    <ImageSquare
                      weight="fill"
                      className="size-3.5 shrink-0 text-[var(--accent-text)]"
                      aria-hidden
                    />
                    <span className="truncate">{picture.name ?? "AI picture"}</span>
                  </span>
                  <a
                    href={picture.url}
                    download
                    className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-hover/70 px-3 text-xs font-bold text-muted transition-[background-color,color,border-color] duration-200 hover:border-[var(--accent-soft)] hover:bg-surface-hover hover:text-fg"
                  >
                    <DownloadSimple weight="bold" className="size-4" aria-hidden />
                    Download
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        {pendingImage ? (
          <ImageGeneratingSkeleton width={pendingImage.width} height={pendingImage.height} />
        ) : waiting ? (
          <Thinking phase={message.phase} message={message.statusMessage} mode={message.mode} />
        ) : (
          <>{message.content && <Markdown content={message.content} streaming={streaming} />}</>
        )}

        {streaming && message.filePreview && (
          <LiveCodeDraftCard path={message.filePreview.path} text={message.filePreview.text} />
        )}

        {streaming && message.content && message.statusMessage && (
          message.statusMessage.startsWith("$ ") ? (
            <div className="mt-3">
              <LiveCommandTicker command={message.statusMessage.slice(2)} />
            </div>
          ) : (
            <p role="status" className="mt-3 text-sm text-muted">
              {message.statusMessage}
            </p>
          )
        )}
        {streaming && message.content && <span className="stream-caret" aria-hidden />}

        {cutOffCode && (
          <div
            role="status"
            className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-sm sm:flex-row sm:items-center"
          >
            <WarningCircle weight="fill" className="size-5 shrink-0 text-amber-500" aria-hidden />
            <p className="flex-1 font-semibold">This answer stopped in the middle of the code.</p>
            {onQuickAction && (
              <ActionButton
                onClick={() =>
                  onQuickAction(
                    "Your previous answer stopped in the middle of a code block. Continue exactly where it stopped, do not repeat any code already written, and finish the code block.",
                  )
                }
                disabled={!canRetry}
                label="Continue"
              />
            )}
          </div>
        )}

        {message.usedMemory?.length ? <MemoryUsed memories={message.usedMemory} /> : null}

        {message.reasoning && <ReasoningBlock text={message.reasoning} streaming={streaming} />}

        {message.status === "error" && message.error && (
          <div
            role="alert"
            className="mt-3 flex flex-col gap-3 rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-4 text-sm sm:flex-row sm:items-center"
          >
            <WarningCircle weight="fill" className="size-5 shrink-0 text-red-500" aria-hidden />
            <p className="flex-1 font-semibold">{message.error.message}</p>
            {message.error.retryable && (
              <ActionButton onClick={() => onRetry(message.id)} disabled={!canRetry} label="Try again" />
            )}
          </div>
        )}

        {message.pendingApproval && (
          <div
            role="status"
            className="glass-card mt-3 flex flex-col gap-3 rounded-2xl p-4 text-sm sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <p className="font-extrabold text-fg">Approval required</p>
              <p className="mt-0.5 text-xs text-muted">
                {message.pendingApproval.title}{" "}
                <span className="glass-pill ml-1 inline-block rounded-full px-2 py-0.5 font-mono text-[10px] text-fg">
                  {message.pendingApproval.toolName}
                </span>
              </p>
              {message.pendingApproval.detail && (
                <code className="mt-2 block break-words rounded-lg bg-surface-hover px-2 py-1 text-xs text-fg">
                  {message.pendingApproval.detail}
                </code>
              )}
            </div>
            {onApproveStep && (
              <button
                type="button"
                disabled={!canRetry}
                onClick={() => onApproveStep(message.id)}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-inverse px-4 text-xs font-extrabold text-on-inverse transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Approve &amp; continue
              </button>
            )}
          </div>
        )}

        {message.status === "stopped" && !message.pendingApproval && (
          <div className="mt-3 flex items-center gap-3 text-xs font-bold text-subtle">
            <span>Stopped</span>
            <ActionButton onClick={() => onRetry(message.id)} disabled={!canRetry} label="Regenerate" />
          </div>
        )}

        {done && generatedFiles.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl glass-card px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl glass-pill text-fg">
                <FileCode weight="bold" className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-fg">
                  {generatedFiles.length === 1
                    ? generatedFiles[0]!.path
                    : `${generatedFiles.length} code files ready`}
                </p>
                {generatedFiles.length > 1 && (
                  <p className="truncate font-mono text-[11px] text-subtle">
                    {generatedFiles
                      .slice(0, 3)
                      .map((f) => f.path)
                      .join(" · ")}
                    {generatedFiles.length > 3 ? ` +${generatedFiles.length - 3} more` : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenSandbox && (
                <button
                  type="button"
                  onClick={() => onOpenSandbox(generatedFiles)}
                  aria-label="Open generated code in sandbox"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full glass-pill px-3 text-xs font-extrabold text-fg transition-colors duration-200 hover:border-[var(--glass-border-strong)] hover:bg-surface-hover"
                >
                  <Play weight="fill" className="size-3.5 text-[var(--accent-text)]" aria-hidden />
                  <span>Sandbox</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void downloadZip()}
                disabled={zipping}
                aria-label="Download generated code files as zip"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-inverse px-3 text-xs font-extrabold text-on-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <DownloadSimple weight="bold" className="size-3.5" aria-hidden />
                <span>{zipping ? "Zipping…" : "Download .zip"}</span>
              </button>
            </div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {done && (
            <m.div
              initial={{ opacity: 0, y: -2 }}
              animate={{ opacity: actionsVisible ? 1 : 0, y: actionsVisible ? 0 : -2 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              // Hidden until the message is clicked/tapped. Inert keeps the
              // buttons out of the tab order and hit-testing while invisible;
              // layout space is preserved so messages never jump.
              inert={!actionsVisible}
              aria-hidden={!actionsVisible}
              className={cn(
                "mt-1.5 flex flex-wrap items-center gap-0.5 text-subtle",
                !actionsVisible && "pointer-events-none",
              )}
            >
              {onRead && (
                <button
                  type="button"
                  onClick={() => onRead(message.id, message.content)}
                  aria-label={speaking ? "Stop reading this reply" : "Read this reply aloud"}
                  title={speaking ? "Stop reading" : "Read aloud"}
                  className={cn(
                    "inline-flex size-11 items-center justify-center rounded-lg transition-[color,background-color] duration-200 hover:bg-surface-hover hover:text-fg pointer-fine:size-9",
                    speaking && "text-[var(--accent-text)]",
                  )}
                >
                  <SpeakerHigh
                    weight={speaking ? "fill" : "bold"}
                    className={cn("size-4", speaking && "animate-pulse")}
                    aria-hidden
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => copy(message.content)}
                aria-label={copied ? "Reply copied" : "Copy reply"}
                title="Copy reply"
                className="inline-flex size-11 items-center justify-center rounded-lg transition-[color,background-color] duration-200 hover:bg-surface-hover hover:text-fg pointer-fine:size-9"
              >
                {copied ? (
                  <Check weight="bold" className="size-4 text-emerald-500" aria-hidden />
                ) : (
                  <Copy weight="bold" className="size-4" aria-hidden />
                )}
              </button>
              <button
                type="button"
                onClick={() => onRetry(message.id)}
                disabled={!canRetry}
                aria-label="Regenerate reply"
                title="Regenerate"
                className="inline-flex size-11 items-center justify-center rounded-lg transition-[color,background-color,transform] duration-200 hover:bg-surface-hover hover:text-fg active:rotate-180 disabled:opacity-30 pointer-fine:size-9"
              >
                <ArrowClockwise weight="bold" className="size-4" aria-hidden />
              </button>
              {onQuickAction && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onQuickAction("Explain your last answer more simply, with a short example.")
                    }
                    aria-label="Explain this more simply"
                    title="Simplify"
                    className="inline-flex size-11 items-center justify-center rounded-lg transition-[color,background-color] duration-200 hover:bg-surface-hover hover:text-fg pointer-fine:size-9"
                  >
                    <Lightbulb weight="bold" className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickAction("Turn your last answer into a short, practical checklist.")}
                    aria-label="Turn this answer into a checklist"
                    title="Make a checklist"
                    className="inline-flex size-11 items-center justify-center rounded-lg transition-[color,background-color] duration-200 hover:bg-surface-hover hover:text-fg pointer-fine:size-9"
                  >
                    <ListChecks weight="bold" className="size-4" aria-hidden />
                  </button>
                </>
              )}
              {message.latencyMs != null && (
                <span
                  className="hidden px-1 font-mono text-[11px] min-[360px]:inline"
                  title="Time the engine took to answer"
                >
                  {(message.latencyMs / 1000).toFixed(message.latencyMs < 10_000 ? 2 : 1)}s
                </span>
              )}
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </m.div>
  );
}

/** Small provenance chip with a direct "Forget this" action for each note. */
function MemoryUsed({ memories }: { memories: { id: string; text: string }[] }) {
  const [forgotten, setForgotten] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const forget = async (id: string) => {
    setError(null);
    try {
      await api.forgetMemory(id);
      setForgotten((current) => [...current, id]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't forget that note.");
    }
  };

  const visible = memories.filter((memory) => !forgotten.includes(memory.id));
  if (!visible.length) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Memory used in this reply">
      {visible.map((memory) => (
        <span
          key={memory.id}
          className="inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface-hover px-3 py-1.5 text-xs text-muted"
        >
          <Brain weight="bold" className="size-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden />
          <span className="max-w-48 truncate">Memory used: {memory.text}</span>
          <button
            type="button"
            onClick={() => void forget(memory.id)}
            className="shrink-0 font-extrabold text-fg underline underline-offset-2 hover:text-[var(--accent-text)]"
            aria-label={`Forget this: ${memory.text}`}
          >
            Forget this
          </button>
        </span>
      ))}
      {error && (
        <span className="text-xs text-red-500" role="status">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * The picture is on its way: a shimmering viewfinder placeholder with the
 * same shape and caption bar as the finished figure, so the result swaps
 * in without the chat jumping. No visible words — screen readers get one
 * calm status line.
 */
function ImageGeneratingSkeleton({ width, height }: { width: number; height: number }) {
  const safeWidth = Math.max(1, Math.round(width || 1024));
  const safeHeight = Math.max(1, Math.round(height || 1024));
  // Width follows the result's own proportions under the same 32rem height
  // cap as the finished picture, instead of squashing into a wide banner.
  const maxWidthRem = Math.min(36, (32 * safeWidth) / safeHeight);
  return (
    <figure
      className="mb-3 overflow-hidden rounded-3xl border border-line bg-surface-hover/45 shadow-panel"
      aria-busy="true"
      aria-label="Creating your image"
    >
      <div className="flex justify-center bg-surface-solid">
        <div
          className="skeleton image-skeleton relative flex w-full items-center justify-center overflow-hidden"
          style={{
            aspectRatio: `${safeWidth} / ${safeHeight}`,
            maxWidth: `min(100%, ${maxWidthRem.toFixed(2)}rem)`,
            // Same height cap as the finished picture (see the <img> above).
            maxHeight: "min(32rem, 58svh)",
          }}
        >
          {/* Viewfinder corners: the picture is being framed. */}
          <span
            className="absolute top-3 left-3 size-5 rounded-tl-md border-t-2 border-l-2 border-[var(--accent)]/50"
            aria-hidden
          />
          <span
            className="absolute top-3 right-3 size-5 rounded-tr-md border-t-2 border-r-2 border-[var(--accent)]/50"
            aria-hidden
          />
          <span
            className="absolute bottom-3 left-3 size-5 rounded-bl-md border-b-2 border-l-2 border-[var(--accent)]/50"
            aria-hidden
          />
          <span
            className="absolute right-3 bottom-3 size-5 rounded-br-md border-b-2 border-r-2 border-[var(--accent)]/50"
            aria-hidden
          />
          <div className="relative z-10 flex flex-col items-center gap-2.5" aria-hidden>
            <span className="flex size-14 items-center justify-center rounded-2xl border border-line bg-surface-solid/70 shadow-glow backdrop-blur-md">
              <ImageSquare
                weight="bold"
                className="size-7 animate-pulse text-[var(--accent-text)] motion-reduce:animate-none"
              />
            </span>
            <span className="thinking-dots">
              <span />
              <span />
              <span />
            </span>
          </div>
          <span className="image-skeleton__bar" aria-hidden />
        </div>
      </div>
      <figcaption
        className="flex items-center justify-between gap-2 border-t border-line px-3 py-2"
        aria-hidden
      >
        <span className="skeleton h-3 w-36 max-w-[50%] rounded-full" />
        <span className="skeleton h-9 w-24 shrink-0 rounded-full" />
      </figcaption>
      <span className="sr-only" role="status">
        Creating your image…
      </span>
    </figure>
  );
}

/**
 * The wait before the first word, in the Arena style: a theme-tinted orb, the
 * word "Thinking" with a light sweeping through it, three softly pulsing dots
 * and a live seconds counter. Screen readers hear one calm sentence instead of
 * the decoration. Once the reply starts this block simply goes away — no
 * filler status sentences are left behind in the conversation.
 */
function Thinking({
  phase,
  message,
  mode,
}: {
  phase?: UiMessage["phase"];
  message?: string;
  mode?: UiMessage["mode"];
}) {
  const reduced = useReducedMotion();
  const waking = phase === "waking";
  const label = mode ? MODE_CONFIG[mode].waiting : "Thinking";
  const [seconds, setSeconds] = useState(0);

  // A live counter, so a slow cold start feels like progress instead of a hang.
  useEffect(() => {
    if (reduced) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [reduced]);

  const isLiveCommand = Boolean(message && message.startsWith("$ "));

  return (
    <div className="flex flex-col gap-2 py-1.5" role="status" aria-live="polite">
      <span className="sr-only">
        {isLiveCommand ? `Running command ${message?.slice(2)}` : "Waiting for a reply"}
      </span>
      <div className="flex items-center gap-2.5" aria-hidden>
        <span className="thinking-orb" />
        <span className="thinking-label text-sm">
          {isLiveCommand ? "Running command" : label}
        </span>
        <span className="thinking-dots">
          <span />
          <span />
          <span />
        </span>
        {seconds > 0 && <span className="font-mono text-[11px] text-subtle tabular-nums">{seconds}s</span>}
      </div>
      {isLiveCommand && message ? (
        <LiveCommandTicker command={message.slice(2)} />
      ) : waking ? null : message ? (
        <p className="max-w-md text-xs leading-relaxed text-muted">{message}</p>
      ) : null}
    </div>
  );
}

/**
 * Sleek live-streaming code draft card matching CodeBlock aesthetics, with
 * automatic mobile line wrapping, one-tap Wrap toggle, and smooth auto-scroll
 * so multi-file coding flows continuously instead of jumping in bursts.
 */
function LiveCodeDraftCard({ path, text }: { path: string; text: string }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [wrapped, setWrapped] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 639px)").matches : false,
  );

  useEffect(() => {
    const el = preRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);

  return (
    <m.section
      aria-label={`Draft of ${path}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      className="code-block my-4 overflow-hidden rounded-2xl border border-line bg-surface-hover/65 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-hover py-1.5 pr-1.5 pl-3.5 sm:pl-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex size-2 shrink-0" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
          </span>
          <span className="truncate font-mono text-[11px] font-bold text-fg">
            Writing {path}
            <span className="ml-1.5 font-sans font-semibold text-subtle">· draft, not saved yet</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setWrapped((prev) => !prev)}
          aria-pressed={wrapped}
          aria-label={wrapped ? "Disable code line wrap" : "Wrap code lines"}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors",
            wrapped ? "bg-surface text-fg" : "text-muted hover:text-fg",
          )}
        >
          <TextAlignLeft weight="bold" className="size-3.5" aria-hidden />
          <span>{wrapped ? "Wrapped" : "Wrap"}</span>
        </button>
      </div>
      <pre
        ref={preRef}
        className={cn(
          "max-h-96 overflow-y-auto p-3.5 text-[12.5px] leading-relaxed sm:p-4 sm:text-[13px]",
          wrapped ? "overflow-x-hidden whitespace-pre-wrap break-words" : "overflow-x-auto whitespace-pre",
        )}
        data-lenis-prevent
      >
        <code>{text}</code>
        <span className="stream-caret" aria-hidden />
      </pre>
    </m.section>
  );
}

/**
 * Animated frosted command ticker showing each command Proxima executes live
 * with a smooth blur + fade transition between consecutive commands.
 */
function LiveCommandTicker({ command }: { command: string }) {
  const reduced = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex max-w-full items-center gap-2.5 overflow-hidden rounded-2xl glass-card px-3.5 py-2"
    >
      <span className="relative flex size-2.5 shrink-0 items-center justify-center" aria-hidden>
        {!reduced && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75" />
        )}
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      <TerminalWindow weight="bold" className="size-4 shrink-0 text-emerald-500" aria-hidden />
      <div className="min-w-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={command}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6, filter: "blur(5px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: "blur(5px)" }}
            transition={{ duration: 0.28, ease: EASE }}
            className="flex min-w-0 items-center gap-1.5 font-mono text-xs"
          >
            <span className="shrink-0 font-bold text-emerald-500">$</span>
            <span className="thinking-label truncate font-semibold text-fg">{command}</span>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * The model's private reasoning, collapsed. It only exists in the message when
 * the user turned on Settings → Show reasoning, and it is never saved.
 */
function ReasoningBlock({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <details className="group/reasoning mt-3 rounded-2xl glass-card px-3.5 py-2.5">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-bold text-subtle select-none [&::-webkit-details-marker]:hidden">
        <CaretDown
          weight="bold"
          className="size-3.5 transition-transform duration-300 group-open/reasoning:rotate-180"
          aria-hidden
        />
        Reasoning
        {streaming && <span className="ml-1 text-[10px] font-medium opacity-70">in progress</span>}
      </summary>
      <p className="mt-2 max-h-64 overflow-y-auto text-xs leading-relaxed whitespace-pre-wrap text-subtle">
        {text}
      </p>
    </details>
  );
}

function ActionButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-surface-hover px-4 text-xs font-extrabold text-fg",
        "transition-[background-color,opacity] duration-200 hover:bg-surface disabled:opacity-40",
      )}
    >
      <ArrowClockwise weight="bold" className="size-4" aria-hidden /> {label}
    </button>
  );
}
