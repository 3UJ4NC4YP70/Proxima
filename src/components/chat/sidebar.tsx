"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  Cloud,
  FacebookLogo,
  GearSix,
  ImageSquare,
  MagnifyingGlass,
  PencilSimple,
  Planet,
  Plus,
  ShieldCheck,
  SidebarSimple,
  Sparkle,
  Trash,
  X,
} from "@phosphor-icons/react";
import { m } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { filterSessions, groupSessionsByDate } from "@/lib/chat/client/group-sessions";
import type { ThemePreference } from "@/lib/theme";
import { useMuffleThemeAudio } from "@/lib/theme/use-theme-audio";
import type { EngineStatus, Profile, SessionSummary } from "@/lib/chat/types";
import { cn } from "@/lib/cn";
import { SPRING } from "@/lib/motion/tokens";
import { site } from "@/lib/site";

type SidebarProps = {
  sessions: SessionSummary[];
  activeKey: string;
  streamingKey: string | null;
  hasMore: boolean;
  engine?: EngineStatus;
  profile: Profile;
  /** Mobile left-side navigation drawer state (ignored on large screens). */
  open: boolean;
  isDesktop: boolean;
  /** Desktop collapsible rail state (persisted in localStorage). */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onClose: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onRequestDelete: (session: SessionSummary) => void;
  onLoadMore: () => void;
  onOpenSettings: () => void;
  onThemeChange: (theme: ThemePreference) => void;
};

