"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { ArrowUp, Keyboard, Microphone, MicrophoneSlash, Phone, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useLiveCall, type LiveCallPhase } from "@/lib/chat/client/use-live-call";
import type { VoiceChoice, VoiceEngine } from "@/lib/chat/client/voice";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";
import { VoiceOrb, type VoiceOrbState } from "./voice-orb";

/**
 * Full-screen live call: a theme-matched 3D orb, live captions, and simple
 * thumb-friendly controls. Mounting it starts the call; unmounting ends it
 * (the session hook owns the mic, recognition, chat and speech engines).
 *
 * Design language: quiet and editorial — an ink-dark stage with a film
 * grain and vignette, small-caps status tracking, the reply set in a
 * book serif (the words you hear, typeset like prose) and your own words
 * in a smaller italic. Colour comes from the theme accent only, kept deep
 * and desaturated so the orb glows like light in glass, not neon.
 */

const SERIF =
  '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';

/** SVG fractal-noise tile for the stage grain (encoded, no network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

function orbStateFor(phase: LiveCallPhase, muted: boolean): VoiceOrbState {
  if (muted && (phase === "listening" || phase === "muted")) return "muted";
  switch (phase) {
    case "listening":
      return "listening";
    case "thinking":
      return "thinking";
    case "speaking":
      return "speaking";
    case "muted":
      return "muted";
    default:
      return "idle";
  }
}

function statusFor(phase: LiveCallPhase, muted: boolean, hasTurns: boolean): string {
  switch (phase) {
    case "starting":
      return "Starting your call";
    case "thinking":
      return "Thinking";
    case "speaking":
      return "Speaking — tap the orb to interrupt";
    case "muted":
      return "You’re muted";
    case "error":
      return "The call ran into a problem";
    default:
      return muted ? "You’re muted" : hasTurns ? "Listening" : "Start talking — I’m listening";
  }
}

function formatElapsed(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LiveCallOverlay({
  conversationId,
  voice,
  speed,
  engine,
  onClose,
  onConversationId,
}: {
  conversationId: string | null;
  voice: VoiceChoice;
  speed: number;
  engine: VoiceEngine;
  onClose: () => void;
  onConversationId: (id: string) => void;
}) {
  const call = useLiveCall({
    active: true,
    conversationId,
    voice,
    speed,
    engine,
    onConversationId,
  });
  const [showTyped, setShowTyped] = useState(false);
  const [typed, setTyped] = useState("");
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { phase, muted, interim, turns, errorMessage, notice, textOnly } = call;
  const busy = phase === "thinking" || phase === "speaking";
  const lastAssistant = [...turns].reverse().find((turn) => turn.role === "assistant");
  const lastUser = [...turns].reverse().find((turn) => turn.role === "user");
  const userCaption = interim || (busy || phase === "muted" ? "" : (lastUser?.text ?? ""));
  const alert = errorMessage ?? notice;
  const status = alert ?? statusFor(phase, muted, turns.length > 0);
  const orbState = orbStateFor(phase, muted);

  const submitTyped = () => {
    const text = typed.trim();
    if (!text || busy) return;
    setTyped("");
    call.sendTyped(text);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live voice call"
      className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-bg text-fg animate-[fade-up_0.35s_var(--ease-premium)_both]"
    >
      {/* Stage: deep accent wash, film grain, vignette. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-[42%] left-1/2 size-[42rem] max-w-none -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] blur-[7rem] transition-opacity duration-1000",
          phase === "speaking" ? "opacity-16" : phase === "listening" && !muted ? "opacity-12" : "opacity-7",
        )}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.05] mix-blend-overlay"
        style={{ backgroundImage: GRAIN }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_52%,var(--bg)_100%)] opacity-70"
      />

      {/* Top bar */}
      <div className="relative flex items-center justify-between gap-3 px-5 pt-[max(1.15rem,env(safe-area-inset-top))] sm:px-7">
        <div className="flex items-baseline gap-3">
          <span className="flex items-center gap-2.5 text-[10px] font-bold tracking-[0.32em] text-subtle uppercase">
            <span className="relative flex size-[7px]" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--accent)] opacity-50" />
              <span className="relative inline-flex size-[7px] rounded-full bg-[var(--accent)]" />
            </span>
            {site.shortName} Live
          </span>
          <span className="font-mono text-xs font-medium text-subtle tabular-nums" aria-label="Call duration">
            {formatElapsed(elapsed)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close live call"
          className="tap inline-flex items-center justify-center rounded-full border border-line/70 bg-surface/50 text-muted backdrop-blur-md transition-colors duration-200 hover:text-fg"
        >
          <X weight="bold" className="size-5" aria-hidden />
        </button>
      </div>

      {/* Orb + status + captions */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-7 px-6">
        <div
          className={cn("w-[min(74vw,350px)] sm:w-[min(42vw,390px)]", busy && "cursor-pointer")}
          onClick={busy ? call.interrupt : undefined}
          title={phase === "speaking" ? "Tap to interrupt" : undefined}
        >
          <VoiceOrb state={orbState} getLevel={call.getMicLevel} />
        </div>

        <p
          aria-live="polite"
          className={cn(
            "text-center",
            alert
              ? "max-w-sm text-sm leading-relaxed font-medium text-fg/85"
              : "text-[11px] font-bold tracking-[0.28em] whitespace-nowrap text-subtle uppercase",
          )}
        >
          {status}
        </p>

        <div className="flex min-h-28 w-full max-w-md flex-col items-center gap-2 text-center">
          {lastAssistant ? (
            <p
              key={lastAssistant.text}
              style={{ fontFamily: SERIF }}
              className="line-clamp-4 text-[21px] leading-[1.5] font-normal text-balance text-fg/92 animate-[fade-up_0.45s_var(--ease-premium)_both]"
              aria-live="off"
            >
              {lastAssistant.text}
            </p>
          ) : userCaption ? null : phase !== "error" ? (
            <p className="px-4 text-sm leading-relaxed text-subtle/70">
              {textOnly
                ? `Type below — ${site.shortName} will answer out loud.`
                : "Say hello to start. Try interrupting mid-reply, too."}
            </p>
          ) : null}
          {userCaption && (
            <p
              style={{ fontFamily: SERIF }}
              className="line-clamp-2 text-[15px] leading-snug text-subtle italic"
            >
              {userCaption}
            </p>
          )}
          {phase === "error" && errorMessage && (
            <button
              type="button"
              onClick={call.retry}
              className="mt-1 inline-flex min-h-10 items-center rounded-full border border-line bg-surface/70 px-4 text-xs font-bold backdrop-blur-md transition-colors hover:text-fg"
            >
              Retry microphone
            </button>
          )}
        </div>
      </div>

      {/* Typed fallback */}
      {(textOnly || showTyped) && (
        <form
          className="relative mx-auto w-full max-w-md px-4 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitTyped();
          }}
        >
          <div className="flex items-center gap-2 rounded-full border border-line bg-surface/70 py-1.5 pr-1.5 pl-4 backdrop-blur-md">
            <label htmlFor="live-call-typed" className="sr-only">
              Type instead of speaking
            </label>
            <input
              id="live-call-typed"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={busy ? "Proxima is answering…" : "Type your message…"}
              disabled={busy}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={busy || !typed.trim()}
              aria-label="Send typed message"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-inverse text-on-inverse transition-opacity disabled:opacity-40"
            >
              <ArrowUp weight="bold" className="size-4" aria-hidden />
            </button>
          </div>
        </form>
      )}

      {/* Call controls */}
      <div className="relative flex items-center justify-center gap-5 px-4 pt-2 pb-[max(1.35rem,env(safe-area-inset-bottom))]">
        {!textOnly && (
          <button
            type="button"
            onClick={() => setShowTyped((value) => !value)}
            aria-pressed={showTyped}
            aria-label={showTyped ? "Hide typed input" : "Type instead of speaking"}
            title={showTyped ? "Hide typed input" : "Type instead"}
            className={cn(
              "inline-flex size-12 items-center justify-center rounded-full border backdrop-blur-md transition-colors duration-200",
              showTyped
                ? "border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent-text)]"
                : "border-line/70 bg-surface/50 text-muted hover:text-fg",
            )}
          >
            <Keyboard weight="bold" className="size-5" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={() => call.toggleMute()}
          aria-pressed={muted}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          title={muted ? "Unmute" : "Mute"}
          className={cn(
            "inline-flex size-14 items-center justify-center rounded-full border shadow-sm backdrop-blur-md transition-colors duration-200",
            muted
              ? "border-red-500/40 bg-red-500 text-white"
              : "border-line/70 bg-surface/60 text-fg hover:bg-surface",
          )}
        >
          {muted ? (
            <MicrophoneSlash weight="fill" className="size-6" aria-hidden />
          ) : (
            <Microphone weight="fill" className="size-6" aria-hidden />
          )}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="End live call"
          title="End call"
          className="inline-flex size-14 items-center justify-center rounded-full bg-red-500/95 text-white shadow-lg shadow-red-500/20 transition-colors duration-200 hover:bg-red-400"
        >
          <Phone weight="fill" className="size-6 rotate-[135deg]" aria-hidden />
        </button>
      </div>
    </div>
  );
}
