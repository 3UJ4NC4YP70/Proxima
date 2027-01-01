"use client";

import { memo, useCallback, useEffect, useRef } from "react";
import { ThinkingScheduler } from "@/lib/thinking/ThinkingScheduler";
import ThinkingContainer from "./ThinkingContainer";
import ThinkingFooter from "./ThinkingFooter";
import ThinkingHeader from "./ThinkingHeader";
import ThinkingIndicator from "./ThinkingIndicator";
import ThinkingStream from "./ThinkingStream";

const FOLLOW_TOLERANCE_PX = 6;

/**
 * Arena-style compact Thinking viewport. All content comes from a thinking
 * snapshot or an explicitly supplied public text/summary; no fake activity is
 * generated while waiting for the first real event.
 */
export const ThinkingViewport = memo(function ThinkingViewport({
  snapshot,
  text,
  summary = "",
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
  if (!schedulerRef.current) schedulerRef.current = new ThinkingScheduler();

  const status = snapshot?.status ?? (hasAnswer ? "responding" : "thinking");
  const complete = status === "complete";
  const resolvedActivities = snapshot?.activities ?? activities ?? [];
  const resolvedSummary = snapshot?.summary ?? summary;
  const resolvedElapsed = snapshot?.elapsedMs ?? elapsedMs;
  const contentKey = `${snapshot?.revision ?? 0}\u0000${text ?? ""}\u0000${resolvedSummary}\u0000${resolvedActivities.length}`;
  const hidden =
    mode === "fast" ||
    (!streaming && !complete) ||
    status === "responding" ||
    status === "cancelled" ||
    status === "error" ||
    (hasAnswer && !complete);

  const followLatest = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !followRef.current) return;
    scroller.scrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }, []);

  const scheduleFollow = useCallback(() => {
    schedulerRef.current?.schedule(followLatest);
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
    <ThinkingContainer
      status={status}
      streaming={streaming && !complete}
      className={`${complete ? "thinking-viewport--complete" : ""} ${className}`.trim()}
    >
      {complete ? (
        <ThinkingFooter elapsedMs={resolvedElapsed} />
      ) : (
        <>
          <ThinkingHeader />
          <ThinkingStream
            ref={scrollerRef}
            activities={resolvedActivities}
            summary={resolvedSummary}
            text={text}
            streaming={streaming}
            hasAnswer={false}
            onScroll={handleScroll}
            onTextChange={scheduleFollow}
          />
          <ThinkingIndicator active className="thinking-viewport__activity-indicator" />
        </>
      )}
    </ThinkingContainer>
  );
});

export default ThinkingViewport;
