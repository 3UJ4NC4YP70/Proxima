/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  streamChat: vi.fn(),
  speak: vi.fn(),
  stopSpeak: vi.fn(),
  streamHandlers: null as null | {
    onText: (text: string) => void;
    onMeta?: (data: { conversationId: string | null }) => void;
    onDone: (data: unknown) => void;
    onError: (error: { code: string; message: string; retryable: boolean }) => void;
    onAbort?: () => void;
  },
  speakOpts: null as null | { onDone?: () => void },
}));

vi.mock("./stream-chat", () => ({ streamChat: mocks.streamChat }));
vi.mock("./use-voice-output", () => ({
  useVoiceOutput: () => ({
    supported: true,
    voices: [],
    speaking: false,
    activeEngine: null,
    speak: mocks.speak,
    stop: mocks.stopSpeak,
  }),
}));

import { useLiveCall } from "./use-live-call";

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.instances.push(this);
  }
}

function finalResult(text: string) {
  return { resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] };
}

const opts = () => ({
  active: true,
  conversationId: "conv-1",
  voice: "girl" as const,
  speed: 1,
  engine: "natural" as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  FakeRecognition.instances = [];
  mocks.streamHandlers = null;
  mocks.speakOpts = null;
  (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        const track = { stop: vi.fn(), enabled: true };
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      }),
    },
  });
  mocks.streamChat.mockImplementation((_body: unknown, handlers: typeof mocks.streamHandlers) => {
    mocks.streamHandlers = handlers;
    return Promise.resolve();
  });
  mocks.speak.mockImplementation((_text: string, speakOpts: { onDone?: () => void }) => {
    mocks.speakOpts = speakOpts;
    return true;
  });
});

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
});

describe("useLiveCall", () => {
  it("starts listening with continuous recognition", async () => {
    const { result, unmount } = renderHook(() => useLiveCall(opts()));
    await waitFor(() => expect(result.current.phase).toBe("listening"));
    expect(FakeRecognition.instances.length).toBeGreaterThan(0);
    const rec = FakeRecognition.instances[0];
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.start).toHaveBeenCalled();
    expect(result.current.sttSupported).toBe(true);
    unmount();
  });

  it("turns a final transcript into a spoken chat reply, then listens again", async () => {
    const onConversationId = vi.fn();
    const { result, unmount } = renderHook(() =>
      useLiveCall({ ...opts(), onConversationId }),
    );
    await waitFor(() => expect(result.current.phase).toBe("listening"));

    const rec = FakeRecognition.instances[0];
    act(() => {
      rec.onresult?.(finalResult("hello there"));
    });
    expect(result.current.phase).toBe("thinking");
    expect(mocks.streamChat).toHaveBeenCalledWith(
      expect.objectContaining({ message: "hello there", conversationId: "conv-1", mode: "fast" }),
      expect.anything(),
    );
    expect(result.current.turns).toEqual([{ role: "user", text: "hello there" }]);

    act(() => {
      mocks.streamHandlers?.onMeta?.({ conversationId: "conv-1" });
      mocks.streamHandlers?.onText("Hi! ");
      mocks.streamHandlers?.onText("How can I help?");
      mocks.streamHandlers?.onDone({});
    });
    expect(result.current.phase).toBe("speaking");
    expect(mocks.speak).toHaveBeenCalledWith(
      "Hi! How can I help?",
      expect.objectContaining({ voice: "girl", engine: "natural" }),
    );
    expect(result.current.turns).toEqual([
      { role: "user", text: "hello there" },
      { role: "assistant", text: "Hi! How can I help?" },
    ]);

    // Speech finished → back to listening with a fresh recognition session.
    const instancesBefore = FakeRecognition.instances.length;
    act(() => {
      mocks.speakOpts?.onDone?.();
    });
    expect(result.current.phase).toBe("listening");
    expect(FakeRecognition.instances.length).toBeGreaterThan(instancesBefore);
    unmount();
  });

  it("barging in stops speech and resumes listening", async () => {
    const { result, unmount } = renderHook(() => useLiveCall(opts()));
    await waitFor(() => expect(result.current.phase).toBe("listening"));
    act(() => {
      FakeRecognition.instances[0].onresult?.(finalResult("tell me a story"));
    });
    act(() => {
      mocks.streamHandlers?.onText("Once upon a time");
      mocks.streamHandlers?.onDone({});
    });
    expect(result.current.phase).toBe("speaking");

    act(() => {
      result.current.interrupt();
    });
    expect(mocks.stopSpeak).toHaveBeenCalled();
    expect(result.current.phase).toBe("listening");
    unmount();
  });

  it("mute pauses recognition and unmute resumes it", async () => {
    const { result, unmount } = renderHook(() => useLiveCall(opts()));
    await waitFor(() => expect(result.current.phase).toBe("listening"));

    act(() => {
      result.current.toggleMute(true);
    });
    expect(result.current.muted).toBe(true);
    expect(result.current.phase).toBe("muted");
    expect(FakeRecognition.instances[0].abort).toHaveBeenCalled();

    act(() => {
      result.current.toggleMute(false);
    });
    expect(result.current.muted).toBe(false);
    expect(result.current.phase).toBe("listening");
    unmount();
  });

  it("falls back to typed turns when recognition is unavailable", async () => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    const { result, unmount } = renderHook(() => useLiveCall(opts()));
    await waitFor(() => expect(result.current.phase).toBe("listening"));
    expect(result.current.textOnly).toBe(true);
    expect(FakeRecognition.instances.length).toBe(0);

    act(() => {
      result.current.sendTyped("typed hello");
    });
    expect(result.current.phase).toBe("thinking");
    expect(mocks.streamChat).toHaveBeenCalledWith(
      expect.objectContaining({ message: "typed hello" }),
      expect.anything(),
    );
    unmount();
  });
});
