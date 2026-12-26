"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  CaretDown,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  GithubLogo,
  List,
  MagnifyingGlass,
  NotePencil,
  Palette,
  Planet,
  SlidersHorizontal,
  SmileyWink,
  SpeakerHigh,
  SpeakerSlash,
  Waveform,
} from "@phosphor-icons/react";
import { AnimatePresence, m } from "motion/react";
import dynamic from "next/dynamic";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { exportUrl } from "@/lib/chat/client/api";
import { VOICE_PROFILES } from "@/lib/chat/client/voice";
import { getPeekerCompanion } from "@/lib/chat/client/composer-memes";
import { useComposerVibes } from "@/lib/chat/client/use-composer-vibes";
import type { VoiceMenuProps } from "@/components/chat/voice-menu";
import { cn } from "@/lib/cn";
import { ThemeAudioToggle } from "@/components/theme/theme-audio-toggle";
import { useOptionalTheme } from "@/components/theme/theme-provider";
import { useMuffleThemeAudio } from "@/lib/theme/use-theme-audio";
import { site } from "@/lib/site";

const ThemeMenuContent = dynamic(
  () => import("@/components/theme/theme-menu").then((mod) => mod.ThemeMenuContent),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2 py-2" aria-busy="true">
        <div className="h-12 animate-pulse rounded-xl bg-surface-hover" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-16 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-16 animate-pulse rounded-xl bg-surface-hover" />
        </div>
      </div>
    ),
  },
);

const VoiceMenuContent = dynamic(
  () => import("@/components/chat/voice-menu").then((mod) => mod.VoiceMenuContent),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2 py-2" aria-busy="true">
        <div className="h-12 animate-pulse rounded-xl bg-surface-hover" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
        </div>
      </div>
    ),
  },
);

const GithubConnectorDialog = dynamic(
  () => import("@/components/connectors/github-connector-dialog").then((mod) => mod.GithubConnectorDialog),
  { ssr: false },
);

const VibeMenuContent = dynamic(
  () => import("@/components/chat/composer-vibes").then((mod) => mod.VibeMenuContent),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2 py-2" aria-busy="true">
        <div className="grid grid-cols-2 gap-2">
          <div className="h-11 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-11 animate-pulse rounded-xl bg-surface-hover" />
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
          <div className="h-14 animate-pulse rounded-xl bg-surface-hover" />
        </div>
      </div>
    ),
  },
);

type PanelView = "main" | "sound" | "themes" | "vibes" | "export";

const MORPH_EASE = [0.22, 1, 0.36, 1] as const;

