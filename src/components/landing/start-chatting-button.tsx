"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { FacebookLogo, InstagramLogo, Planet } from "@phosphor-icons/react/ssr";
import { m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { SPRING, EASE } from "@/lib/motion/tokens";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";
import { WARP_SESSION_KEY, toRgbTriplet } from "./warp-reveal";

/**
 * The landing page's one primary action — same button in the hero and the
 * closing footer call-to-action, so the two never drift apart.
 *
 * Clicking it plays the "time travel" warp — the pill zooms toward the
 * viewer, the planet mark spins a full turn, and a burst of streaking
 * stars rushes past (WarpOverlay) — then the page itself transitions:
 * the button flags the arrival (see WarpReveal in the root layout) and
 * routes to the real /login page, where the warp plays in reverse and
 * the login page materialises through it. One continuous trip from the
 * button into sign-in, with no panel to dismiss or lose.
 *
 * Movement is Motion springs from the shared tokens (grow on hover, sink
 * on press, planet twirl). MotionConfig (reducedMotion="user") drops the
 * transforms for reduced-motion visitors, and the warp is skipped
 * entirely for them — they go straight to /login. Modified clicks (new
 * tab, etc.) and no-JS visits link straight to /login as well.
 */
const TRAVEL_MS = 1000;
const LOGIN_URL = "/login?callbackUrl=%2Fapp";

/** The creator's own profiles — the two halves of the glass block under the CTA. */
const CREATOR_LINKS = [
  { label: "Facebook", href: site.links.facebook, Icon: FacebookLogo },
  { label: "Instagram", href: site.links.instagram, Icon: InstagramLogo },
] as const;

const BUTTON_VARIANTS = {
  rest: { scale: 1, filter: "blur(0px)" },
  hover: { scale: 1.03 },
  tap: { scale: 0.97 },
  travel: { scale: 1.18, filter: "blur(1.2px)" },
};

const MARK_VARIANTS = {
  rest: { rotate: 0, scale: 1 },
  hover: { rotate: -18, scale: 1.12 },
  tap: { rotate: -18, scale: 0.95 },
  travel: { rotate: 360, scale: 1.3 },
};

const BLOCK_VARIANTS = {
  rest: { scale: 1, filter: "blur(0px)" },
  travel: { scale: 1.04, filter: "blur(1.5px)" },
};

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
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
    const stars = Array.from({ length: 160 }, () => spawn(true));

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

type Phase = "idle" | "traveling";

/** subscribe/getSnapshot pair for "has mounted on the client yet" (no SSR mismatch). */
const subscribeNoop = () => () => {};

export function StartChattingButton({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const router = useRouter();
  const linkRef = useRef<HTMLAnchorElement>(null);
  const timerRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  // Portals need document.body; only render the warp once mounted on the client.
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

  const arrive = () => {
    try {
      window.sessionStorage.setItem(WARP_SESSION_KEY, "1");
    } catch {
      // Private mode etc. — arriving without the reverse warp is fine.
    }
    router.push(LOGIN_URL);
  };

  const startTravel = () => {
    if (phase !== "idle") return;
    if (reduced) {
      arrive();
      return;
    }
    const rect = linkRef.current?.getBoundingClientRect();
    if (rect) setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    setPhase("traveling");
    timerRef.current = window.setTimeout(arrive, TRAVEL_MS);
  };

  return (
    <m.span
      className="inline-flex w-[min(20rem,calc(100vw-2.5rem))] flex-col rounded-[1.75rem] border border-white/15 bg-black/30 p-2 shadow-[0_24px_60px_rgb(0_0_0/0.35)] backdrop-blur-xl transition-[border-color] duration-300 hover:border-white/25"
      variants={BLOCK_VARIANTS}
      initial="rest"
      animate={phase === "traveling" ? "travel" : "rest"}
      transition={
        phase === "traveling" ? { duration: TRAVEL_MS / 1000, ease: EASE } : SPRING.soft
      }
    >
      <m.span
        className="inline-flex w-full"
        variants={BUTTON_VARIANTS}
        initial="rest"
        animate={phase === "traveling" ? "travel" : "rest"}
        whileHover={phase === "idle" ? "hover" : undefined}
        whileTap={phase === "idle" ? "tap" : undefined}
        transition={
          phase === "traveling"
            ? { duration: TRAVEL_MS / 1000, ease: EASE }
            : SPRING.soft
        }
      >
        <Link
          ref={linkRef}
          href={LOGIN_URL}
          className={cn(
            "cta-primary tap inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold tracking-[-0.01em] select-none",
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

      <span className="mt-2 flex overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05]">
        {CREATOR_LINKS.map(({ label, href, Icon }, index) => (
          <m.a
            key={label}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 + index * 0.1, duration: 0.45, ease: EASE }}
            whileHover={{ scale: 1.04, transition: { duration: 0.2, delay: 0 } }}
            whileTap={{ scale: 0.96, transition: { duration: 0.15, delay: 0 } }}
            className={cn(
              "tap inline-flex flex-1 items-center justify-center gap-2 px-3 text-xs font-bold text-white transition-colors duration-200 hover:bg-white/10",
              index === 0 && "border-r border-white/10",
            )}
          >
            <Icon weight="fill" className="size-[18px]" aria-hidden />
            {label}
            <span className="sr-only">(opens in a new tab)</span>
          </m.a>
        ))}
      </span>

      {mounted && phase === "traveling" && !reduced && createPortal(<WarpOverlay origin={origin} />, document.body)}
    </m.span>
  );
}
