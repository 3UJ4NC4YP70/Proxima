import {
  appendThinkingActivity,
  appendThinkingSummary,
  MAX_THINKING_ACTIVITIES,
  normalizeThinkingActivity,
  normalizeThinkingSummary,
  safeThinkingLabel,
} from "./ThinkingUtils.js";

export function createThinkingState({ sessionId = null, startedAt = null } = {}) {
  return {
    sessionId,
    status: "idle",
    activities: [],
    summary: "",
    startedAt,
    endedAt: null,
    elapsedMs: 0,
    error: null,
    revision: 0,
  };
}

function activeToolIds(activities) {
  const active = new Map();
  for (const activity of activities) {
    if (!activity.toolId) continue;
    if (activity.status === "completed" || activity.status === "failed") active.delete(activity.id);
    else active.set(activity.id, activity.toolId);
  }
  return [...new Set([...active.values()].filter(Boolean))];
}

export function selectThinkingSnapshot(state, now = Date.now()) {
  const running = state.status === "thinking" || state.status === "responding";
  const elapsedMs = running && state.startedAt !== null
    ? Math.max(0, now - state.startedAt)
    : state.elapsedMs;
  return {
    ...state,
    activities: state.activities,
    summary: normalizeThinkingSummary(state.summary),
    activeToolIds: activeToolIds(state.activities),
    elapsedMs,
  };
}

/** Pure reducer shared by the session clock and the event engine. */
export function thinkingReducer(state, event) {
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
      const activity = normalizeThinkingActivity(event.activity);
      if (!activity) return state;
      return {
        ...state,
        status: state.status === "responding" ? "responding" : "thinking",
        activities: appendThinkingActivity(state.activities, activity, MAX_THINKING_ACTIVITIES),
        revision: state.revision + 1,
      };
    }
    case "summary": {
      if (state.status === "complete" || state.status === "cancelled" || state.status === "error") {
        return state;
      }
      if (typeof event.text !== "string" || !event.text) return state;
      const summary = appendThinkingSummary(
        state.summary,
        event.text,
        Number.isFinite(event.maximum) ? event.maximum : 2_000,
      );
      if (!summary) return state;
      return { ...state, summary, revision: state.revision + 1 };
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
        error: event.error ? { code: safeThinkingLabel(event.code || "error", 64) } : null,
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
      return createThinkingState({ sessionId: state.sessionId, startedAt: event.startedAt ?? null });
    default:
      return state;
  }
}
