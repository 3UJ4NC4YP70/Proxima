/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { ChatMode } from "@/lib/ai/modes";
import type { AttachmentMeta, ChatMessageDTO, MessagesPage, SessionSummary } from "../types";

/**
 * All chat data the /app screen shows, and every way it can change.
 * A "reducer" is a plain function (state, action) → new state, which makes
 * the logic easy to test without a browser.
 */
export const DRAFT = "draft"; // the "New Chat" that isn't saved until the first message

/** Public, transient viewport snapshot; never persisted with the answer. */
export type ThinkingSnapshot = {
  sessionId?: string;
  status?: "idle" | "thinking" | "responding" | "complete" | "cancelled" | "error";
  activities?: {
    id: string;
    kind: string;
    label: string;
    status: string;
    toolId?: string;
    toolName?: string;
  }[];
  summary?: string;
  reasoning?: string;
  startedAt?: number | null;
  endedAt?: number | null;
  elapsedMs?: number;
  error?: { code?: string } | null;
  activeToolIds?: string[];
};

export type UiMessage = ChatMessageDTO & {
  /** streaming = reply arriving, error = failed, stopped = user pressed Stop */
  status?: "streaming" | "error" | "stopped";
  /** Live unverified file content; never part of saved conversation text. */
  filePreview?: { path: string; text: string };
  /** Paused autonomous agent step waiting for explicit user approval. */
  pendingApproval?: { stepId: string; title: string; toolName: string; conversationId: string | null; detail?: string };
  error?: { code: string; message: string; retryable: boolean };
  /** Stable key for the list (the id changes when the server confirms the message). */
  clientKey?: string;
  /** Added during this visit → plays the blur-in animation once. */
  fresh?: boolean;
  /** The answer mode that produced this reply (fast / thinking / coding / analyze). */
  mode?: ChatMode;
  /** Real normalized activity from the thinking engine; transient UI state. */
  thinking?: ThinkingSnapshot;
  /** Memories the answer used (only when Memory is on) — shown as a small chip. */
  usedMemory?: { id: string; text: string }[];
  /** Attached file contents kept in memory so "Try again" can resend them. */
  outgoing?: { name: string; content: string }[];
  /** Pictures kept by id (the bytes stay on the server) so "Try again" can resend them. */
  outgoingImages?: { id: string }[];
  /**
   * Assistant placeholder shown while the image engine is creating/editing a
   * picture: the chat renders an image skeleton (sized like the result)
   * instead of "Thinking". Replaced by the saved server messages on success,
   * removed on failure — the picture endpoint saves both messages or neither.
   */
  imagePending?: { width: number; height: number };
};

const INCOMPLETE_REPLY_MESSAGE =
  "This reply was interrupted before it finished. Saved progress is preserved; try again to resume.";

function hydrateMessage(message: ChatMessageDTO): UiMessage {
  if (message.complete || message.role !== "assistant") return message;
  return {
    ...message,
    status: "error",
    error: { code: "interrupted", message: INCOMPLETE_REPLY_MESSAGE, retryable: true },
  };
}

export type ConversationState = {
  messages: UiMessage[];
  hasMore: boolean;
  nextBefore: string | null;
  status: "idle" | "loading" | "ready" | "error";
  loadingOlder: boolean;
};

export type ChatState = {
  sessions: SessionSummary[];
  nextCursor: string | null;
  conversations: Record<string, ConversationState>;
  activeKey: string;
  /** Conversation key with a reply in progress (one at a time). */
  streamingKey: string | null;
};

export const emptyConversation = (status: ConversationState["status"] = "ready"): ConversationState => ({
  messages: [],
  hasMore: false,
  nextBefore: null,
  status,
  loadingOlder: false,
});

