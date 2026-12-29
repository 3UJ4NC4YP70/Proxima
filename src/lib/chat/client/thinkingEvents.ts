/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/** A user-facing activity in the inline thinking timeline. */
export type ThinkingEventKind = "thinking" | "search" | "tool";
export type ThinkingEventStatus =
  "streaming" | "complete" | "error" | "stopped";

export type ThinkingEvent = {
  /** Stable for the lifetime of one streamed message. */
  id: string;
  /** Optional idempotency key for updates to an existing activity. */
  key?: string;
  kind: ThinkingEventKind;
  /** The row label. Thinking rows are labelled by the renderer. */
  label: string;
  /** Public summary text, or a safe, user-facing activity detail. */
  text?: string;
  status: ThinkingEventStatus;
  durationMs?: number;
};

export type ThinkingEventInput = {
  id?: string;
  key?: string;
  kind: ThinkingEventKind;
  label: string;
  text?: string;
  status?: ThinkingEventStatus;
  durationMs?: number;
};

/** The subset of UiMessage needed to adapt older/transient messages. */
export type ThinkingStreamMessage = {
  thinkingEvents?: ThinkingEvent[];
  reasoningSummary?: string;
  statusMessage?: string;
  pendingApproval?: { title: string; toolName: string; detail?: string };
  status?: "streaming" | "error" | "stopped";
  thoughtMs?: number;
  latencyMs?: number | null;
};

function cleanLabel(label: string, kind: ThinkingEventKind): string {
  const fallback =
    kind === "thinking" ? "Thinking..." : kind === "search" ? "Search" : "Tool";
  return label.replace(/\s+/g, " ").trim().slice(0, 240) || fallback;
}

function nextEventId(events: ThinkingEvent[], kind: ThinkingEventKind): string {
  let sequence = events.length + 1;
  let id = `${kind}-${sequence}`;
  while (events.some((event) => event.id === id)) {
    sequence += 1;
    id = `${kind}-${sequence}`;
  }
  return id;
}

