"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Planet } from "@phosphor-icons/react/ssr";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { buttonClasses } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { EASE, SPRING } from "@/lib/motion/tokens";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

/**
 * The landing page's one primary action — same button in the hero and the
 * closing footer call-to-action, so the two never drift apart.
 *
 * Clicking it does not navigate straight away. The pill zooms toward the
 * viewer while a warp of streaking stars bursts from it (the "time travel"
 * moment — see WarpOverlay), then the pill morphs into a small glass
 * chooser with Continue with Google / GitHub. Picking a provider submits
 * the classic Auth.js sign-in form (CSRF token fetched when the chooser
 * opens, posted to /api/auth/signin/<provider>, top-frame navigation so
 * the provider page loads even inside an iframe) and lands on /app. If
 * the CSRF fetch fails, the buttons fall back to plain links to /login —
 * the chooser must never hang on a spinner. Escape, a click elsewhere,
 * or scrolling closes the chooser back into the pill. Modified clicks
 * (new tab, etc.) keep their normal meaning.
 *
 * Movement is Motion springs from the shared tokens (grow on hover, sink
 * on press, planet twirl, panel spring). MotionConfig
 * (reducedMotion="user") drops the transforms for reduced-motion
 * visitors, and the warp is skipped entirely for them.
 */
const TRAVEL_MS = 1150;
const PANEL_WIDTH = 300;
const PANEL_HEIGHT = 200;
const PANEL_GAP = 10;
const PANEL_MARGIN = 12;
const LOGIN_FALLBACK = "/login?callbackUrl=%2Fapp";

const BUTTON_VARIANTS = {
  rest: { scale: 1, opacity: 1, filter: "blur(0px)" },
  hover: { scale: 1.03 },
  tap: { scale: 0.97 },
  travel: { scale: 1.18, filter: "blur(1.2px)" },
  enterFrom: { scale: 0.92, opacity: 0, filter: "blur(4px)" },
};

const MARK_VARIANTS = {
  rest: { rotate: 0, scale: 1 },
  hover: { rotate: -18, scale: 1.12 },
  tap: { rotate: -18, scale: 0.95 },
  travel: { rotate: 360, scale: 1.3 },
};

/** Official multi-colour Google "G" (same artwork as the login page). */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

/** Official GitHub mark (same artwork as the login page). */
function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
      <path
        fill="currentColor"
        d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
      />
    </svg>
  );
}

/**
 * One provider row in the chooser. Three states:
 *  - csrf loading: disabled, spinner (brief; the fetch has a 5s abort).
 *  - csrf ready: the classic Auth.js form POST to /api/auth/signin/<p>,
 *    target="_top" so the provider page takes the whole frame.
 *  - csrf failed: a plain link to /login (which has the same buttons as
 *    server-action forms) — never a dead spinner.
 */
function ProviderButton({
  provider,
  label,
  pendingLabel,
  icon,
  className,
  csrf,
}: {
  provider: "google" | "github";
  label: string;
  pendingLabel: string;
  icon: React.ReactNode;
  className: string;
  /** undefined = still fetching, null = fetch failed. */
  csrf: string | null | undefined;
}) {
  const [submitted, setSubmitted] = useState(false);
  const classes = buttonClasses({ size: "lg" }, `w-full ${className}`);

  if (csrf === undefined) {
    return (
      <button type="button" disabled aria-busy className={classes}>
        <Spinner label={pendingLabel} />
        {pendingLabel}
      </button>
    );
  }
  if (csrf === null) {
    return (
      <a href={LOGIN_FALLBACK} target="_top" className={classes}>
        {icon}
        {label}
      </a>
    );
  }
  return (
    <form
      method="POST"
      action={`/api/auth/signin/${provider}`}
      target="_top"
      onSubmit={() => setSubmitted(true)}
    >
      <input type="hidden" name="csrfToken" value={csrf} />
      <input type="hidden" name="callbackUrl" value="/app" />
      <button type="submit" disabled={submitted} aria-busy={submitted} className={classes}>
        {submitted ? <Spinner label={pendingLabel} /> : icon}
        {submitted ? pendingLabel : label}
      </button>
    </form>
  );
}

