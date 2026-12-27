"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { streamChat } from "./stream-chat";
import { getCtor } from "./use-speech";
import { useTemporaryChat } from "./use-temporary";
import { useVoiceOutput } from "./use-voice-output";
import type { VoiceChoice, VoiceEngine } from "./voice";

/**
 * Live voice call session: a hands-free turn loop on top of the chat engine.
 *
 *   listening (continuous recognition, orb follows the mic)
 *     → thinking (POST /api/chat, fast mode, same conversation)
 *     → speaking (existing voice engine reads the reply)
 *     → listening …
 *
 * The microphone is never left open while Proxima speaks (it would hear the
 * speakers), and tapping the orb barges in. When the browser has no speech
 * recognition, the call degrades to type-and-listen: you type, Proxima
 * speaks. Everything is generation-guarded so a late async result can never
 * resurrect a finished call.
 */

export type LiveCallPhase = "starting" | "listening" | "thinking" | "speaking" | "muted" | "error";
export type LiveTurn = { role: "user" | "assistant"; text: string };

type RecognitionResultList = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
type RecognitionEvent = { resultIndex: number; results: RecognitionResultList };
type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const noopSubscribe = () => () => {};

export function useLiveCall(opts: {
  active: boolean;
  conversationId: string | null;
  voice: VoiceChoice;
  speed: number;
  engine: VoiceEngine;
  onConversationId?: (id: string) => void;
  onError?: (message: string) => void;
}) {
  const [phase, setPhase] = useState<LiveCallPhase>("starting");
  const [muted, setMuted] = useState(false);
  const [interim, setInterim] = useState("");
  const [turns, setTurns] = useState<LiveTurn[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [textOnly, setTextOnly] = useState(false);
  const [temporary] = useTemporaryChat();

  const sttSupported = useSyncExternalStore(
    noopSubscribe,
    () => getCtor() !== null,
    () => false,
  );

  // Latest options in a ref so the stable callbacks below never go stale.
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });
  const temporaryRef = useRef(temporary);
  useEffect(() => {
    temporaryRef.current = temporary;
  });

  const phaseRef = useRef<LiveCallPhase>("starting");
  const mutedRef = useRef(false);
  const textOnlyRef = useRef(false);
  const runRef = useRef(0);
  const speakRunRef = useRef(0);
  const wantListenRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);

  const recognitionRef = useRef<RecognitionLike | null>(null);
  const recActiveRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const smoothLevelRef = useRef(0);
  const convIdRef = useRef<string | null>(opts.conversationId);

  const resumeRef = useRef<(run: number) => void>(() => {});
  const submitRef = useRef<(text: string) => void>(() => {});
  const startRecognitionRef = useRef<() => void>(() => {});

  const setPhaseBoth = useCallback((next: LiveCallPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const voiceOut = useVoiceOutput({
    onError: (message) => {
      optsRef.current.onError?.(message);
      setNotice(message);
      // A failed utterance fires no "done"; don't leave the call stuck speaking.
      if (phaseRef.current === "speaking") resumeRef.current(speakRunRef.current);
    },
  });
  const speakRef = useRef(voiceOut.speak);
  const stopSpeechRef = useRef(voiceOut.stop);
  useEffect(() => {
    speakRef.current = voiceOut.speak;
    stopSpeechRef.current = voiceOut.stop;
  });

  const startRecognition = useCallback(() => {
    if (!wantListenRef.current || recActiveRef.current || textOnlyRef.current) return;
    const Ctor = getCtor();
    if (!Ctor) return;
    const recognition = new Ctor() as unknown as RecognitionLike;
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let interimText = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      if (interimText) setInterim(interimText);
      if (finalText.trim()) {
        setInterim("");
        submitRef.current(finalText.trim());
      }
    };
    recognition.onerror = (event) => {
      recActiveRef.current = false;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantListenRef.current = false;
        setErrorMessage(
          "Microphone access was blocked. Allow it in your browser's site settings, then tap Retry.",
        );
        setPhaseBoth("error");
      }
      // network / no-speech: onend restarts the loop while it's wanted.
    };
    recognition.onend = () => {
      recActiveRef.current = false;
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (wantListenRef.current && phaseRef.current === "listening") {
        restartTimerRef.current = window.setTimeout(() => startRecognitionRef.current(), 250);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      recActiveRef.current = true;
    } catch {
      // Already running (double start) — the live instance keeps going.
      recActiveRef.current = true;
    }
  }, [setPhaseBoth]);
  useEffect(() => {
    startRecognitionRef.current = startRecognition;
  });

  const resumeListening = useCallback(
    (run: number) => {
      if (runRef.current !== run) return;
      setNotice(null);
      if (mutedRef.current) {
        setPhaseBoth("muted");
        return;
      }
      setPhaseBoth("listening");
      if (textOnlyRef.current) return;
      wantListenRef.current = true;
      startRecognition();
    },
    [setPhaseBoth, startRecognition],
  );
  useEffect(() => {
    resumeRef.current = resumeListening;
  });

  const speakReply = useCallback(
    (fullText: string, run: number) => {
      setTurns((prev) => [...prev, { role: "assistant", text: fullText }]);
      setPhaseBoth("speaking");
      speakRunRef.current = run;
      const current = optsRef.current;
      const started = speakRef.current(fullText, {
        voice: current.voice,
        speed: current.speed,
        engine: current.engine,
        onDone: () => resumeRef.current(run),
      });
      if (!started) resumeRef.current(run);
    },
    [setPhaseBoth],
  );

  const submitTurn = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || phaseRef.current === "thinking") return;
      const run = runRef.current;
      wantListenRef.current = false;
      recognitionRef.current?.abort();
      recActiveRef.current = false;
      setInterim("");
      setNotice(null);
      setTurns((prev) => [...prev, { role: "user", text }]);
      setPhaseBoth("thinking");

      const controller = new AbortController();
      abortRef.current = controller;
      let answer = "";
      void streamChat(
        {
          message: text,
          conversationId: convIdRef.current ?? undefined,
          mode: "fast",
          temporary: temporaryRef.current || undefined,
        },
        {
          signal: controller.signal,
          onText: (piece) => {
            answer += piece;
          },
          onMeta: (data) => {
            if (data.conversationId) {
              convIdRef.current = data.conversationId;
              optsRef.current.onConversationId?.(data.conversationId);
            }
          },
          onDone: () => {
            if (runRef.current !== run) return;
            speakReply(answer, run);
          },
          onError: (err) => {
            if (runRef.current !== run) return;
            setTurns((prev) => [...prev, { role: "assistant", text: err.message }]);
            resumeListening(run);
          },
          onAbort: () => {
            if (runRef.current === run) resumeListening(run);
          },
        },
      );
    },
    [resumeListening, setPhaseBoth, speakReply],
  );
  useEffect(() => {
    submitRef.current = submitTurn;
  });

  /** Tap-the-orb barge-in: stop speaking/thinking and listen again. */
  const interrupt = useCallback(() => {
    if (phaseRef.current !== "speaking" && phaseRef.current !== "thinking") return;
    stopSpeechRef.current();
    abortRef.current?.abort();
    resumeListening(runRef.current);
  }, [resumeListening]);

  const toggleMute = useCallback(
    (next?: boolean) => {
      const value = next ?? !mutedRef.current;
      mutedRef.current = value;
      setMuted(value);
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = !value;
      });
      if (value) {
        wantListenRef.current = false;
        recognitionRef.current?.abort();
        recActiveRef.current = false;
        if (restartTimerRef.current !== null) {
          window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = null;
        }
        setInterim("");
        if (phaseRef.current === "listening") setPhaseBoth("muted");
      } else if (phaseRef.current === "muted") {
        resumeListening(runRef.current);
      }
    },
    [resumeListening, setPhaseBoth],
  );

  /** Smoothed mic energy 0..1 for the orb (0 when no analyser). */
  const getMicLevel = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return 0;
    if (!levelBufRef.current || levelBufRef.current.length !== analyser.fftSize) {
      levelBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    }
    const buf = levelBufRef.current;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / buf.length);
    const smoothed = Math.max(rms * 3.2, smoothLevelRef.current * 0.82);
    smoothLevelRef.current = smoothed;
    return Math.min(1, smoothed);
  }, []);

  const teardown = useCallback(() => {
    runRef.current++;
    wantListenRef.current = false;
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    recActiveRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeechRef.current();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    levelBufRef.current = null;
    smoothLevelRef.current = 0;
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
  }, []);

  const beginSession = useCallback(() => {
    const run = ++runRef.current;
    convIdRef.current = optsRef.current.conversationId;
    mutedRef.current = false;
    textOnlyRef.current = false;

    void (async () => {
      // Mic stream powers the orb's listening animation and surfaces
      // permission problems early. Recognition has its own permission path
      // in Chrome, so a failed stream alone isn't fatal.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (runRef.current !== run) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        try {
          const Ctx =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (Ctx) {
            const ctx = new Ctx();
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            analyserRef.current = analyser;
            ctxRef.current = ctx;
            void ctx.resume().catch(() => {});
          }
        } catch {
          /* no analyser — the orb still animates from call state */
        }
      } catch {
        /* fall through: recognition or typed mode decides the UI */
      }
      if (runRef.current !== run) return;

      if (!getCtor()) {
        textOnlyRef.current = true;
        setTextOnly(true);
        setPhaseBoth("listening");
        return;
      }
      wantListenRef.current = true;
      setPhaseBoth("listening");
      startRecognition();
    })();
  }, [setPhaseBoth, startRecognition]);

  /**
   * Restart from scratch (Retry button). The resets run synchronously —
   * safe here because this is only called from event handlers, and effects
   * must not set state synchronously.
   */
  const startSession = useCallback(() => {
    teardown();
    setMuted(false);
    setTextOnly(false);
    setTurns([]);
    setInterim("");
    setNotice(null);
    setErrorMessage(null);
    setPhaseBoth("starting");
    beginSession();
  }, [beginSession, setPhaseBoth, teardown]);

  // Session lifecycle: start when the overlay opens, tear down when it closes.
  // A fresh mount already starts from the hook's initial state, so the
  // effect only kicks off the async session.
  const { active } = opts;
  useEffect(() => {
    if (!active) return;
    beginSession();
    return teardown;
  }, [active, beginSession, teardown]);

  const sendTyped = useCallback(
    (text: string) => {
      if (phaseRef.current === "thinking" || phaseRef.current === "speaking") return;
      submitTurn(text);
    },
    [submitTurn],
  );


  return {
    phase,
    muted,
    interim,
    turns,
    errorMessage,
    notice,
    textOnly,
    sttSupported,
    getMicLevel,
    toggleMute,
    interrupt,
    sendTyped,
    retry: startSession,
  };
}