export type ChatAction =
  | { type: "sessionsLoaded"; sessions: SessionSummary[]; nextCursor: string | null; append: boolean }
  | { type: "select"; key: string }
  | { type: "newChat" }
  | { type: "conversationLoading"; key: string }
  | { type: "conversationLoaded"; key: string; page: MessagesPage }
  | { type: "conversationFailed"; key: string }
  | { type: "olderLoading"; key: string }
  | { type: "olderLoaded"; key: string; page: MessagesPage | null }
  | { type: "sendStart"; key: string; user?: UiMessage; assistant: UiMessage; replaceId?: string }
  | { type: "imageStart"; key: string; user?: UiMessage; assistant?: UiMessage }
  | { type: "imageEnd"; key: string }
  | { type: "imageFailed"; key: string; userId?: string; assistantId?: string }
  | {
      type: "imageSent";
      key: string;
      conversationId: string;
      title: string;
      userMessage: ChatMessageDTO;
      assistantMessage: ChatMessageDTO;
      /** Optimistic placeholder ids to swap for the saved server messages. */
      pendingUserId?: string;
      pendingAssistantId?: string;
    }
  | {
      type: "meta";
      key: string;
      conversationId: string | null;
      title: string | null;
      answerMode?: ChatMode;
      userTempId?: string;
      userMessageId: string | null;
      retry?: boolean;
    }
  | { type: "append"; key: string; id: string; text: string }
  | { type: "filePreview"; key: string; id: string; path: string; text: string }
  | { type: "image"; key: string; id: string; attachment: AttachmentMeta }
  | { type: "thinking"; key: string; id: string; snapshot: ThinkingSnapshot }
  | {
      type: "done";
      key: string;
      id: string;
      newId: string | null;
      latencyMs: number;
      text?: string;
      usedMemory?: { id: string; text: string }[];
    }
  | { type: "failed"; key: string; id: string; error: { code: string; message: string; retryable: boolean } }
  | {
      type: "approvalRequired";
      key: string;
      id: string;
      approval: { stepId: string; title: string; toolName: string; conversationId: string | null };
    }
  | { type: "stopped"; key: string; id: string }
  | { type: "renamed"; id: string; title: string }
  | { type: "deleted"; id: string }
  | { type: "clearedAll" };

function updateConversation(
  state: ChatState,
  key: string,
  update: (c: ConversationState) => ConversationState,
): ChatState {
  const current = state.conversations[key];
  if (!current) return state;
  return { ...state, conversations: { ...state.conversations, [key]: update(current) } };
}

function updateMessage(
  state: ChatState,
  key: string,
  id: string,
  update: (m: UiMessage) => UiMessage,
): ChatState {
  return updateConversation(state, key, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === id ? update(m) : m)),
  }));
}