/** "#rrggbb" or "rgb(r, g, b)" -> "r,g,b" for rgba() strings. */
function toRgbTriplet(value: string, fallback: string): string {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) {
    const n = parseInt(v.slice(1), 16);
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  }
  const m = v.match(/\d+/g);
  if (m && m.length >= 3) return `${m[0]},${m[1]},${m[2]}`;
  return fallback;
}

/**
 * The warp burst: stars stream outward from the button's centre,
 * accelerating past the viewer, in the theme's ink colour. Canvas only,
 * pointer-events none, removed when the travel ends. Skipped under
 * reduced motion by the parent, and a no-op without a 2d context.
 */
function WarpOverlay({ origin }: { origin: { x: number; y: number } }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const fallback = window.matchMedia("(prefers-color-scheme: dark)").matches ? "243,237,224" : "33,27,18";
    const rgb = toRgbTriplet(
      getComputedStyle(document.documentElement).getPropertyValue("--fg"),
      fallback,
    );
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";

    const maxDist = Math.hypot(width, height);
    const spawn = (anywhere = false) => ({
      angle: Math.random() * Math.PI * 2,
      dist: anywhere ? Math.random() * maxDist * 0.7 : Math.random() * 40,
      speed: 0.4 + Math.random() * 0.9,
      size: 0.6 + Math.random() * 1.4,
      alpha: 0.35 + Math.random() * 0.65,
    });
    const stars = Array.from({ length: 240 }, () => spawn(true));

    let raf = 0;
    let last = performance.now();
    const t0 = last;
    const tick = (now: number) => {
      const t = (now - t0) / TRAVEL_MS;
      if (t >= 1) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      const dt = Math.min(50, now - last) / 16.667;
      last = now;
      const ease = t * t * (3 - 2 * t);
      const base = (1.5 + ease * 30) * dt;
      ctx.clearRect(0, 0, width, height);

      // Flash at the launch point, dying as the warp gets underway.
      const flashR = 60 + ease * 220;
      const flash = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, flashR);
      flash.addColorStop(0, `rgba(${rgb},${(0.16 * (1 - t)).toFixed(3)})`);
      flash.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, width, height);

      const fadeOut = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      for (const st of stars) {
        const prevX = origin.x + Math.cos(st.angle) * st.dist;
        const prevY = origin.y + Math.sin(st.angle) * st.dist;
        st.dist += base * st.speed * (0.5 + st.dist / 260);
        const x = origin.x + Math.cos(st.angle) * st.dist;
        const y = origin.y + Math.sin(st.angle) * st.dist;
        const alpha = st.alpha * Math.min(1, st.dist / 50) * fadeOut * 0.9;
        ctx.strokeStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
        ctx.lineWidth = st.size;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (st.dist > maxDist) Object.assign(st, spawn());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [origin]);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[90] h-full w-full" />;
}

type Phase = "idle" | "traveling" | "chooser";

/** subscribe/getSnapshot pair for "has mounted on the client yet" (no SSR mismatch). */
const subscribeNoop = () => () => {};

