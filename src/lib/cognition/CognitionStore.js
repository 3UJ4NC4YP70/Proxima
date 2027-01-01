/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CognitionStore — the immutable, session-scoped state container for the
 * Cognition system. It owns the reducer that turns normalised events into
 * snapshots, plus the snapshot projection that computes elapsed time and the
 * set of currently-active tool ids.
 *
 * The store never performs I/O and never touches the DOM. It is the single
 * place where "what the viewport should show" is derived, which keeps the
 * render layer a pure consumer of snapshots.
 */
import {
  appendCognitionActivity,
  appendCognitionSummary,
  MAX_COGNITION_ACTIVITIES,
  normalizeCognitionActivity,
  normalizeCognitionSummary,
  safeCognitionLabel,
} from "./SharedHelpers.js";

/** Create a fresh, empty store state for a session. */
export function createCognitionState({ sessionId = null, startedAt = null } = {}) {
  return {
    sessionId,
    status: "idle",
    activities: [],
    summary: "",
    reasoning: "",
    startedAt,
    endedAt: null,
    elapsedMs: 0,
    error: null,
    revision: 0,
  };
}

/** Compute the ids of tools that are currently running (not completed/failed). */
function activeToolIds(activities) {
  const active = new Map();
  for (const activity of activities) {
    if (!activity.toolId) continue;
    if (activity.status === "completed" || activity.status === "failed") {
      active.delete(activity.id);
    } else {
      active.set(activity.id, activity.toolId);
    }
  }
  return [...new Set([...active.values()].filter(Boolean))];
}

/** Project a raw state into the public snapshot shape the viewport consumes. */
export function selectCognitionSnapshot(state, now = Date.now()) {
  const running = state.status === "thinking" || state.status === "responding";
  const elapsedMs =
    running && state.startedAt !== null
      ? Math.max(0, now - state.startedAt)
      : state.elapsedMs;
  return {
    ...state,
    activities: state.activities,
    summary: normalizeCognitionSummary(state.summary),
    reasoning: normalizeCognitionSummary(state.reasoning),
    activeToolIds: activeToolIds(state.activities),
    elapsedMs,
  };
}

/**
 * Pure reducer shared by the session clock and the event engine.
 * Accepts only normalised events; unknown events are ignored so a stray
 * payload can never corrupt the snapshot.
 */
export function cognitionReducer(state, event) {
  if (!event || typeof event.type !== "string") return state;
  switch (event.type) {
    case "start": {
      const startedAt = event.startedAt ?? event.now ?? Date.now();
      return {
        ...state,
        status: "thinking",
        activities: [],
        summary: "",
        startedAt,
        endedAt: null,
        elapsedMs: 0,
        error: null,
        revision: state.revision + 1,
      };
    }
    case "activity": {
      if (state.status === "complete" || state.status === "cancelled" || state.status === "error") {
        return state;
      }
      const activity = normalizeCognitionActivity(event.activity);
      if (!activity) return state;
      return {
        ...state,
        status: state.status === "responding" ? "responding" : "thinking",
        activities: appendCognitionActivity(state.activities, activity, MAX_COGNITION_ACTIVITIES),
        revision: state.revision + 1,
      };
    }
    case "summary": {
      if (state.status === "complete" || state.status === "cancelled" || state.status === "error") {
        return state;
      }
      if (typeof event.text !== "string" || !event.text) return state;
      const summary = appendCognitionSummary(
        state.summary,
        event.text,
        Number.isFinite(event.maximum) ? event.maximum : 2_000,
      );
      if (!summary) return state;
      // A summary replaces reasoning: the viewport shows the cleaner public
      // summary, so the raw reasoning fallback is dropped.
      return { ...state, summary, reasoning: "", revision: state.revision + 1 };
    }
    case "reasoning": {
      // Reasoning is a fallback: only accumulated when there is no summary.
      // Once a summary arrives, reasoning text is cleared so the viewport
      // shows the cleaner public summary instead.
      if (state.status === "complete" || state.status === "cancelled" || state.status === "error") {
        return state;
      }
      if (typeof event.text !== "string" || !event.text) return state;
      const reasoning = appendCognitionSummary(
        state.reasoning,
        event.text,
        Number.isFinite(event.maximum) ? event.maximum : 4_000,
      );
      if (!reasoning) return state;
      // If a summary is already present, reasoning is redundant — drop it.
      if (state.summary) return state;
      return { ...state, reasoning, revision: state.revision + 1 };
    }
    case "respond":
      return state.status === "thinking"
        ? { ...state, status: "responding", revision: state.revision + 1 }
        : state;
    case "complete": {
      const endedAt = event.endedAt ?? event.now ?? Date.now();
      const elapsedMs = Number.isFinite(event.elapsedMs)
        ? Math.max(0, event.elapsedMs)
        : state.startedAt === null
          ? 0
          : Math.max(0, endedAt - state.startedAt);
      return {
        ...state,
        status: "complete",
        endedAt,
        elapsedMs,
        revision: state.revision + 1,
      };
    }
    case "error":
      return {
        ...state,
        status: "error",
        endedAt: event.endedAt ?? event.now ?? Date.now(),
        error: event.error
          ? { code: safeCognitionLabel(event.code || "error", 64) }
          : null,
        revision: state.revision + 1,
      };
    case "cancel":
      return {
        ...state,
        status: "cancelled",
        endedAt: event.endedAt ?? event.now ?? Date.now(),
        revision: state.revision + 1,
      };
    case "reset":
      return createCognitionState({ sessionId: state.sessionId, startedAt: event.startedAt ?? null });
    default:
      return state;
  }
}
