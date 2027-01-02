"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { ArrowDown } from "@phosphor-icons/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AnimatePresence, m } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConversationState } from "@/lib/chat/client/chat-state";
import { mergeGeneratedFilesFromHistory, type GeneratedFile } from "@/lib/chat/client/code-bundle";
import { MessageItem } from "./message-item";

const BOTTOM_THRESHOLD = 96; // px from the bottom that still counts as "at the bottom"
const LOAD_OLDER_AT = 400; // px from the top that loads older messages

/**
 * The scrolling conversation.
 *
 * Virtualized: only messages on (or near) the screen are in the page, so a
 * chat with 2,000 messages scrolls as smoothly as one with 5.
 *
 * Auto-scroll: follows new text ONLY while you're at the bottom, with a
 * continuous eased glide that re-reads the live bottom every frame, so
 * paced streaming text glides instead of jumping. Scroll up to read and
 * it stays put; a "Jump to latest" button appears. While the reply is
 * still only thinking (no text yet), height wobbles from the status
 * indicator don't move the viewport at all.
 */
export function MessageList({
  conversation,
  onRetry,
  onApproveStep,
  onLoadOlder,
  canRetry,
  pinSignal,
  speakingId,
  onRead,
  onQuickAction,
  onOpenSandbox,
}: {
  conversation: ConversationState;
  onRetry: (id: string) => void;
  onApproveStep?: (id: string) => void;
  onLoadOlder: () => void;
  canRetry: boolean;
  /** Changes when the user sends a message → jump to the bottom. */
  pinSignal: number;
  /** The reply currently being read aloud, if any. */
  speakingId?: string | null;
  /** Replay a finished reply with the browser voice. */
  onRead?: (id: string, text: string) => void;
  /** Ask Proxima to explain or check-list its last answer. */
  onQuickAction?: (instruction: string) => void;
  /** Open generated code files inside the live Proxima Sandbox. */
  onOpenSandbox?: (files: GeneratedFile[]) => void;
}) {
  const { messages } = conversation;
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const scrollAnimRef = useRef<number | null>(null);
  const positionedRef = useRef(false);
  const [showJump, setShowJump] = useState(false);

  // TanStack Virtual manages its own memoization (expected warning with React Compiler rules).
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (messages[i]?.role === "user" ? 72 : 160),
    getItemKey: (i) => messages[i]?.clientKey ?? messages[i]?.id ?? i,
    overscan: 6,
    paddingStart: 24,
    paddingEnd: 32,
  });

  const totalSize = virtualizer.getTotalSize();
  const last = messages.at(-1);
  const lastLength = last?.content.length ?? 0;
  // Thinking phase: the assistant bubble exists but has no text yet. Its
  // height corrections (virtualizer estimate→measure, status changes)
  // would otherwise nudge the viewport while you wait; following resumes
  // with the first streamed text.
  const thinkingOnly = !!last && last.role === "assistant" && last.status === "streaming" && !last.content;

  const stopScrollAnim = useCallback(() => {
    if (scrollAnimRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimRef.current);
      scrollAnimRef.current = null;
    }
  }, []);

  /** Instant positioning — first mount only; after that, motion glides. */
  const snapToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    stopScrollAnim();
    el.scrollTop = el.scrollHeight;
    positionedRef.current = true;
  }, [stopScrollAnim]);

  /**
   * Ease toward the live bottom each frame instead of jumping to it.
   * Streaming grows the target a line at a time; the lerp trails it
   * smoothly, so arriving text glides instead of sticking/jumping per
   * token. Stops itself when the reader scrolls away (atBottom flips).
   */
  const animateScrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      snapToBottom();
      return;
    }
    if (scrollAnimRef.current !== null) return; // already gliding; target re-reads live
    const step = () => {
      scrollAnimRef.current = null;
      const node = scrollRef.current;
      if (!node || !atBottom.current) return;
      const target = Math.max(0, node.scrollHeight - node.clientHeight);
      const delta = target - node.scrollTop;
      if (Math.abs(delta) <= 1) {
        node.scrollTop = target;
        return;
      }
      node.scrollTop += delta * 0.35;
      scrollAnimRef.current = window.requestAnimationFrame(step);
    };
    scrollAnimRef.current = window.requestAnimationFrame(step);
  }, [snapToBottom]);

  // Direct, no extra frame of lag: animateScrollToBottom de-dupes itself
  // while a glide is already running.
  const scheduleScrollToBottom = useCallback(() => {
    if (!positionedRef.current) {
      snapToBottom();
      return;
    }
    if (atBottom.current) animateScrollToBottom();
  }, [animateScrollToBottom, snapToBottom]);

  useEffect(() => stopScrollAnim, [stopScrollAnim]);

  // Any manual scroll gesture takes the wheel immediately: cancel the glide
  // (onScroll then flips atBottom if the reader actually left the bottom).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const cancel = () => stopScrollAnim();
    el.addEventListener("wheel", cancel, { passive: true });
    el.addEventListener("touchstart", cancel, { passive: true });
    return () => {
      el.removeEventListener("wheel", cancel);
      el.removeEventListener("touchstart", cancel);
    };
  }, [stopScrollAnim]);

  // Follow the conversation while pinned to the bottom (coalesced to one write
  // per animation frame so streaming over live video never thrashes layout).
  useEffect(() => {
    if (thinkingOnly) return;
    if (atBottom.current) scheduleScrollToBottom();
  }, [totalSize, lastLength, messages.length, thinkingOnly, scheduleScrollToBottom]);

  // A mobile keyboard shrinks the visual viewport without resizing the
  // layout, so no content change fires the follow effect above and the
  // latest messages hide behind the keyboard. While pinned to the
  // bottom, follow the visual viewport instead.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (atBottom.current) scheduleScrollToBottom();
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, [scheduleScrollToBottom]);

  // Sending a message always brings you to the bottom.
  useLayoutEffect(() => {
    if (pinSignal === 0) return;
    atBottom.current = true;
    if (!positionedRef.current) snapToBottom();
    else animateScrollToBottom();
  }, [pinSignal, snapToBottom, animateScrollToBottom]);

  // Older messages were added at the top: keep what you're reading in place.
  // Only the prepend commit needs the synchronous layout read/adjustment;
  // recording the height in a passive effect avoids forcing layout on every
  // streamed token while keeping the exact pre-prepend height available.
  const firstKey = messages[0]?.clientKey ?? messages[0]?.id;
  const previous = useRef<{ firstKey?: string; height: number }>({ height: 0 });
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prev = previous.current;
    if (prev.firstKey && firstKey !== prev.firstKey && !atBottom.current) {
      el.scrollTop += el.scrollHeight - prev.height;
    }
  }, [firstKey]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) previous.current = { firstKey, height: el.scrollHeight };
  });

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // While the smooth-follow glide runs, scroll events are its own writes:
    // don't let them unpin or resurrect the "Latest" button mid-flight.
    if (scrollAnimRef.current === null) {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      const pinned = distance < BOTTOM_THRESHOLD;
      atBottom.current = pinned;
      setShowJump((shown) => (shown === !pinned ? shown : !pinned));
    }
    if (el.scrollTop < LOAD_OLDER_AT && conversation.hasMore && !conversation.loadingOlder) onLoadOlder();
  }, [conversation.hasMore, conversation.loadingOlder, onLoadOlder]);

  // If the first page doesn't fill the screen, load older ones straight away.
  useEffect(() => {
    const el = scrollRef.current;
    if (
      el &&
      conversation.hasMore &&
      !conversation.loadingOlder &&
      el.scrollHeight <= el.clientHeight + LOAD_OLDER_AT
    ) {
      onLoadOlder();
    }
  }, [conversation.hasMore, conversation.loadingOlder, onLoadOlder, totalSize]);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        // Never inside a smooth-scroll (Lenis) wrapper: the chat scrolls natively.
        data-lenis-prevent
        onScroll={onScroll}
        className="h-full overflow-y-auto overscroll-contain [contain:layout_style] [overflow-anchor:none]"
        aria-label="Conversation"
        role="region"
        tabIndex={0}
      >
        <div className="relative w-full" style={{ height: totalSize }}>
          {virtualizer.getVirtualItems().map((item) => {
            const message = messages[item.index];
            if (!message) return null;
            const mergedFiles =
              message.role === "assistant" && !message.status && message.content.includes("```")
                ? mergeGeneratedFilesFromHistory(messages, item.index)
                : undefined;
            return (
              <div
                key={item.key}
                data-index={item.index}
                ref={virtualizer.measureElement}
                className="absolute top-0 left-0 w-full px-3 pb-4 sm:px-6 sm:pb-6"
                style={{ transform: `translateY(${item.start}px)` }}
              >
                <div className="mx-auto w-full max-w-3xl">
                  <MessageItem
                    message={message}
                    projectFiles={mergedFiles}
                    onRetry={onRetry}
                    onApproveStep={onApproveStep}
                    canRetry={canRetry}
                    speaking={speakingId === message.id}
                    onRead={onRead}
                    onQuickAction={onQuickAction}
                    onOpenSandbox={onOpenSandbox}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {conversation.loadingOlder && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center" role="status">
          <span className="glass-pill rounded-full px-3 py-1 text-xs font-bold text-muted">
            Loading older messages…
          </span>
        </div>
      )}

      <AnimatePresence>
        {showJump && (
          <m.button
            type="button"
            onClick={() => {
              atBottom.current = true;
              positionedRef.current = true;
              setShowJump(false);
              animateScrollToBottom();
            }}
            aria-label="Jump to latest message"
            initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 8, filter: "blur(6px)" }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            whileTap={{ scale: 0.95 }}
            className="glass-pill absolute bottom-4 left-1/2 inline-flex h-10 -translate-x-1/2 items-center gap-2 rounded-full px-4 text-xs font-bold shadow-glow"
          >
            <ArrowDown weight="bold" className="size-4" aria-hidden /> Latest
          </m.button>
        )}
      </AnimatePresence>
    </div>
  );
}
