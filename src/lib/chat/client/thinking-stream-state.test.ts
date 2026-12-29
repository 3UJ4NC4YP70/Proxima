/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  chatReducer,
  DRAFT,
  initialChatState,
  type UiMessage,
} from "./chat-state";

const createdAt = "2026-12-27T00:00:00.000Z";
const assistant: UiMessage = {
  id: "ai",
  role: "assistant",
  content: "",
  attachments: null,
  latencyMs: null,
  complete: false,
  createdAt,
  status: "streaming",
  phase: "thinking",
  dreamActive: true,
};

function start() {
  const state = initialChatState({
    sessions: [],
    nextCursor: null,
    activeId: null,
    activePage: null,
  });
  return chatReducer(state, { type: "sendStart", key: DRAFT, assistant });
}

function message(state: ReturnType<typeof start>) {
  return state.conversations[DRAFT].messages[0]!;
}

describe("thinking stream state", () => {
  it("keeps chronological events through answer completion", () => {
    let state = start();
    state = chatReducer(state, {
      type: "reasoning-summary",
      key: DRAFT,
      id: "ai",
      text: "Public summary",
    });
    state = chatReducer(state, {
      type: "thinking-activity",
      key: DRAFT,
      id: "ai",
      event: {
        key: "search-1",
        kind: "search",
        label: 'Searched for "potato"',
        status: "streaming",
      },
    });
    state = chatReducer(state, {
      type: "thinking-activity",
      key: DRAFT,
      id: "ai",
      event: {
        key: "search-1",
        kind: "search",
        label: 'Searched for "potato"',
        status: "complete",
        durationMs: 20,
      },
    });
    state = chatReducer(state, {
      type: "thought",
      key: DRAFT,
      id: "ai",
      ms: 1200,
    });
    state = chatReducer(state, {
      type: "append",
      key: DRAFT,
      id: "ai",
      text: "Answer",
    });
    state = chatReducer(state, {
      type: "done",
      key: DRAFT,
      id: "ai",
      newId: "saved-ai",
      latencyMs: 2000,
      text: "Answer",
    });

    expect(message(state)).toMatchObject({
      id: "saved-ai",
      content: "Answer",
      status: undefined,
    });
    expect(message(state).thinkingEvents?.map((event) => event.kind)).toEqual([
      "thinking",
      "search",
    ]);
    expect(message(state).thinkingEvents?.[0]).toMatchObject({
      status: "complete",
      durationMs: 1200,
      text: "Public summary",
    });
  });

  it("turns only real status operations into tool rows", () => {
    let state = start();
    state = chatReducer(state, {
      type: "phase",
      key: DRAFT,
      id: "ai",
      phase: "thinking",
      message: "$ npm test",
    });
    expect(message(state).thinkingEvents?.at(-1)).toMatchObject({
      kind: "tool",
      label: "$ npm test",
      status: "streaming",
    });
    const count = message(state).thinkingEvents?.length;
    state = chatReducer(state, {
      type: "phase",
      key: DRAFT,
      id: "ai",
      phase: "thinking",
      message: "Planning task steps…",
    });
    expect(message(state).thinkingEvents).toHaveLength(count!);
  });

  it("closes active rows when the user stops", () => {
    let state = start();
    state = chatReducer(state, {
      type: "reasoning-summary",
      key: DRAFT,
      id: "ai",
      text: "Public summary",
    });
    state = chatReducer(state, { type: "stopped", key: DRAFT, id: "ai" });
    expect(message(state).thinkingEvents?.[0]).toMatchObject({
      status: "stopped",
      text: "Public summary",
    });
  });
});