export function StartChattingButton({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const linkRef = useRef<HTMLAnchorElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [hasOpened, setHasOpened] = useState(false);
  /** undefined = fetching, null = failed (fall back to /login links). */
  const [csrf, setCsrf] = useState<string | null | undefined>(undefined);
  // Portals need document.body; only render them once mounted on the client.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  // Hold the page still while the warp runs.
  useEffect(() => {
    if (phase !== "traveling") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [phase]);

  // Fetch the CSRF token as soon as the chooser opens (5s abort so the
  // panel can never sit on a spinner if the auth route is unreachable).
  useEffect(() => {
    if (phase !== "chooser") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    fetch("/api/auth/csrf", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) {
          setCsrf(typeof data?.csrfToken === "string" ? data.csrfToken : null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCsrf(null);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [phase]);

  const close = useCallback(() => {
    setPhase("idle");
    setPos(null);
    setCsrf(undefined);
    linkRef.current?.focus({ preventScroll: true });
  }, []);

  // Anchor the panel under the pill, then move focus into it.
  useLayoutEffect(() => {
    if (phase !== "chooser") return;
    const el = linkRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const w = Math.min(PANEL_WIDTH, window.innerWidth - PANEL_MARGIN * 2);
      const left = Math.max(
        PANEL_MARGIN,
        Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - PANEL_MARGIN),
      );
      let top = r.bottom + PANEL_GAP;
      if (top + PANEL_HEIGHT > window.innerHeight - PANEL_MARGIN) {
        top = Math.max(PANEL_MARGIN, r.top - PANEL_HEIGHT - PANEL_GAP);
      }
      setPos({ top, left });
    }
    setHasOpened(true);
    panelRef.current?.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true });
  }, [phase]);

  // Escape, scroll or resize dismisses the chooser (it is anchored to the pill).
  useEffect(() => {
    if (phase !== "chooser") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, { capture: true });
    };
  }, [phase, close]);

  const startTravel = () => {
    if (phase !== "idle") return;
    const rect = linkRef.current?.getBoundingClientRect();
    if (rect) setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    setPhase("traveling");
    if (reduced) {
      setPhase("chooser");
      return;
    }
    timerRef.current = window.setTimeout(() => setPhase("chooser"), TRAVEL_MS);
  };

  return (
    <>
      <AnimatePresence initial={false}>
        {phase !== "chooser" && (
          <m.span
            key="pill"
            className="inline-flex"
            variants={BUTTON_VARIANTS}
            initial={hasOpened ? "enterFrom" : "rest"}
            animate={phase === "traveling" ? "travel" : "rest"}
            whileHover={phase === "idle" ? "hover" : undefined}
            whileTap={phase === "idle" ? "tap" : undefined}
            exit={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
            transition={
              phase === "traveling"
                ? { duration: TRAVEL_MS / 1000, ease: EASE }
                : SPRING.soft
            }
          >
            <Link
              ref={linkRef}
              href="/app"
              className={cn(
                "cta-primary tap inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold tracking-[-0.01em] select-none",
                className,
              )}
              onClick={(event) => {
                // Modified clicks (new tab, etc.) keep their normal meaning.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                startTravel();
              }}
              onPointerMove={(event) => {
                if (event.pointerType === "touch") return;
                const rect = event.currentTarget.getBoundingClientRect();
                event.currentTarget.style.setProperty("--mx", `${Math.round(event.clientX - rect.left)}px`);
                event.currentTarget.style.setProperty("--my", `${Math.round(event.clientY - rect.top)}px`);
              }}
            >
              <m.span aria-hidden variants={MARK_VARIANTS} transition={SPRING.soft} className="flex shrink-0">
                {site.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- config-driven logo, same as brand Logo
                  <img
                    src={site.logoUrl}
                    alt=""
                    className="size-5 rounded-md object-contain"
                    draggable={false}
                  />
                ) : (
                  <Planet weight="fill" className="size-5" />
                )}
              </m.span>
              Start chatting
            </Link>
          </m.span>
        )}
      </AnimatePresence>

      {mounted && phase === "traveling" && !reduced && createPortal(<WarpOverlay origin={origin} />, document.body)}

      {mounted &&
        createPortal(
          <AnimatePresence>
            {phase === "chooser" && pos && (
              <m.div
                key="chooser-backdrop"
                aria-hidden
                className="fixed inset-0 z-[80] cursor-pointer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={close}
              />
            )}
            {phase === "chooser" && pos && (
              <m.div
                key="chooser-panel"
                ref={panelRef}
                role="dialog"
                aria-label="Continue to Proxima"
                className="glass-solid fixed z-[81] w-[min(300px,calc(100vw-32px))] rounded-3xl p-3"
                style={{ top: pos.top, left: pos.left }}
                initial={{ opacity: 0, scale: 0.72, y: 12, filter: "blur(6px)" }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.92, y: 8, filter: "blur(4px)" }}
                transition={SPRING.soft}
              >
                <div className="flex items-center gap-2 px-2 pt-1 pb-3">
                  <Planet weight="fill" className="size-4 text-subtle" aria-hidden />
                  <p className="text-sm font-bold tracking-[-0.01em]">Continue to Proxima</p>
                </div>
                <div className="flex flex-col gap-2.5">
                  <ProviderButton
                    provider="google"
                    label="Continue with Google"
                    pendingLabel="Opening Google…"
                    icon={<GoogleIcon />}
                    className="border border-line-strong bg-surface-solid text-fg shadow-glow"
                    csrf={csrf}
                  />
                  <ProviderButton
                    provider="github"
                    label="Continue with GitHub"
                    pendingLabel="Opening GitHub…"
                    icon={<GithubIcon />}
                    className="bg-[#24292f] text-white shadow-glow"
                    csrf={csrf}
                  />
                </div>
              </m.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