export const Sidebar = memo(function Sidebar(props: SidebarProps) {
  const { open, isDesktop, collapsed = false, onClose } = props;
  const panelRef = useRef<HTMLElement>(null);
  const hidden = isDesktop ? collapsed : !open;
  useMuffleThemeAudio(!isDesktop && open, "mobile-sidebar");

  // Mobile drawer: lock background scroll, move focus in, and close on Escape.
  useEffect(() => {
    if (isDesktop || !open) return;
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("button, a, input")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isDesktop, open, onClose]);

  return (
    <>
      {/* Mobile translucent backdrop */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-black/50 backdrop-blur-md transition-opacity duration-300 ease-premium lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <m.aside
        ref={panelRef}
        id="sidebar"
        aria-label="Chat sessions"
        inert={hidden || undefined}
        initial={false}
        animate={isDesktop ? { x: 0 } : { x: open ? 0 : "-100%" }}
        transition={SPRING.gentle}
        drag={isDesktop ? false : "x"}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.35, right: 0.05 }}
        onDragEnd={(_event, info) => {
          if (!isDesktop && (info.offset.x < -80 || info.velocity.x < -550)) onClose();
        }}
        className={cn(
          // Mobile: polished left-side sliding navigation drawer with swipe-left dismiss.
          "fixed inset-y-0 left-0 z-50 flex w-[min(86vw,20rem)] flex-col border-r border-line bg-plate pt-safe pb-safe lg:w-[17.5rem]",
          // Desktop: persistent collapsible left rail.
          collapsed
            ? "lg:hidden"
            : "lg:static lg:z-auto lg:h-auto lg:w-72 lg:shrink-0 lg:translate-x-0 lg:rounded-none lg:border-r lg:pt-0 lg:pb-0 lg:shadow-none",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <SidebarContent {...props} />
        </div>
      </m.aside>
    </>
  );
});

function SidebarContent({
  sessions,
  activeKey,
  streamingKey,
  hasMore,
  profile,
  onToggleCollapse,
  onClose,
  onNewChat,
  onSelect,
  onRename,
  onRequestDelete,
  onLoadMore,
  onOpenSettings,
  onThemeChange,
}: SidebarProps) {
  const [search, setSearch] = useState("");
  const shownName = profile.displayName ?? profile.name ?? "Explorer";

  const grouped = useMemo(() => {
    const filtered = filterSessions(sessions, search);
    return groupSessionsByDate(filtered);
  }, [sessions, search]);

  return (
    <>
      <div className="flex items-center justify-between px-4 pt-5 pb-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <Planet weight="fill" className="size-[18px] shrink-0 self-center text-[var(--accent)]" aria-hidden />
          <span className="truncate text-[12px] font-semibold tracking-[0.3em]">{site.name}</span>
          <span className="measure shrink-0 text-subtle">{site.version}</span>
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden size-9 tap items-center justify-center rounded-md text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg lg:inline-flex"
          >
            <SidebarSimple weight="bold" className="size-5" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sidebar"
          className="inline-flex size-9 tap items-center justify-center rounded-md text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg lg:hidden"
        >
          <X weight="bold" className="size-5" aria-hidden />
        </button>
      </div>

      <div className="flex flex-col gap-2 px-3">
        <button
          type="button"
          onClick={onNewChat}
          className="group flex h-11 tap w-full items-center gap-2.5 rounded-md border border-line-strong bg-bg px-3 text-left text-[13px] font-semibold text-fg transition-[background-color,border-color] duration-200 ease-premium hover:border-fg/30 hover:bg-surface-hover"
        >
          <Plus weight="bold" className="size-4 shrink-0 text-[var(--accent-text)]" aria-hidden />
          <span className="flex-1">New chat</span>
          <span className="measure shrink-0 text-subtle max-sm:hidden">⌘⇧O</span>
        </button>

        {/* Searchable chat history */}
        <div className="relative">
          <MagnifyingGlass
            weight="bold"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats…"
            aria-label="Search chat history"
            className="h-9 w-full rounded-md border border-line bg-bg pr-8 pl-9 text-[13px] font-medium text-fg placeholder:text-subtle focus:border-[var(--accent)] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear chat search"
              className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-subtle hover:bg-surface-hover hover:text-fg"
            >
              <X weight="bold" className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <nav className="mt-3 flex min-h-0 flex-1 flex-col" aria-label="Recent sessions">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
          {sessions.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-subtle">
              No chats yet. Your conversations will appear here.
            </p>
          ) : grouped.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-subtle">No chats matching “{search.trim()}”.</p>
          ) : (
            <div className="flex flex-col gap-5">
              {grouped.map((group) => (
                <div key={group.label}>
                  <h2 className="measure px-2 pb-1.5 text-subtle">
                    {group.label}
                  </h2>
                  <ul className="flex flex-col gap-1">
                    {group.sessions.map((session) => (
                      <SessionItem
                        key={session.id}
                        session={session}
                        active={session.id === activeKey}
                        streaming={session.id === streamingKey}
                        onSelect={onSelect}
                        onRename={onRename}
                        onRequestDelete={onRequestDelete}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {hasMore && !search && (
            <button
              type="button"
              onClick={onLoadMore}
              className="measure mt-2 tap w-full rounded-md text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
            >
              Load more
            </button>
          )}
        </div>
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-line px-2 pt-3 pb-3">
        <p className="measure px-3 pt-0.5 pb-1.5 text-subtle">workspace</p>
        <Link
          href="/studio"
          onClick={onClose}
          className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
        >
          <ImageSquare weight="bold" className="size-[18px]" aria-hidden />
          Image Studio
        </Link>
        <Link
          href="/skills"
          onClick={onClose}
          className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
        >
          <Sparkle weight="bold" className="size-[18px]" aria-hidden />
          Skills
        </Link>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
        >
          <GearSix weight="bold" className="size-[18px]" aria-hidden />
          Settings
        </button>

        <details className="group/more mt-1">
          <summary className="flex h-10 tap cursor-pointer list-none items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-muted [&::-webkit-details-marker]:hidden">
            <span className="grid size-[18px] place-items-center" aria-hidden>
              <span className="h-px w-3.5 bg-current" />
            </span>
            More
          </summary>
          <div className="mt-1 flex flex-col gap-1 pl-2">
            {profile.isAdmin && (
              <Link
                href="/admin"
                onClick={onClose}
                className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
              >
                <ShieldCheck weight="bold" className="size-[18px]" aria-hidden />
                Admin
              </Link>
            )}
            <Link
              href="/sandbox/proof"
              onClick={onClose}
              className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
            >
              <Cloud weight="bold" className="size-[18px]" aria-hidden />
              Cloud Proof
            </Link>
            <a
              href={site.links.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 tap items-center gap-2.5 rounded-md px-3 text-[13px] font-medium text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
            >
              <FacebookLogo weight="fill" className="size-[18px]" aria-hidden />
              Developer on Facebook
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </details>

        <div className="mt-2 flex items-center gap-2.5 rounded-md border border-line px-2 py-2">
          {profile.image ? (
            <Image src={profile.image} alt="" width={32} height={32} className="size-8 rounded-md" />
          ) : (
            <div
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-md bg-inverse text-[13px] font-semibold text-on-inverse"
            >
              {shownName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{shownName}</p>
            <p className="measure text-subtle">personal</p>
          </div>
          <ThemeToggle onToggled={onThemeChange} />
        </div>
      </div>
    </>
  );
}

const SessionItem = memo(function SessionItem({
  session,
  active,
  streaming,
  onSelect,
  onRename,
  onRequestDelete,
}: {
  session: SessionSummary;
  active: boolean;
  streaming: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onRequestDelete: (session: SessionSummary) => void;
}) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  if (editing) {
    return (
      <li>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRename(session.id, inputRef.current?.value ?? "");
            setEditing(false);
          }}
          className="px-1"
        >
          <label htmlFor={`rename-${session.id}`} className="sr-only">
            Rename chat
          </label>
          <input
            id={`rename-${session.id}`}
            ref={inputRef}
            defaultValue={session.title}
            maxLength={120}
            onBlur={(e) => {
              onRename(session.id, e.currentTarget.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            className="h-10 w-full rounded-md border border-line bg-bg px-3 text-[13px] font-medium focus:border-[var(--accent)] focus:outline-none"
          />
        </form>
      </li>
    );
  }

  return (
    <li className="group/item relative">
      {active && (
        <span
          aria-hidden
          className="absolute inset-y-1 left-0 w-px bg-[var(--accent)]"
        />
      )}
      <button
        type="button"
        onClick={() => onSelect(session.id)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex min-h-11 w-full items-center rounded-md py-1.5 pr-[5.25rem] pl-3 text-left transition-colors duration-200",
          active
            ? "bg-surface-hover text-fg"
            : "text-muted hover:bg-surface-hover/70 hover:text-fg",
        )}
      >
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-[13px] tracking-tight",
              active ? "font-semibold" : "font-medium",
            )}
          >
            {session.title}
          </span>
          <span className="measure mt-0.5 flex items-center gap-1.5 text-subtle">
            {streaming && (
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-[var(--accent)] motion-safe:animate-pulse"
              />
            )}
            {streaming ? "replying" : `${session.messageCount} msg`}
          </span>
        </span>
      </button>
      {/* Always visible on touch screens; on mouse screens they appear on hover/focus. */}
      <div className="absolute inset-y-0 right-1 flex items-center gap-0.5 opacity-100 transition-opacity duration-200 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/item:opacity-100 [@media(hover:hover)]:group-hover/item:opacity-100">
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Rename “${session.title}”`}
          className="inline-flex size-11 items-center justify-center rounded-md text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-fg pointer-fine:size-8"
        >
          <PencilSimple weight="bold" className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => onRequestDelete(session)}
          aria-label={`Delete “${session.title}”`}
          className="inline-flex size-11 items-center justify-center rounded-md text-subtle transition-colors duration-200 hover:bg-red-500/10 hover:text-red-500 pointer-fine:size-8"
        >
          <Trash weight="bold" className="size-4" aria-hidden />
        </button>
      </div>
    </li>
  );
});
