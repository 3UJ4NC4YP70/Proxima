"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FrameBatcher } from "@/lib/chat/client/frame-batcher";
import { thinkingReducedMotion } from "@/lib/thinking/ThinkingAccessibility";

const EMPTY_RENDER = { text: "", chunk: "", revision: 0 };
const IMMEDIATE_DELTA_CHARACTERS = 32;

function shouldReduceMotion() {
  return (
    thinkingReducedMotion() ||
    (typeof document !== "undefined" && document.documentElement.dataset.fx === "static")
  );
}

/**
 * Provider-owned public summary only; never a raw reasoning field.
 *
 * The first snapshot appears with a soft fade. Small appended deltas appear
 * immediately; larger bursts use the same frame batcher as answer text, so
 * they become a steady stream instead of a jump. Replacement snapshots stay
 * immediate.
 */
export function ThinkingSummary({ summary = "", className = "", streaming = true, onTextChange }) {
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
      shouldReduceMotion() ||
      (!hadPendingText && delta.length <= IMMEDIATE_DELTA_CHARACTERS)
    ) {
      batcher.flush();
    }
  }, [value, streaming, getBatcher, showImmediate]);

  useEffect(() => {
    if ((!streaming || shouldReduceMotion()) && batcherRef.current) {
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
    <p className={`thinking-viewport__text thinking-summary ${className}`.trim()}>
      <span>{prefix}</span>
      {chunk ? (
        <span key={rendered.revision} className="thinking-summary__chunk">
          {chunk}
        </span>
      ) : null}
    </p>
  );
}

export default ThinkingSummary;