/** Moves a session to the top of the sidebar with fresh time/count. */
function touchSession(sessions: SessionSummary[], id: string, addMessages: number): SessionSummary[] {
  const found = sessions.find((s) => s.id === id);
  if (!found) return sessions;
  const updated = {
    ...found,
    messageCount: found.messageCount + addMessages,
    updatedAt: new Date().toISOString(),
  };
  return [updated, ...sessions.filter((s) => s.id !== id)];
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "sessionsLoaded": {
      const sessions = action.append
        ? [...state.sessions, ...action.sessions.filter((s) => !state.sessions.some((x) => x.id === s.id))]
        : action.sessions;
      return { ...state, sessions, nextCursor: action.nextCursor };
    }

    case "select":
      return {
        ...state,
        activeKey: action.key,
        conversations: state.conversations[action.key]
          ? state.conversations
          : { ...state.conversations, [action.key]: emptyConversation("loading") },
      };

    case "newChat": {
      // Keep a draft that is still streaming; otherwise start clean.
      const keep = state.streamingKey === DRAFT && state.conversations[DRAFT];
      return {
        ...state,
        activeKey: DRAFT,
        conversations: {
          ...state.conversations,
          [DRAFT]: keep ? state.conversations[DRAFT] : emptyConversation(),
        },
      };
    }

    case "conversationLoading":
      return {
        ...state,
        conversations: { ...state.conversations, [action.key]: emptyConversation("loading") },
      };

    case "conversationLoaded":
      return {
        ...state,
        conversations: {
          ...state.conversations,
          [action.key]: {
            ...emptyConversation(),
            ...action.page,
            messages: action.page.messages.map(hydrateMessage),
            status: "ready",
          },
        },
      };

    case "conversationFailed":
      return updateConversation(state, action.key, (c) => ({ ...c, status: "error" }));

    case "olderLoading":
      return updateConversation(state, action.key, (c) => ({ ...c, loadingOlder: true }));

    case "olderLoaded":
      return updateConversation(state, action.key, (c) =>
        action.page
          ? {
              ...c,
              loadingOlder: false,
              messages: [
                ...action.page.messages
                  .filter((m) => !c.messages.some((x) => x.id === m.id))
                  .map(hydrateMessage),
                ...c.messages,
              ],
              hasMore: action.page.hasMore,
              nextBefore: action.page.nextBefore,
            }
          : { ...c, loadingOlder: false },
      );

    case "imageStart": {
      // Show the request (and the image skeleton waiting underneath it)
      // straight away instead of leaving the chat empty until the picture
      // is ready. The placeholders are swapped for the saved server
      // messages by imageSent, or removed again by imageFailed.
      const conv = state.conversations[action.key] ?? emptyConversation();
      const optimistic = [action.user, action.assistant].flatMap((message) =>
        message && !conv.messages.some((existing) => existing.id === message.id) ? [message] : [],
      );
      return {
        ...state,
        streamingKey: action.key,
        conversations: {
          ...state.conversations,
          [action.key]: { ...conv, status: "ready", messages: [...conv.messages, ...optimistic] },
        },
      };
    }

    case "imageEnd":
      return state.streamingKey === action.key ? { ...state, streamingKey: null } : state;

    case "imageFailed": {
      // The picture endpoint saves both messages or neither, so a failed
      // attempt leaves nothing behind: drop the optimistic pair (and with
      // it the skeleton) and let the caller toast the reason.
      const next = updateConversation(state, action.key, (conversation) => ({
        ...conversation,
        messages: conversation.messages.filter(
          (message) =>
            !(
              (action.userId &&
                (message.id === action.userId || message.clientKey === action.userId)) ||
              (action.assistantId &&
                (message.id === action.assistantId || message.clientKey === action.assistantId)) ||
              (!action.userId && !action.assistantId && message.imagePending)
            ),
        ),
      }));
      return { ...next, streamingKey: next.streamingKey === action.key ? null : next.streamingKey };
    }

    case "imageSent": {
      const targetKey = action.conversationId;
      const shouldActivate = state.activeKey === action.key || state.activeKey === targetKey;
      // The optimistic placeholders live under the *source* key; remember
      // their clientKeys so the saved messages keep stable list keys.
      const sourceMessages = state.conversations[action.key]?.messages ?? [];
      const pendingUser = action.pendingUserId
        ? sourceMessages.find(
            (message) => message.id === action.pendingUserId || message.clientKey === action.pendingUserId,
          )
        : undefined;
      const pendingAssistant = action.pendingAssistantId
        ? sourceMessages.find(
            (message) =>
              message.id === action.pendingAssistantId || message.clientKey === action.pendingAssistantId,
          )
        : undefined;
      const savedUser: UiMessage = pendingUser?.clientKey
        ? { ...action.userMessage, clientKey: pendingUser.clientKey }
        : action.userMessage;
      const savedAssistant: UiMessage = pendingAssistant?.clientKey
        ? { ...action.assistantMessage, clientKey: pendingAssistant.clientKey }
        : action.assistantMessage;
      let next = state;
      if (action.key !== targetKey) {
        const rest = { ...next.conversations };
        delete rest[action.key];
        // Unlike a normal chat meta event, this endpoint saved only the two
        // returned messages. Do not move an older unsaved draft into it.
        const moved = action.key === DRAFT ? undefined : next.conversations[action.key];
        next = {
          ...next,
          conversations: {
            ...rest,
            [targetKey]: moved ?? next.conversations[targetKey] ?? emptyConversation(),
          },
          activeKey: next.activeKey === action.key ? targetKey : next.activeKey,
          streamingKey: next.streamingKey === action.key ? targetKey : next.streamingKey,
        };
      }
      const conversation = next.conversations[targetKey] ?? emptyConversation();
      // Swap the optimistic placeholders for the saved pair. A duplicate
      // dispatch finds the saved ids already present and changes nothing.
      const alreadySaved = conversation.messages.some(
        (message) => message.id === savedUser.id || message.id === savedAssistant.id,
      );
      const baseMessages = alreadySaved
        ? conversation.messages
        : conversation.messages.filter(
            (message) =>
              !(
                (action.pendingUserId &&
                  (message.id === action.pendingUserId || message.clientKey === action.pendingUserId)) ||
                (action.pendingAssistantId &&
                  (message.id === action.pendingAssistantId ||
                    message.clientKey === action.pendingAssistantId)) ||
                message.imagePending
              ),
          );
      const existingIds = new Set(baseMessages.map((message) => message.id));
      const additions = [savedUser, savedAssistant].filter((message) => !existingIds.has(message.id));
      const messages = [...baseMessages, ...additions];
      const now = new Date().toISOString();
      const existingSession = next.sessions.find((session) => session.id === targetKey);
      const sessions = existingSession
        ? next.sessions.map((session) =>
            session.id === targetKey
              ? {
                  ...session,
                  title: action.title,
                  messageCount: session.messageCount + additions.length,
                  updatedAt: now,
                }
              : session,
          )
        : [
            {
              id: targetKey,
              title: action.title,
              messageCount: baseMessages.length + additions.length,
              createdAt: now,
              updatedAt: now,
            },
            ...next.sessions,
          ];
      return {
        ...next,
        activeKey: shouldActivate ? targetKey : next.activeKey,
        conversations: {
          ...next.conversations,
          [targetKey]: {
            ...conversation,
            messages,
            status: "ready",
          },
        },
        streamingKey: null,
        sessions,
      };
    }

    case "sendStart": {
      const conv = state.conversations[action.key] ?? emptyConversation();
      const base = action.replaceId ? conv.messages.filter((m) => m.id !== action.replaceId) : conv.messages;
      const messages = [...base, ...(action.user ? [action.user] : []), action.assistant];
      return {
        ...state,
        streamingKey: action.key,
        conversations: { ...state.conversations, [action.key]: { ...conv, status: "ready", messages } },
      };
    }

    case "meta": {
      let next = state;
      const { conversationId } = action;
      // First message of a new chat: the draft becomes a real, saved session.
      if (conversationId && action.key !== conversationId) {
        const { [action.key]: moved, ...rest } = state.conversations;
        next = {
          ...state,
          conversations: { ...rest, [conversationId]: moved ?? emptyConversation() },
          activeKey: state.activeKey === action.key ? conversationId : state.activeKey,
          streamingKey: state.streamingKey === action.key ? conversationId : state.streamingKey,
        };
      }
      if (conversationId) {
        const exists = next.sessions.some((s) => s.id === conversationId);
        const now = new Date().toISOString();
        next = {
          ...next,
          sessions: exists
            ? touchSession(next.sessions, conversationId, action.retry ? 0 : 1).map((s) =>
                s.id === conversationId && action.title ? { ...s, title: action.title } : s,
              )
            : [
                {
                  id: conversationId,
                  title: action.title ?? "New Chat Session",
                  messageCount: 1,
                  createdAt: now,
                  updatedAt: now,
                },
                ...next.sessions,
              ],
        };
      }
      const key = conversationId ?? action.key;
      if (action.userTempId && action.userMessageId) {
        next = updateMessage(next, key, action.userTempId, (m) => ({ ...m, id: action.userMessageId! }));
      }
      if (action.answerMode) {
        next = updateConversation(next, key, (conversation) => ({
          ...conversation,
          messages: conversation.messages.map((message) =>
            message.status === "streaming" ? { ...message, mode: action.answerMode } : message,
          ),
        }));
      }
      return next;
    }

    case "append":
      return updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        content: m.content + action.text,
      }));

    case "filePreview":
      return updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        filePreview: action.text ? { path: action.path, text: action.text } : undefined,
      }));

    case "image":
      return updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        attachments: [...(m.attachments ?? []), action.attachment],
      }));

    case "thinking":
      return updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        thinking: action.snapshot,
      }));

    case "done": {
      const next = updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        usedMemory: action.usedMemory?.length ? action.usedMemory : m.usedMemory,
        // The server removes trailing filler after streaming; swap in its final text.
        content: action.text ?? m.content,
        id: action.newId ?? m.id,
        complete: true,
        status: undefined,
        filePreview: undefined,
        pendingApproval: undefined,
        latencyMs: action.latencyMs,
      }));
      return { ...next, streamingKey: null, sessions: touchSession(next.sessions, action.key, 1) };
    }

    case "approvalRequired": {
      const next = updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        complete: false,
        status: "stopped",
        filePreview: undefined,
        pendingApproval: action.approval,
      }));
      return { ...next, streamingKey: null };
    }

    case "failed": {
      const next = updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        complete: false,
        status: "error",
        filePreview: undefined,
        pendingApproval: undefined,
        error: action.error,
      }));
      return { ...next, streamingKey: null };
    }

    case "stopped": {
      const next = updateMessage(state, action.key, action.id, (m) => ({
        ...m,
        complete: false,
        status: "stopped",
        filePreview: undefined,
      }));
      return { ...next, streamingKey: null };
    }

    case "renamed":
      return {
        ...state,
        sessions: state.sessions.map((s) => (s.id === action.id ? { ...s, title: action.title } : s)),
      };

    case "deleted": {
      const { [action.id]: _removed, ...conversations } = state.conversations;
      void _removed;
      const wasActive = state.activeKey === action.id;
      return {
        ...state,
        sessions: state.sessions.filter((s) => s.id !== action.id),
        conversations: wasActive ? { ...conversations, [DRAFT]: emptyConversation() } : conversations,
        activeKey: wasActive ? DRAFT : state.activeKey,
      };
    }

    case "clearedAll":
      return {
        ...state,
        sessions: [],
        nextCursor: null,
        conversations: { [DRAFT]: emptyConversation() },
        activeKey: DRAFT,
        streamingKey: null,
      };
  }
}

export function initialChatState({
  sessions,
  nextCursor,
  activeId,
  activePage,
}: {
  sessions: SessionSummary[];
  nextCursor: string | null;
  activeId: string | null;
  activePage: MessagesPage | null;
}): ChatState {
  const conversations: Record<string, ConversationState> = { [DRAFT]: emptyConversation() };
  if (activeId && activePage) {
    conversations[activeId] = {
      ...emptyConversation(),
      ...activePage,
      messages: activePage.messages.map(hydrateMessage),
    };
  }
  return {
    sessions,
    nextCursor,
    conversations,
    activeKey: activeId && activePage ? activeId : DRAFT,
    streamingKey: null,
  };
}