export const ChatHeader = memo(function ChatHeader({
  title,
  activeId,
  sidebarOpen,
  isDesktop,
  desktopCollapsed = false,
  onToggleDesktopSidebar,
  onOpenPalette,
  onOpenSidebar,
  onNewChat,
  voiceInput,
  voiceMenu,
  voiceMenuProps,
}: {
  title: string | null;
  activeId: string | null;
  sidebarOpen: boolean;
  isDesktop: boolean;
  desktopCollapsed?: boolean;
  onToggleDesktopSidebar?: () => void;
  onOpenPalette?: () => void;
  onOpenSidebar: () => void;
  onNewChat: () => void;
  /** Speech-input trigger, organized inside the floating glass controls menu. */
  voiceInput?: ReactNode;
  /** Optional custom voice trigger node (kept for compatibility; prefer voiceMenuProps for in-place morphing). */
  voiceMenu?: ReactNode;
  /** Voice & sound settings wired directly into the smoothly morphing Sound sub-menu. */
  voiceMenuProps?: VoiceMenuProps;
}) {
  const theme = useOptionalTheme()?.theme;
  const [vibes] = useComposerVibes();
  const [controlsOpen, setControlsOpen] = useState(false);
  const [githubOpen, setGithubOpen] = useState(false);
  const [panelView, setPanelView] = useState<PanelView>("main");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [contentHeight, setContentHeight] = useState<number | undefined>(undefined);
  const controlsRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const controlsMenuId = useId();

  useMuffleThemeAudio(
    controlsOpen && (panelView === "themes" || panelView === "sound" || panelView === "vibes"),
    "header-controls-menu",
  );

  // Pre-warm lazy sub-menu chunks the instant the user interacts with Controls
  // so morphing into Themes / Sound / Vibes never flashes a skeleton or double-jumps.
  const preloadSubmenus = useCallback(() => {
    void import("@/components/theme/theme-menu");
    void import("@/components/chat/voice-menu");
    void import("@/components/chat/composer-vibes");
  }, []);

  const closeControls = useCallback(() => {
    setControlsOpen(false);
    setPanelView("main");
    setDirection(1);
    setContentHeight(undefined);
  }, []);

  const navigateView = useCallback((next: PanelView) => {
    setDirection(next === "main" ? -1 : 1);
    setPanelView(next);
  }, []);

  // Measure active view height continuously so the floating glass card morphs its height smoothly.
  useLayoutEffect(() => {
    if (!controlsOpen) return;
    const node = measureRef.current;
    if (!node) return;
    const sync = () => {
      const h = Math.ceil(node.getBoundingClientRect().height || node.offsetHeight);
      if (h > 0) setContentHeight(h);
    };
    sync();
    const raf = window.requestAnimationFrame(sync);
    if (typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(raf);
    }
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [controlsOpen, panelView]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (controlsRef.current?.contains(target)) return;
      if (target.closest('[role="dialog"]')) return;
      closeControls();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (panelView !== "main") {
        navigateView("main");
      } else {
        closeControls();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [controlsOpen, panelView, closeControls, navigateView]);

  const exportItems = [
    ...(activeId
      ? [
          { label: "This chat · Markdown", href: exportUrl(activeId, "md") },
          { label: "This chat · JSON", href: exportUrl(activeId, "json") },
        ]
      : []),
    { label: "All chats · Markdown", href: exportUrl(null, "md") },
    { label: "All chats · JSON", href: exportUrl(null, "json") },
  ];

  const voiceEnabled = voiceMenuProps?.settings.enabled ?? false;
  const voiceSpeaking = voiceMenuProps?.speaking ?? false;
  const activeVoiceLabel = voiceMenuProps
    ? VOICE_PROFILES[voiceMenuProps.settings.voice].label
    : null;

  const activeCompanion = getPeekerCompanion(vibes.peekerId);

  const panelWidthClass =
    panelView === "themes" || panelView === "sound" || panelView === "vibes"
      ? "w-[min(92vw,22rem)]"
      : "w-[min(90vw,19rem)]";

  const viewAriaLabel =
    panelView === "themes"
      ? "Theme menu"
      : panelView === "sound"
        ? "Sound and voice menu"
        : panelView === "vibes"
          ? "Memes and aesthetic vibes"
          : panelView === "export"
            ? "Export menu"
            : "Workspace controls";

  return (
    <div className="shrink-0 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 sm:px-4">
      <header className="relative z-20 mx-auto flex max-w-5xl items-center gap-1.5 rounded-[1.5rem] px-2.5 py-1.5 sm:gap-2.5 sm:px-3.5">
        {/*
         * Separate sibling backdrop layer so <header> itself does NOT become a CSS Backdrop Root;
         * this allows the floating Controls / Sound / Themes card below to apply real backdrop-filter
         * blur over the scrolling chat messages behind it.
         */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 rounded-[1.5rem] glass-header"
        />

        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open chat sessions"
          aria-controls="sidebar"
          aria-expanded={isDesktop ? undefined : sidebarOpen}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg sm:size-10 lg:hidden"
        >
          <List weight="bold" className="size-5" aria-hidden />
        </button>

        {desktopCollapsed && onToggleDesktopSidebar && (
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="hidden size-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg lg:inline-flex"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
        )}

        <div className="min-w-0 flex-1 px-1">
          <h1 className="flex items-center gap-2 text-base font-black tracking-tight sm:text-lg">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full glass-pill">
              <Planet weight="fill" className="size-4 text-fg proxima-logo-glow" aria-hidden />
            </span>
            <span className="proxima-text-glow">{site.shortName}</span>
            {title && (
              <span className="hidden min-w-0 truncate text-sm font-semibold text-muted md:inline">
                · {title}
              </span>
            )}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onNewChat}
            aria-label="New chat"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg sm:size-10 lg:hidden"
          >
            <NotePencil weight="bold" className="size-4.5" aria-hidden />
          </button>

          <button
            type="button"
            onClick={() => setGithubOpen(true)}
            aria-label="GitHub connector"
            title="Connect GitHub repositories"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg sm:size-10"
          >
            <GithubLogo weight="fill" className="size-4.5" aria-hidden />
          </button>

          {/* Unified liquid-morphing frosted glass hub: Controls ↔ Sound & Voice ↔ Themes ↔ Export */}
          <div ref={controlsRef} className="relative">
            <button
              type="button"
              onPointerEnter={preloadSubmenus}
              onFocus={preloadSubmenus}
              onClick={() => {
                if (controlsOpen) {
                  closeControls();
                } else {
                  preloadSubmenus();
                  setPanelView("main");
                  setDirection(1);
                  setControlsOpen(true);
                }
              }}
              aria-label="Open controls menu"
              aria-haspopup="menu"
              aria-expanded={controlsOpen}
              aria-controls={controlsMenuId}
              className={cn(
                "relative inline-flex h-9 items-center gap-1.5 rounded-full glass-pill px-3 text-xs font-semibold transition-colors duration-200 hover:border-[var(--glass-border-strong)] hover:bg-surface-hover hover:text-fg sm:h-10 sm:px-3.5",
                controlsOpen ? "border-[var(--glass-border-strong)] text-fg" : "text-muted",
              )}
            >
              <SlidersHorizontal weight="bold" className="size-4 shrink-0" aria-hidden />
              <span className="hidden sm:inline">Controls</span>
              {voiceEnabled && (
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full bg-[var(--accent)]",
                    voiceSpeaking && "animate-pulse",
                  )}
                />
              )}
              <CaretDown
                weight="bold"
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-200",
                  controlsOpen && "rotate-180",
                )}
                aria-hidden
              />
            </button>

            <AnimatePresence>
              {controlsOpen && (
                <m.div
                  id={controlsMenuId}
                  role="region"
                  aria-label={viewAriaLabel}
                  initial={{ opacity: 0, y: -8, scale: 0.96, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -6, scale: 0.97, filter: "blur(4px)" }}
                  transition={{ duration: 0.28, ease: MORPH_EASE }}
                  className={cn(
                    "absolute top-full right-0 z-30 mt-2.5 overflow-hidden rounded-3xl glass-dropdown p-3 will-change-[width,transform,opacity] transition-[width] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                    panelWidthClass,
                  )}
                >
                  <m.div
                    initial={false}
                    animate={contentHeight ? { height: contentHeight } : undefined}
                    transition={{ duration: 0.34, ease: MORPH_EASE }}
                    className="relative overflow-hidden will-change-[height]"
                  >
                    <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                      {panelView === "main" && (
                        <m.div
                          key="main"
                          ref={measureRef}
                          custom={direction}
                          initial={{ opacity: 0, x: direction * -14, scale: 0.985, filter: "blur(4px)" }}
                          animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                          exit={{ opacity: 0, x: direction * -14, scale: 0.985, filter: "blur(4px)" }}
                          transition={{ duration: 0.26, ease: MORPH_EASE }}
                          className="space-y-2.5"
                        >
                            {/* Voice & Audio quick bar + Sound morph row */}
                            <div>
                              <p className="mb-1.5 px-1 text-[11px] font-semibold text-subtle">
                                Voice and sound
                              </p>
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5 rounded-2xl glass-pill p-1.5">
                                  <div className="flex items-center gap-1">
                                    {voiceInput}
                                    {!voiceMenuProps && voiceMenu}
                                  </div>
                                  <ThemeAudioToggle />
                                </div>

                                {voiceMenuProps && (
                                  <button
                                    type="button"
                                    onClick={() => navigateView("sound")}
                                    aria-label="Open sound and voice menu"
                                    className="flex w-full items-center justify-between gap-2.5 rounded-2xl glass-pill px-3 py-2.5 text-left transition-colors duration-200 hover:border-[var(--glass-border-strong)] hover:bg-surface-hover"
                                  >
                                    <span className="flex min-w-0 items-center gap-2.5">
                                      <span
                                        className={cn(
                                          "relative inline-flex size-8 shrink-0 items-center justify-center rounded-xl",
                                          voiceEnabled
                                            ? "bg-[var(--accent)]/15 text-[var(--accent-text)]"
                                            : "bg-surface-hover text-fg",
                                        )}
                                      >
                                        {voiceEnabled ? (
                                          <SpeakerHigh weight="fill" className="size-4.5" aria-hidden />
                                        ) : (
                                          <SpeakerSlash weight="bold" className="size-4.5" aria-hidden />
                                        )}
                                        {voiceEnabled && (
                                          <span
                                            aria-hidden
                                            className={cn(
                                              "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-[var(--accent)] ring-2 ring-surface-solid",
                                              voiceSpeaking && "animate-pulse",
                                            )}
                                          />
                                        )}
                                      </span>
                                      <span className="min-w-0">
                                        <span className="block text-[13px] font-semibold text-fg">
                                          Sound &amp; voice
                                        </span>
                                        <span className="block truncate text-[11px] text-muted">
                                          {voiceEnabled
                                            ? `${activeVoiceLabel} · On`
                                            : `${activeVoiceLabel} · Off`}
                                        </span>
                                      </span>
                                    </span>
                                    <CaretRight
                                      weight="bold"
                                      className="size-4 shrink-0 text-subtle"
                                      aria-hidden
                                    />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Appearance & Workspace tools */}
                            <div>
                              <p className="mb-1.5 px-1 text-[11px] font-semibold text-subtle">
                                Workspace
                              </p>
                              <div className="space-y-1.5">
                                <button
                                  type="button"
                                  onClick={() => navigateView("themes")}
                                  aria-label="Open theme menu"
                                  className="flex w-full items-center justify-between gap-2.5 rounded-2xl glass-pill px-3 py-2.5 text-left transition-colors duration-200 hover:border-[var(--glass-border-strong)] hover:bg-surface-hover"
                                >
                                  <span className="flex min-w-0 items-center gap-2.5">
                                    <span className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface-hover text-fg">
                                      <Palette weight="bold" className="size-4.5" aria-hidden />
                                      <span
                                        aria-hidden
                                        className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-surface-solid"
                                        style={{ backgroundColor: theme?.tokens.accent }}
                                      />
                                    </span>
                                      <span className="min-w-0">
                                        <span className="block text-[13px] font-semibold text-fg">
                                          Themes
                                        </span>
                                        <span className="block truncate text-[11px] text-muted">
                                          {theme?.name}
                                        </span>
                                      </span>
                                  </span>
                                  <CaretRight
                                    weight="bold"
                                    className="size-4 shrink-0 text-subtle"
                                    aria-hidden
                                  />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => navigateView("vibes")}
                                  aria-label="Open memes and aesthetic vibes menu"
                                  className="flex w-full items-center justify-between gap-2.5 rounded-2xl glass-pill px-3 py-2.5 text-left transition-colors duration-200 hover:border-[var(--glass-border-strong)] hover:bg-surface-hover"
                                >
                                  <span className="flex min-w-0 items-center gap-2.5">
                                    <span
                                      className={cn(
                                        "inline-flex size-8 shrink-0 items-center justify-center rounded-xl",
                                        vibes.memesEnabled || vibes.peekerEnabled
                                          ? "bg-[var(--accent)]/15 text-[var(--accent-text)]"
                                          : "bg-surface-hover text-fg",
                                      )}
                                    >
                                      <SmileyWink weight="bold" className="size-4.5" aria-hidden />
                                    </span>
                                    <span className="min-w-0">
                                      <span className="block text-[13px] font-semibold text-fg">
                                        Vibes &amp; memes
                                      </span>
                                      <span className="block truncate text-[11px] font-medium text-muted">
                                        {vibes.peekerEnabled
                                          ? `${activeCompanion.label} · ${vibes.memesEnabled ? "Memes on" : "Memes off"}`
                                          : vibes.memesEnabled
                                            ? "Auto memes on"
                                            : "Off"}
                                      </span>
                                    </span>
                                  </span>
                                  <CaretRight
                                    weight="bold"
                                    className="size-4 shrink-0 text-subtle"
                                    aria-hidden
                                  />
                                </button>

                                <div className="grid grid-cols-2 gap-1.5">
                                  {onOpenPalette ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        closeControls();
                                        onOpenPalette();
                                      }}
                                      aria-label="Open command palette"
                                      title="Quick search"
                                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl glass-pill px-3 text-xs font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                                    >
                                      <MagnifyingGlass weight="bold" className="size-4" aria-hidden />
                                      <span>Search</span>
                                    </button>
                                  ) : (
                                    <span />
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => navigateView("export")}
                                    aria-label="Open export menu"
                                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl glass-pill px-3 text-xs font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                                  >
                                    <DownloadSimple weight="bold" className="size-4" aria-hidden />
                                    <span>Export</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </m.div>
                        )}

                        {panelView === "sound" && voiceMenuProps && (
                          <m.div
                            key="sound"
                            ref={measureRef}
                            role="dialog"
                            aria-label="Sound and voice"
                            initial={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            transition={{ duration: 0.26, ease: MORPH_EASE }}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-2">
                              <button
                                type="button"
                                onClick={() => navigateView("main")}
                                aria-label="Back to controls"
                                className="inline-flex h-8 items-center gap-1 rounded-full glass-pill px-2.5 text-[11px] font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                              >
                                <CaretLeft weight="bold" className="size-3.5" aria-hidden />
                                <span>Back</span>
                              </button>
                              <span className="flex items-center gap-1.5 pr-1 text-[13px] font-semibold text-fg">
                                <Waveform
                                  weight="bold"
                                  aria-hidden
                                  className={cn(
                                    "size-4 text-subtle",
                                    voiceSpeaking && "animate-pulse text-[var(--accent-text)]",
                                  )}
                                />
                                Sound &amp; voice
                              </span>
                            </div>
                            <div className="max-h-[min(68dvh,28rem)] overflow-y-auto overscroll-contain pr-0.5">
                              <VoiceMenuContent {...voiceMenuProps} showHeader={false} />
                            </div>
                          </m.div>
                        )}

                        {panelView === "themes" && (
                          <m.div
                            key="themes"
                            ref={measureRef}
                            role="menu"
                            aria-label="Theme"
                            initial={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            transition={{ duration: 0.26, ease: MORPH_EASE }}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-2">
                              <button
                                type="button"
                                onClick={() => navigateView("main")}
                                aria-label="Back to controls"
                                className="inline-flex h-8 items-center gap-1 rounded-full glass-pill px-2.5 text-[11px] font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                              >
                                <CaretLeft weight="bold" className="size-3.5" aria-hidden />
                                <span>Back</span>
                              </button>
                              <span className="flex items-center gap-1.5 pr-1 text-[13px] font-semibold text-fg">
                                <span
                                  aria-hidden
                                  className="size-2 rounded-full"
                                  style={{ backgroundColor: theme?.tokens.accent }}
                                />
                                Themes
                              </span>
                            </div>
                            <div className="max-h-[min(68dvh,28rem)] overflow-y-auto overscroll-contain pr-0.5">
                              <ThemeMenuContent syncAccount onAfterSelect={closeControls} />
                            </div>
                          </m.div>
                        )}

                        {panelView === "vibes" && (
                          <m.div
                            key="vibes"
                            ref={measureRef}
                            role="dialog"
                            aria-label="Memes and aesthetic vibes"
                            initial={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            transition={{ duration: 0.26, ease: MORPH_EASE }}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-2">
                              <button
                                type="button"
                                onClick={() => navigateView("main")}
                                aria-label="Back to controls"
                                className="inline-flex h-8 items-center gap-1 rounded-full glass-pill px-2.5 text-[11px] font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                              >
                                <CaretLeft weight="bold" className="size-3.5" aria-hidden />
                                <span>Back</span>
                              </button>
                              <span className="flex items-center gap-1.5 pr-1 text-[13px] font-semibold text-fg">
                                <SmileyWink weight="fill" className="size-4 text-[var(--accent-text)]" aria-hidden />
                                Vibes &amp; memes
                              </span>
                            </div>
                            <div className="max-h-[min(68dvh,28rem)] overflow-y-auto overscroll-contain pr-0.5">
                              <VibeMenuContent showHeader={false} onClose={closeControls} />
                            </div>
                          </m.div>
                        )}

                        {panelView === "export" && (
                          <m.div
                            key="export"
                            ref={measureRef}
                            role="menu"
                            aria-label="Export"
                            initial={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                            exit={{ opacity: 0, x: 14, scale: 0.985, filter: "blur(4px)" }}
                            transition={{ duration: 0.26, ease: MORPH_EASE }}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-2">
                              <button
                                type="button"
                                onClick={() => navigateView("main")}
                                aria-label="Back to controls"
                                className="inline-flex h-8 items-center gap-1 rounded-full glass-pill px-2.5 text-[11px] font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
                              >
                                <CaretLeft weight="bold" className="size-3.5" aria-hidden />
                                <span>Back</span>
                              </button>
                              <span className="pr-1 text-[13px] font-semibold text-fg">
                                Export
                              </span>
                            </div>
                            <div className="space-y-1">
                              {exportItems.map((item) => (
                                <a
                                  key={item.href}
                                  role="menuitem"
                                  href={item.href}
                                  download
                                  onClick={closeControls}
                                  className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold transition-colors duration-200 hover:bg-surface-hover focus:bg-surface-hover focus:outline-none"
                                >
                                  <DownloadSimple weight="bold" className="size-4 text-muted" aria-hidden />
                                  {item.label}
                                </a>
                              ))}
                            </div>
                          </m.div>
                        )}
                      </AnimatePresence>
                  </m.div>
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>
      {githubOpen && (
        <GithubConnectorDialog open onClose={() => setGithubOpen(false)} />
      )}
    </div>
  );
});
