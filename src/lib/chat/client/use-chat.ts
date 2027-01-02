"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { temporaryHistory } from "./history";
import { enabledCustomSkillPayload, loadCustomSkills } from "../../skills/custom";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { DEFAULT_THINKING_EFFORT, type ChatMode } from "@/lib/ai/modes";
import { CognitionOrchestrator } from "@/lib/cognition/CognitionOrchestrator";
import type { GithubRepository } from "@/lib/connectors/types";
import type { MessagesPage, SessionSummary } from "../types";
import { api, ClientApiError, type ChatImageResult } from "./api";
import { chatReducer, DRAFT, initialChatState, type ThinkingSnapshot, type UiMessage } from "./chat-state";
import type { ChatImageInput } from "./create-chat-image";
import { streamChat } from "./stream-chat";
import { useTemporaryChat } from "./use-temporary";

type Notify = (message: string, kind?: "info" | "success" | "error") => void;

export type { ChatImageReference } from "./api";

const tempId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

/**
 * Everything the chat screen needs: data + actions (send, stop, retry,
 * switch chat, rename, delete…). Components stay simple and just call these.
 */
export function useChat({
  initialSessions,
  initialNextCursor,
  initialActiveId,
  initialActivePage,
  notify,
  mode = "thinking",
  agentMode = false,
  selectedSkills = [],
  githubRepository = null,
}: {
  initialSessions: SessionSummary[];
  initialNextCursor: string | null;
  initialActiveId: string | null;
  initialActivePage: MessagesPage | null;
  notify: Notify;
  /** Answer style chosen in the composer, applied to each new reply. */
  mode?: ChatMode;
  /** Opt in to PROXIMA's multi-step autonomous agent loop. */
  agentMode?: boolean;
  /** Enabled catalog skills selected in Settings and applied to every new reply. */
  selectedSkills?: string[];
  /** Selected repository metadata; only fullName is sent to the chat API. */
  githubRepository?: GithubRepository | null;
}) {
  const [state, dispatch] = useReducer(
    chatReducer,
    {
      sessions: initialSessions,
      nextCursor: initialNextCursor,
      activeId: initialActiveId,
      activePage: initialActivePage,
    },
    initialChatState,
  );
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  // Thinking effort is fixed at High — set once, no picker anywhere.
  const effort = DEFAULT_THINKING_EFFORT;
  const [temporary] = useTemporaryChat();
  const abortRef = useRef<AbortController | null>(null);
  const cognitionRef = useRef<CognitionOrchestrator | null>(null);
  const imagePendingRef = useRef(false);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  // Keep the address bar in sync (?c=<id>) so a refresh reopens the same chat.
  useEffect(() => {
    const url = state.activeKey === DRAFT ? "/app" : `/app?c=${encodeURIComponent(state.activeKey)}`;
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
  }, [state.activeKey]);

  // Stop any reply in progress if the user leaves the page.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      cognitionRef.current?.dispose();
    },
    [],
  );

  const loadConversation = useCallback(
    async (id: string) => {
      dispatch({ type: "conversationLoading", key: id });
      try {
        const page = await api.getMessages(id);
        dispatch({ type: "conversationLoaded", key: id, page });
      } catch (error) {
        dispatch({ type: "conversationFailed", key: id });
        if (error instanceof ClientApiError && error.status === 404) {
          dispatch({ type: "deleted", id });
          notify("That chat no longer exists.", "error");
        } else {
          notify((error as Error).message, "error");
        }
      }
    },
    [notify],
  );

  const select = useCallback(
    (id: string) => {
      const existing = stateRef.current.conversations[id];
      dispatch({ type: "select", key: id });
      if (!existing || existing.status === "error") void loadConversation(id);
    },
    [loadConversation],
  );

  const newChat = useCallback(() => dispatch({ type: "newChat" }), []);

  /** Core: stream a reply into conversation `key`. */
  const run = useCallback(
    async ({
      key,
      text,
      attachments,
      images,
      retryOf,
      skills,
      approvedStepId,
      projectZip,
    }: {
      key: string;
      text: string;
      attachments: { name: string; content: string }[];
      images: { id: string; url: string; width: number; height: number; name: string }[];
      retryOf?: string;
      skills?: string[];
      approvedStepId?: string;
      projectZip?: { name: string; fileCount: number } | null;
    }) => {
      const now = new Date().toISOString();
      // Context for the AI: the most recent turns of this chat (max 20).
      // Signed-in requests ignore this on the server and read the saved history.
      const priorMessages = stateRef.current.conversations[key]?.messages ?? [];
      let pool = priorMessages.filter(
        (m) => m.content.trim() && m.status !== "error" && m.status !== "stopped",
      );
      if (retryOf) {
        const index = priorMessages.findIndex((m) => m.id === retryOf);
        if (index >= 0) pool = priorMessages.slice(0, index);
        while (pool.at(-1)?.role === "user") pool = pool.slice(0, -1);
      }
      const history = temporaryHistory(pool);

      const answerMode = mode;
      const userTemp = tempId("tmp-user");
      const assistantId = tempId("tmp-ai");
      const assistant: UiMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        attachments: null,
        latencyMs: null,
        complete: false,
        createdAt: now,
        status: "streaming",
        mode: answerMode,
        fresh: true,
        clientKey: assistantId,
      };
      const user: UiMessage | undefined = retryOf
        ? undefined
        : {
            id: userTemp,
            role: "user",
            content: text,
            attachments:
              attachments.length || images.length || projectZip
                ? [
                    ...attachments.map((a) => ({
                      name: a.name,
                      size: new TextEncoder().encode(a.content).length,
                      language: "",
                    })),
                    ...(projectZip
                      ? [
                          {
                            kind: "project-zip" as const,
                            name: projectZip.name,
                            size: 0,
                            language: "",
                            fileCount: projectZip.fileCount,
                          },
                        ]
                      : []),
                    ...images.map((image) => ({
                      kind: "image" as const,
                      name: image.name,
                      size: 0,
                      language: "",
                      url: image.url,
                      imageId: image.id,
                      width: image.width,
                      height: image.height,
                    })),
                  ]
                : null,
            latencyMs: null,
            complete: true,
            createdAt: now,
            fresh: true,
            clientKey: userTemp,
            outgoing: attachments.length ? attachments : undefined,
            outgoingImages: images.length ? images.map((image) => ({ id: image.id })) : undefined,
          };

      dispatch({ type: "sendStart", key, user, assistant, replaceId: retryOf });

      const controller = new AbortController();
      abortRef.current = controller;
      let currentKey = key;

      cognitionRef.current?.dispose();
      const cognition = new CognitionOrchestrator();
      cognitionRef.current = cognition;
      cognition.start(assistantId);
      const unsubscribeThinking = cognition.subscribe(assistantId, (snapshot: ThinkingSnapshot) => {
        dispatch({ type: "thinking", key: currentKey, id: assistantId, snapshot });
      });

      try {
        await streamChat(
          {
            message: text,
            conversationId: temporary || key === DRAFT ? undefined : key,
            attachments: attachments.length ? attachments : undefined,
            images: images.length ? images.map((image) => ({ id: image.id })) : undefined,
            retry: retryOf ? true : undefined,
            agentMode: agentMode || undefined,
            projectZip: agentMode && projectZip ? projectZip : undefined,
            agentContinue: approvedStepId ? true : undefined,
            githubRepository:
              agentMode && githubRepository ? { fullName: githubRepository.fullName } : undefined,
            approvedStepId,
            mode: answerMode,
            effort,
            skills: skills?.length ? skills : undefined,
            // Enabled device-stored custom skills (read fresh each send; the
            // server re-validates the same caps and applies them for signed-in users).
            customSkills: (() => {
              const payload = enabledCustomSkillPayload(loadCustomSkills());
              return payload.length ? payload : undefined;
            })(),
            temporary,
            // Signed-in chats are rebuilt from the database on the server.
            // Sending the same history from the browser made every request tens
            // of kilobytes larger (and could trip the old 4000-char limit).
            history: temporary && history.length ? history : undefined,
          },
          {
            signal: controller.signal,
            // stream-chat calls onThinkingEvent for every SSE event, including
            // thinking-summary, which normalizeCognitionEvent already routes to
            // the session. Wiring onThinkingSummary separately would double-append.
            onThinkingEvent: (event) =>
              cognition.handleEvent(event, { sessionId: assistantId }),
            onMeta: (meta) => {
              dispatch({
                type: "meta",
                key: currentKey,
                conversationId: meta.conversationId,
                title: meta.title,
                answerMode: meta.answerMode,
                userTempId: user ? userTemp : undefined,
                userMessageId: meta.userMessageId,
                retry: Boolean(retryOf),
              });
              if (meta.conversationId) currentKey = meta.conversationId;
              if (meta.resumeText) {
                dispatch({ type: "append", key: currentKey, id: assistantId, text: meta.resumeText });
              }
            },
            onText: (t) => {
              dispatch({ type: "append", key: currentKey, id: assistantId, text: t });
            },
            onFilePreview: (draft) =>
              dispatch({ type: "filePreview", key: currentKey, id: assistantId, ...draft }),
            onImage: (data) =>
              dispatch({ type: "image", key: currentKey, id: assistantId, attachment: data.attachment }),
            onAgentApproval: (approval) => {
              dispatch({
                type: "approvalRequired",
                key: currentKey,
                id: assistantId,
                approval,
              });
              notify(`Approval needed for "${approval.title}".`, "info");
            },
            onDone: (d) => {
              dispatch({
                type: "done",
                key: currentKey,
                id: assistantId,
                newId: d.messageId,
                latencyMs: d.latencyMs,
                text: d.text,
                usedMemory: d.usedMemory,
              });
              setLastLatency(d.latencyMs);
            },
            onError: (e) => {
              cognition.handleEvent(
                { event: "error", data: e },
                { sessionId: assistantId },
              );
              dispatch({ type: "failed", key: currentKey, id: assistantId, error: e });
              if (e.code === "rate_limited" || e.code === "unauthorized") notify(e.message, "error");
            },
            onAbort: () => {
              cognition.cancel(assistantId);
              dispatch({ type: "stopped", key: currentKey, id: assistantId });
            },
          },
        );
      } finally {
        unsubscribeThinking();
        cognition.dispose();
        if (cognitionRef.current === cognition) cognitionRef.current = null;
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [agentMode, effort, githubRepository, mode, notify, temporary],
  );

  const send = useCallback(
    async (
      text: string,
      attachments: { name: string; content: string }[] = [],
      images: { id: string; url: string; width: number; height: number; name: string }[] = [],
      skills: string[] = selectedSkills,
      projectZip?: { name: string; fileCount: number } | null,
    ) => {
      const trimmed = text.trim();
      if (!trimmed || stateRef.current.streamingKey || imagePendingRef.current) return false;
      await run({ key: stateRef.current.activeKey, text: trimmed, attachments, images, skills, projectZip });
      return true;
    },
    [run, selectedSkills],
  );

  /**
   * Create or edit a picture without leaving the conversation. The server
   * engine (Cloudflare Workers AI) makes the picture; the endpoint saves both
   * messages and the image, so a reload keeps the result in the gallery and chat.
   */
  const sendImage = useCallback(
    async (input: ChatImageInput): Promise<ChatImageResult | null> => {
      // Reserve the turn before the first await so rapid sends and chat switches
      // cannot start another request while the image module is loading.
      if (stateRef.current.streamingKey || imagePendingRef.current) return null;
      if (temporary) {
        throw new Error("Turn off Temporary chat to create images in a saved conversation.");
      }
      const source = input.mode === "edit" ? input.sourceImage : undefined;
      if (input.mode === "edit" && !source) {
        throw new Error("Attach a picture or generate one first, then describe the change.");
      }

      const key = stateRef.current.activeKey;
      const conversationId = key === DRAFT ? undefined : key;
      const controller = new AbortController();
      abortRef.current = controller;
      imagePendingRef.current = true;

      // Optimistic turn: the prompt lands in the chat immediately, with an
      // assistant skeleton sized like the picture underneath it — no
      // "Creating your image…" text above the composer. create-chat-image
      // clamps the same dimensions, so the skeleton matches the result.
      const dimension = (value: number) => Math.max(256, Math.min(1536, Math.round(value || 1024)));
      const width = source ? dimension(source.width) : 1024;
      const height = source ? dimension(source.height) : 1024;
      const now = new Date().toISOString();
      const pendingUserId = tempId("tmp-user");
      const pendingAssistantId = tempId("tmp-ai");
      const referenceImages = [
        ...new Map(
          [...(input.images ?? []), ...(source ? [source] : [])].map((image) => [image.id, image]),
        ).values(),
      ];
      const fileAttachments = input.attachments ?? [];
      dispatch({
        type: "imageStart",
        key,
        user: {
          id: pendingUserId,
          role: "user",
          content: input.text,
          attachments:
            fileAttachments.length || referenceImages.length
              ? [
                  ...fileAttachments.map((attachment) => ({
                    name: attachment.name,
                    size: new TextEncoder().encode(attachment.content).length,
                    language: "",
                  })),
                  ...referenceImages.map((image) => ({
                    kind: "image" as const,
                    name: image.name,
                    size: 0,
                    language: "",
                    url: image.url,
                    imageId: image.id,
                    width: image.width,
                    height: image.height,
                  })),
                ]
              : null,
          latencyMs: null,
          complete: true,
          createdAt: now,
          fresh: true,
          clientKey: pendingUserId,
          outgoing: fileAttachments.length ? fileAttachments : undefined,
          outgoingImages: referenceImages.length
            ? referenceImages.map((image) => ({ id: image.id }))
            : undefined,
        },
        assistant: {
          id: pendingAssistantId,
          role: "assistant",
          content: "",
          attachments: null,
          latencyMs: null,
          complete: false,
          createdAt: now,
          status: "streaming",
          fresh: true,
          clientKey: pendingAssistantId,
          imagePending: { width, height },
        },
      });

      try {
        const { createChatImage } = await import("./create-chat-image");
        const result = await createChatImage({
          ...input,
          conversationId,
          signal: controller.signal,
        });
        dispatch({
          type: "imageSent",
          key,
          conversationId: result.conversationId,
          title: result.title,
          userMessage: result.userMessage,
          assistantMessage: result.assistantMessage,
          pendingUserId,
          pendingAssistantId,
        });
        return result;
      } catch (error) {
        // Nothing was saved server-side, so take the placeholders (and the
        // skeleton) back out; the caller toasts the reason.
        dispatch({ type: "imageFailed", key, userId: pendingUserId, assistantId: pendingAssistantId });
        throw error;
      } finally {
        imagePendingRef.current = false;
        if (abortRef.current === controller) abortRef.current = null;
        dispatch({ type: "imageEnd", key });
      }
    },
    [temporary],
  );

  /** "Try again" on a failed or stopped reply, or approve a paused agent step. */
  const retry = useCallback(
    async (assistantId: string, approvedStepId?: string) => {
      const s = stateRef.current;
      if (s.streamingKey || imagePendingRef.current) return;
      const key = s.activeKey;
      const messages = s.conversations[key]?.messages ?? [];
      const index = messages.findIndex((m) => m.id === assistantId);
      const userMessage = messages.slice(0, index).findLast((m) => m.role === "user");
      if (!userMessage) return;
      // `retry: true` tells the server "don't save my message twice". If it was
      // never saved (e.g. you were offline), the server simply saves it now.
      // After a reload the in-memory `outgoingImages` is gone, so rebuild the
      // ids from the saved attachment metadata — otherwise a retried picture
      // message would reach the AI as text only.
      const outgoingIds = (
        userMessage.outgoingImages ??
        (userMessage.attachments ?? [])
          .filter((attachment) => attachment.kind === "image" && attachment.imageId)
          .map((attachment) => ({ id: attachment.imageId! }))
      ).map((image) => ({ id: image.id }));
      await run({
        key,
        text: userMessage.content,
        attachments: userMessage.outgoing ?? [],
        projectZip: (() => {
          const meta = (userMessage.attachments ?? []).find((a) => a.kind === "project-zip");
          return meta ? { name: meta.name, fileCount: meta.fileCount ?? 0 } : null;
        })(),
        // Picture details for the on-screen message: shape comes from the attachment itself.
        images: outgoingIds.map((image) => {
          const meta = (userMessage.attachments ?? []).find((a) => a.imageId === image.id);
          return {
            id: image.id,
            url: meta?.url ?? `/api/images/${image.id}`,
            width: meta?.width ?? 1024,
            height: meta?.height ?? 1024,
            name: meta?.name ?? "image",
          };
        }),
        retryOf: assistantId,
        skills: selectedSkills,
        approvedStepId,
      });
    },
    [run, selectedSkills],
  );

  const approveStep = useCallback(
    async (assistantId: string) => {
      const s = stateRef.current;
      const msg = s.conversations[s.activeKey]?.messages.find((m) => m.id === assistantId);
      if (!msg?.pendingApproval?.stepId) return;
      await retry(assistantId, msg.pendingApproval.stepId);
    },
    [retry],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const loadOlder = useCallback(async () => {
    const s = stateRef.current;
    const key = s.activeKey;
    const conv = s.conversations[key];
    if (!conv || key === DRAFT || !conv.hasMore || conv.loadingOlder || !conv.nextBefore) return;
    dispatch({ type: "olderLoading", key });
    try {
      const page = await api.getMessages(key, conv.nextBefore);
      dispatch({ type: "olderLoaded", key, page });
    } catch (error) {
      dispatch({ type: "olderLoaded", key, page: null });
      notify((error as Error).message, "error");
    }
  }, [notify]);

  const loadMoreSessions = useCallback(async () => {
    const cursor = stateRef.current.nextCursor;
    if (!cursor) return;
    try {
      const { sessions, nextCursor } = await api.listSessions(cursor);
      dispatch({ type: "sessionsLoaded", sessions, nextCursor, append: true });
    } catch (error) {
      notify((error as Error).message, "error");
    }
  }, [notify]);

  const rename = useCallback(
    async (id: string, title: string) => {
      const clean = title.trim().slice(0, 120);
      const before = stateRef.current.sessions.find((s) => s.id === id)?.title;
      if (!clean || clean === before) return;
      dispatch({ type: "renamed", id, title: clean });
      try {
        await api.renameSession(id, clean);
      } catch (error) {
        if (before) dispatch({ type: "renamed", id, title: before });
        notify((error as Error).message, "error");
      }
    },
    [notify],
  );

  const remove = useCallback(
    async (id: string) => {
      if (stateRef.current.streamingKey === id) abortRef.current?.abort();
      try {
        await api.deleteSession(id);
        dispatch({ type: "deleted", id });
        notify("Chat deleted.", "success");
      } catch (error) {
        notify((error as Error).message, "error");
      }
    },
    [notify],
  );

  const clearAll = useCallback(async () => {
    abortRef.current?.abort();
    try {
      const { deleted } = await api.clearAll();
      dispatch({ type: "clearedAll" });
      notify(
        deleted ? `Deleted ${deleted} chat${deleted === 1 ? "" : "s"}.` : "No chats to delete.",
        "success",
      );
      return true;
    } catch (error) {
      notify((error as Error).message, "error");
      return false;
    }
  }, [notify]);

  const active = state.conversations[state.activeKey];
  const activeSession = state.sessions.find((s) => s.id === state.activeKey) ?? null;

  return {
    state,
    active,
    activeSession,
    isStreaming: state.streamingKey !== null,
    lastLatency,
    select,
    newChat,
    send,
    sendImage,
    retry,
    approveStep,
    stop,
    loadOlder,
    loadMoreSessions,
    rename,
    remove,
    clearAll,
    reloadActive: () => state.activeKey !== DRAFT && loadConversation(state.activeKey),
  };
}

export type UseChat = ReturnType<typeof useChat>;
