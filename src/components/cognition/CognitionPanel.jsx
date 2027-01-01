"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CognitionPanel — the Arena.ai-style Thinking viewport. A compact, minimal
 * panel: a small brain header, a monospace public activity stream with a thin
 * left rule and soft bottom fade, a subtle pulsing dot underneath, and a
 * quiet "Thought for X seconds" completion line.
 *
 * All content comes from a cognition snapshot or an explicitly supplied public
 * text/summary. No fake activity is generated while waiting for the first real
 * event, and no private reasoning ever reaches this component.
 */
import { memo, useCallback, useEffect, useRef } from "react";
import { TaskScheduler } from "@/lib/cognition/TaskScheduler";
import { ViewportShell } from "./ViewportShell";
import { CognitionHeading } from "./CognitionHeading";
import { ActivityFeed } from "./ActivityFeed";
import { PulseIndicator } from "./PulseIndicator";
import { CompletionCaption } from "./CompletionCaption";

/** @typedef {{ snapshot?: object, text?: string, summary?: string, reasoning?: string, activities?: Array<object>, mode?: string, hasAnswer?: boolean, streaming?: boolean, elapsedMs?: number, className?: string }} CognitionPanelProps */

const FOLLOW_TOLERANCE_PX = 6;

/** @param {CognitionPanelProps} props */
function CognitionPanelImpl({
  snapshot,
  text,
  summary = "",
  reasoning = "",
  activities,
  mode,
  hasAnswer = false,
  streaming = true,
  elapsedMs = 0,
  className = "",
}) {
  const scrollerRef = useRef(null);
  const schedulerRef = useRef(null);
  const followRef = useRef(true);
  if (schedulerRef.current == null) schedulerRef.current = new TaskScheduler();

  const status = snapshot?.status ?? (hasAnswer ? "responding" : "thinking");
  const complete = status === "complete";
  const resolvedActivities = snapshot?.activities ?? activities ?? [];
  const resolvedSummary = snapshot?.summary ?? summary;
  const resolvedReasoning = snapshot?.reasoning ?? reasoning;
  const resolvedElapsed = snapshot?.elapsedMs ?? elapsedMs;
  // The panel stays visible whenever there is thinking content to show —
  // summary text, reasoning text, or activity entries. Hiding on "responding"
  // alone made the accumulated summary vanish the moment the first answer
  // token arrived.
  const hasThinkingContent =
    Boolean(resolvedSummary.trim()) ||
    Boolean(resolvedReasoning.trim()) ||
    resolvedActivities.length > 0;
  const contentKey = [
    snapshot?.revision ?? 0,
    text ?? "",
    resolvedSummary,
    resolvedReasoning,
    resolvedActivities.length,
  ].join("|");
  const hidden =
    mode === "fast" ||
    (!streaming && !complete) ||
    status === "cancelled" ||
    status === "error" ||
    (hasAnswer && !complete && !hasThinkingContent);

  const followLatest = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !followRef.current) return;
    scroller.scrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }, []);

  // Text-change scrolls are called from StreamingSummary's effect, after the
  // DOM is already committed. Running them through requestAnimationFrame adds
  // a one-frame lag, so the latest text stays hidden behind the fade mask.
  // Scroll synchronously here; the scheduler still handles snapshot-driven
  // scrolls (contentKey changes) which arrive outside a render cycle.
  const scheduleFollow = useCallback(() => {
    followLatest();
  }, [followLatest]);

  useEffect(() => {
    const scheduler = schedulerRef.current;
    if (hidden) scheduler?.cancel();
    else scheduler?.schedule(followLatest);
  }, [contentKey, hidden, followLatest]);

  useEffect(() => () => schedulerRef.current?.dispose(), []);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    followRef.current = distance <= FOLLOW_TOLERANCE_PX;
    if (followRef.current) scheduleFollow();
  }, [scheduleFollow]);

  if (hidden) return null;

  return (
    <ViewportShell
      status={status}
      streaming={streaming && !complete}
      complete={complete}
      className={className}
    >
      {complete ? (
        <CompletionCaption elapsedMs={resolvedElapsed} />
      ) : (
        <>
          <CognitionHeading />
          <ActivityFeed
            ref={scrollerRef}
            activities={resolvedActivities}
            summary={resolvedSummary}
            reasoning={resolvedReasoning}
            text={text}
            streaming={streaming}
            hasAnswer={false}
            onScroll={handleScroll}
            onTextChange={scheduleFollow}
          />
          <PulseIndicator active className="cognition-viewport__activity-indicator" />
        </>
      )}
    </ViewportShell>
  );
}

/** Arena-style compact Thinking viewport. */
export const CognitionPanel = memo(CognitionPanelImpl);

export default CognitionPanel;
