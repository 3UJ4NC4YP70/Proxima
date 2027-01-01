"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ActivityFeed — the scrollable content area of the Thinking viewport. It
 * renders the provider-owned public summary (streamed in with a soft fade-in)
 * and, when there is no summary, the real activity timeline. It accepts only
 * public, user-safe text; private reasoning never reaches this component.
 *
 * The feed exposes scroll + text-change callbacks so the parent can auto-follow
 * the latest content without this component knowing about layout.
 */
import { forwardRef, memo, useCallback, useEffect, useRef, useState } from "react";
import { FrameBatcher } from "@/lib/chat/client/frame-batcher";
import { shouldReduceCognitionMotion } from "@/lib/cognition/AccessibilityController";
import { FadeMask } from "./FadeMask";
import { ProgressSequence } from "./ProgressSequence";

const EMPTY_RENDER = { text: "", chunk: "", revision: 0 };
const IMMEDIATE_DELTA_CHARACTERS = 32;

/**
 * Provider-owned public summary only; never a raw reasoning field.
 *
 * The first snapshot appears with a soft fade. Small appended deltas appear
 * immediately; larger bursts use the same frame batcher as answer text, so
 * they become a steady stream instead of a jump. Replacement snapshots stay
 * immediate.
 */
function StreamingSummary({ summary = "", streaming = true, onTextChange }) {
  const value = typeof summary === "string" ? summary : "";
  const [rendered, setRendered] = useState(() =>
    value.trim() ? { text: value, chunk: value, revision: 1 } : EMPTY_RENDER,
  );
  const sourceRef = useRef(value);
  const batcherRef = useRef(null);
  const revisionRef = useRef(value.trim() ? 1 : 0);
  const onTextChangeRef = useRef(onTextChange);

  const showImmediate = useCallback((text) => {
    revisionRef.current += 1;
    setRendered({ text, chunk: text, revision: revisionRef.current });
  }, []);

  const appendChunk = useCallback((chunk) => {
    revisionRef.current += 1;
    const revision = revisionRef.current;
    setRendered((current) => ({
      text: current.text + chunk,
      chunk,
      revision,
    }));
  }, []);

  const getBatcher = useCallback(() => {
    if (!batcherRef.current) batcherRef.current = new FrameBatcher(appendChunk);
    return batcherRef.current;
  }, [appendChunk]);

  useEffect(() => {
    const previous = sourceRef.current;
    if (value === previous) return;

    if (previous && (!value.startsWith(previous) || value.length <= previous.length)) {
      batcherRef.current?.dispose();
      batcherRef.current = null;
      sourceRef.current = value;
      showImmediate(value);
      return;
    }

    sourceRef.current = value;
    const delta = value.slice(previous.length);
    if (!delta) return;
    const batcher = getBatcher();
    const hadPendingText = batcher.pendingLength > 0;
    batcher.push(delta);
    if (
      !streaming ||
      shouldReduceCognitionMotion() ||
      (!hadPendingText && delta.length <= IMMEDIATE_DELTA_CHARACTERS)
    ) {
      batcher.flush();
    }
  }, [value, streaming, getBatcher, showImmediate]);

  useEffect(() => {
    if ((!streaming || shouldReduceCognitionMotion()) && batcherRef.current) {
      batcherRef.current.flush();
    }
  }, [streaming]);

  useEffect(() => () => batcherRef.current?.dispose(), []);

  useEffect(() => {
    onTextChangeRef.current = onTextChange;
  }, [onTextChange]);

  useEffect(() => {
    if (rendered.text) onTextChangeRef.current?.(rendered.text);
  }, [rendered.text]);

  if (!value.trim()) return null;

  const chunk = rendered.chunk;
  const prefix = rendered.text.slice(0, Math.max(0, rendered.text.length - chunk.length));
  return (
    <p className="cognition-feed__text">
      <span>{prefix}</span>
      {chunk ? (
        <span key={rendered.revision} className="cognition-feed__chunk">
          {chunk}
        </span>
      ) : null}
    </p>
  );
}

/** Scrollable public activity stream. No private reasoning is accepted here. */
export const ActivityFeed = memo(
  forwardRef(function ActivityFeed(
    {
      activities = [],
      summary = "",
      reasoning = "",
      text,
      streaming = true,
      hasAnswer = false,
      onScroll,
      onTextChange,
    },
    ref,
  ) {
    const hasText = typeof text === "string" && text.length > 0;
    // Reasoning is a fallback: it only renders when there is no summary text.
    const displayText = hasText ? text : summary.trim() ? summary : reasoning;
    const hasSummary = typeof summary === "string" && summary.trim().length > 0;
    const hasActivities = Array.isArray(activities) && activities.length > 0;
    const empty = !hasText && !hasSummary && !reasoning.trim() && !hasActivities;
    return (
      <div
        ref={ref}
        className="cognition-feed"
        data-lenis-prevent
        role="region"
        aria-label="Thinking details"
        aria-hidden={hasAnswer || undefined}
        tabIndex={hasAnswer ? -1 : 0}
        onScroll={onScroll}
      >
        <div className="cognition-feed__content">
          <StreamingSummary
            summary={displayText}
            streaming={streaming}
            onTextChange={onTextChange}
          />
          {!hasText && hasActivities ? <ProgressSequence activities={activities} /> : null}
          {empty ? <div className="cognition-feed__placeholder" aria-hidden="true" /> : null}
        </div>
        {streaming && !hasAnswer ? <FadeMask /> : null}
      </div>
    );
  }),
);

export default ActivityFeed;