function finiteDuration(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

export function createThinkingEvent(
  events: ThinkingEvent[],
  input: ThinkingEventInput,
): ThinkingEvent {
  const event: ThinkingEvent = {
    id: input.id || nextEventId(events, input.kind),
    kind: input.kind,
    label: cleanLabel(input.label, input.kind),
    status: input.status ?? "complete",
  };
  if (input.key) event.key = input.key;
  if (input.text !== undefined) event.text = input.text;
  const duration = finiteDuration(input.durationMs);
  if (duration !== undefined) event.durationMs = duration;
  return event;
}

/** Append an event, or update it in place when its stable key/id is supplied. */
export function upsertThinkingEvent(
  events: ThinkingEvent[],
  input: ThinkingEventInput,
): ThinkingEvent[] {
  const index = events.findIndex(
    (event) =>
      (input.key !== undefined && event.key === input.key) ||
      (input.id !== undefined && event.id === input.id),
  );
  if (index < 0) return [...events, createThinkingEvent(events, input)];

  const current = events[index]!;
  const updated: ThinkingEvent = {
    ...current,
    kind: input.kind,
    label: cleanLabel(input.label, input.kind),
    status: input.status ?? current.status,
  };
  if (input.text !== undefined) updated.text = input.text;
  const duration = finiteDuration(input.durationMs);
  if (duration !== undefined) updated.durationMs = duration;
  if (input.key) updated.key = input.key;
  const next = [...events];
  next[index] = updated;
  return next;
}

/**
 * Append provider-owned summary text to the current thinking entry. A new
 * entry starts after another activity or after the previous thought finished.
 */
export function appendThinkingText(
  events: ThinkingEvent[],
  text: string,
): ThinkingEvent[] {
  if (!text) return events;
  const current = events.at(-1);
  if (current?.kind === "thinking" && current.status === "streaming") {
    const next = [...events];
    next[next.length - 1] = { ...current, text: (current.text ?? "") + text };
    return next;
  }
  return [
    ...events,
    createThinkingEvent(events, {
      kind: "thinking",
      label: "Thinking...",
      text,
      status: "streaming",
    }),
  ];
}

/** Complete active thinking before recording a real search/tool activity. */
export function appendActivityEvent(
  events: ThinkingEvent[],
  input: ThinkingEventInput,
): ThinkingEvent[] {
  if (input.kind === "thinking")
    return appendThinkingText(events, input.text ?? "");
  const completed = completeActivityEvents(events, "complete");
  return upsertThinkingEvent(completed, input);
}

export function completeThinkingEvents(
  events: ThinkingEvent[],
  status: Exclude<ThinkingEventStatus, "streaming"> = "complete",
  durationMs?: number,
): ThinkingEvent[] {
  const duration = finiteDuration(durationMs);
  return events.map((event) =>
    event.kind === "thinking" && event.status === "streaming"
      ? {
          ...event,
          status,
          ...(duration !== undefined ? { durationMs: duration } : {}),
        }
      : event,
  );
}

export function completeActivityEvents(
  events: ThinkingEvent[],
  status: Exclude<ThinkingEventStatus, "streaming"> = "complete",
  durationMs?: number,
): ThinkingEvent[] {
  const duration = finiteDuration(durationMs);
  return events.map((event) =>
    event.status === "streaming"
      ? {
          ...event,
          status,
          ...(event.kind === "thinking" && duration !== undefined
            ? { durationMs: event.durationMs ?? duration }
            : {}),
        }
      : event,
  );
}

/** Reuse the existing first-answer timing as a fallback for completed rows. */
export function setThinkingDuration(
  events: ThinkingEvent[],
  durationMs: number,
): ThinkingEvent[] {
  const duration = finiteDuration(durationMs);
  if (duration === undefined) return events;
  // The first answer can arrive after a search/tool row has already closed the
  // preceding thought. Target the latest thought, not every earlier entry.
  const index = events.findLastIndex((event) => event.kind === "thinking");
  if (index < 0 || events[index]!.durationMs !== undefined) return events;
  return events.map((event, eventIndex) =>
    eventIndex === index ? { ...event, durationMs: duration } : event,
  );
}

export function updateActivityEvent(
  events: ThinkingEvent[],
  key: string,
  status: Exclude<ThinkingEventStatus, "streaming">,
): ThinkingEvent[] {
  return events.map((event) =>
    event.key === key ? { ...event, status } : event,
  );
}

/**
 * Adapt messages created before the timeline existed. Raw `reasoning` is
 * deliberately absent: only provider-owned public summaries enter this UI.
 */
export function thinkingEventsFromMessage(
  message: ThinkingStreamMessage,
): ThinkingEvent[] {
  if (message.thinkingEvents?.length) return message.thinkingEvents;
  const events: ThinkingEvent[] = [];
  const streaming = message.status === "streaming";

  if (message.reasoningSummary?.trim()) {
    events.push({
      id: "legacy-summary",
      kind: "thinking",
      label: "Thinking...",
      text: message.reasoningSummary,
      status: streaming ? "streaming" : "complete",
      ...(message.thoughtMs !== undefined
        ? { durationMs: message.thoughtMs }
        : {}),
    });
  }
  const legacyActivity = thinkingActivityFromStatus(message.statusMessage);
  if (legacyActivity) {
    events.push(
      createThinkingEvent(events, {
        ...legacyActivity,
        id: "legacy-status",
        status: streaming ? "streaming" : "complete",
      }),
    );
  }
  if (message.pendingApproval) {
    events.push({
      id: "legacy-approval",
      kind: "tool",
      label: message.pendingApproval.title,
      text: message.pendingApproval.toolName,
      status: "stopped",
    });
  }

  if (events.length === 0 && streaming) {
    events.push({
      id: "legacy-thinking",
      kind: "thinking",
      label: "Thinking...",
      text: "",
      status: "streaming",
    });
  } else if (events.length === 0 && message.thoughtMs !== undefined) {
    events.push({
      id: "legacy-thinking",
      kind: "thinking",
      label: "Thinking...",
      text: "",
      status: "complete",
      durationMs: message.thoughtMs,
    });
  }
  return events;
}

/**
 * The existing status channel already carries a few genuine tool operations.
 * Accept only those explicit shapes; planning/verifying prose is not activity.
 */
export function thinkingActivityFromStatus(
  message?: string,
): ThinkingEventInput | undefined {
  if (!message) return undefined;
  const isCommand = message.startsWith("$ ");
  const isFileOperation =
    /^Writing file \d+ of \d+: \S/.test(message) ||
    /^Continuing \S+\.[A-Za-z0-9]+…$/.test(message);
  if (!isCommand && !isFileOperation) return undefined;
  return {
    key: `status:${message}`,
    kind: "tool",
    label: message,
    status: "streaming",
  };
}

export function formatThoughtDuration(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `Thought for ${seconds} second${seconds === 1 ? "" : "s"}`;
}

export function thinkingEntryLabel(
  event: ThinkingEvent,
  thoughtMs?: number,
  latencyMs?: number | null,
): string {
  if (event.kind !== "thinking") return event.label;
  if (event.label === "Reasoning") return event.label;
  if (event.status === "streaming") return "Thinking...";
  const duration = event.durationMs ?? thoughtMs ?? latencyMs ?? undefined;
  return duration === undefined || !Number.isFinite(duration)
    ? "Thought"
    : formatThoughtDuration(duration);
}
