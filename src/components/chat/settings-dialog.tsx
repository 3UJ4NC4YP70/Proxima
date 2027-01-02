"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  Brain,
  Check,
  DownloadSimple,
  Palette,
  PencilSimple,
  SignOut,
  SlidersHorizontal,
  Sparkle,
  Trash,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { signOutAction } from "@/app/app/actions";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTheme } from "@/components/theme/theme-provider";
import { api } from "@/lib/chat/client/api";
import { useComposerVibes } from "@/lib/chat/client/use-composer-vibes";
import type { Profile } from "@/lib/chat/types";
import { cn } from "@/lib/cn";
import {
  GroupLabel,
  NameAgeFields,
  SettingsGroup,
  SwitchRow,
  validateProfile,
} from "@/components/settings/fields";
import { ThemePicker } from "@/components/theme/theme-picker";
import { MAX_SELECTED_SKILLS } from "@/lib/skills/constants";
import type { SkillState } from "@/lib/skills/catalog";
import { customThemePayload } from "@/lib/theme/palettes";

export type SettingsTab = "general" | "memory" | "skills";

type Notify = (message: string, kind?: "info" | "success" | "error") => void;

type MemoryRow = {
  id: string;
  text: string;
  category: string;
  createdAt: string;
  expiresAt: string | null;
};

/**
 * Unified tabbed Settings dialog inside /app:
 *  - General: Profile, themes, vibes, particles, clear chats, sign out.
 *  - Memory:  Toggle memory on/off, inspect, edit, export, or wipe saved notes.
 *  - Skills:  Choose up to 3 installed skills to guide every chat reply.
 */
export function SettingsDialog({
  open,
  profile,
  initialTab = "general",
  onClose,
  onSaved,
  onClearAll,
  notify,
}: {
  open: boolean;
  profile: Profile;
  initialTab?: SettingsTab;
  onClose: () => void;
  onSaved: (profile: Profile) => void;
  onClearAll: () => Promise<boolean>;
  notify: Notify;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Settings"
      description="Saved to your account on every device."
      className="max-w-2xl"
    >
      {/* Remount each time it opens so it shows the latest values. */}
      {open && (
        <SettingsTabsBody
          profile={profile}
          initialTab={initialTab}
          onClose={onClose}
          onSaved={onSaved}
          onClearAll={onClearAll}
          notify={notify}
        />
      )}
    </Dialog>
  );
}

function SettingsTabsBody({
  profile,
  initialTab,
  onClose,
  onSaved,
  onClearAll,
  notify,
}: {
  profile: Profile;
  initialTab: SettingsTab;
  onClose: () => void;
  onSaved: (profile: Profile) => void;
  onClearAll: () => Promise<boolean>;
  notify: Notify;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: "general", label: "General", icon: <SlidersHorizontal weight="bold" className="size-4" aria-hidden /> },
    { id: "memory", label: "Memory", icon: <Brain weight="bold" className="size-4" aria-hidden /> },
    { id: "skills", label: "Skills", icon: <Sparkle weight="bold" className="size-4" aria-hidden /> },
  ];

  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Standard tablist keys: ←/→ move (and select) tabs, Home/End jump to the ends.
  const onTabListKeyDown = (event: React.KeyboardEvent) => {
    const current = tabs.findIndex((item) => item.id === tab);
    const wrap = (i: number) => ((i % tabs.length) + tabs.length) % tabs.length;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = wrap(current + 1);
    else if (event.key === "ArrowLeft") next = wrap(current - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    setTab(tabs[next].id);
    tabRefs.current[next]?.focus({ preventScroll: true });
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      <div
        role="tablist"
        aria-label="Settings sections"
        onKeyDown={onTabListKeyDown}
        className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface-hover p-1"
      >
        {tabs.map((item, index) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${baseId}-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${baseId}-panel`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold tracking-wide transition-colors duration-200 sm:text-sm",
                active ? "bg-inverse text-on-inverse" : "text-muted hover:text-fg",
              )}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${tab}`}>
        {tab === "general" && (
          <GeneralSettingsTab
            profile={profile}
            onClose={onClose}
            onSaved={onSaved}
            onClearAll={onClearAll}
            notify={notify}
          />
        )}
        {tab === "memory" && <MemorySettingsTab notify={notify} onClose={onClose} />}
        {tab === "skills" && <SkillsSettingsTab notify={notify} onClose={onClose} />}
      </div>
    </div>
  );
}

function GeneralSettingsTab({
  profile,
  onClose,
  onSaved,
  onClearAll,
  notify,
}: {
  profile: Profile;
  onClose: () => void;
  onSaved: (profile: Profile) => void;
  onClearAll: () => Promise<boolean>;
  notify: Notify;
}) {
  const { preference, paletteId, customThemes } = useTheme();
  const [name, setName] = useState(profile.displayName ?? profile.name?.split(" ")[0] ?? "");
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [particles, setParticles] = useState(profile.particles);
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; age?: string }>({});
  const [vibes, setVibes] = useComposerVibes();
  const ids = {
    name: useId(),
    age: useId(),
    particles: useId(),
    memes: useId(),
    peeker: useId(),
  };

  const save = async () => {
    const ageNumber = Number(age);
    const nextErrors = validateProfile(name, age);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      const { profile: saved } = await api.updateProfile({
        displayName: name.trim(),
        age: ageNumber,
        // The picker already applied (and saved) these; sending them keeps one source of truth.
        theme: preference,
        themePalette: paletteId,
        customThemes: customThemes.map(customThemePayload),
        particles,
      });
      onSaved(saved);
      notify("Settings saved.", "success");
      onClose();
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-4 sm:gap-5"
    >
      <div className="flex flex-col gap-2 sm:gap-2.5">
        <GroupLabel icon={<UserCircle weight="bold" className="size-3.5" aria-hidden />}>Profile</GroupLabel>
        <NameAgeFields ids={ids} name={name} age={age} errors={errors} onName={setName} onAge={setAge} />
      </div>

      <div className="flex flex-col gap-2 sm:gap-2.5">
        <GroupLabel icon={<Palette weight="bold" className="size-3.5" aria-hidden />}>Appearance</GroupLabel>
        <ThemePicker notify={notify} />
      </div>

      <SettingsGroup title="Preferences" icon={<SlidersHorizontal weight="bold" className="size-3.5" aria-hidden />}>
        <SwitchRow
          bare
          id={ids.memes}
          title="Typing-box memes"
          hint="Show playful reactions in the composer when you type certain words."
          checked={vibes.memesEnabled}
          onChange={(memesEnabled) => setVibes({ memesEnabled })}
        />

        <SwitchRow
          bare
          id={ids.peeker}
          title="Peeking companion"
          hint="Show a small companion at the edge of the composer."
          checked={vibes.peekerEnabled}
          onChange={(peekerEnabled) => setVibes({ peekerEnabled })}
        />

        <SwitchRow
          bare
          id={ids.particles}
          title="Background particles"
          hint="Turn off to save battery."
          checked={particles}
          onChange={setParticles}
        />


      </SettingsGroup>

      <Button type="submit" size="lg" disabled={saving}>
        {saving ? "Saving…" : "Save changes"}
      </Button>

      <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:pt-5">
        <Button variant="danger" className="flex-1" onClick={() => setConfirmClear(true)}>
          <Trash weight="bold" className="size-4" aria-hidden /> Delete all chats
        </Button>
        <Button variant="secondary" className="flex-1" onClick={() => void signOutAction()}>
          <SignOut weight="bold" className="size-4" aria-hidden /> Sign out
        </Button>
      </div>

      <p className="text-center text-[11px] text-subtle">
        Signed in as {profile.email} ·{" "}
        <Link href="/settings" className="font-bold text-muted underline underline-offset-2 hover:text-fg">
          All settings
        </Link>{" "}
        (download your data, delete account)
      </p>

      <ConfirmDialog
        open={confirmClear}
        title="Delete all chats?"
        message="This permanently deletes every chat in your account. Your settings are kept. This can't be undone."
        confirmLabel="Delete everything"
        busy={clearing}
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          setClearing(true);
          const ok = await onClearAll();
          setClearing(false);
          setConfirmClear(false);
          if (ok) onClose();
        }}
      />
    </form>
  );
}

function MemorySettingsTab({ notify, onClose }: { notify: Notify; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [items, setItems] = useState<MemoryRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const switchId = useId();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.listMemories();
        if (cancelled) return;
        setEnabled(data.enabled);
        setItems(data.memories);
      } catch (error) {
        if (!cancelled) notify((error as Error).message, "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const toggleMemory = async (next: boolean) => {
    setBusy(true);
    try {
      await api.setMemoryEnabled(next);
      setEnabled(next);
      notify(next ? "Memory is on." : "Memory is off. Nothing new is saved.", "success");
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editing || !editing.text.trim()) return;
    setBusy(true);
    try {
      const { memory } = await api.editMemory(editing.id, editing.text.trim());
      setItems((curr) => curr.map((item) => (item.id === memory.id ? { ...item, text: memory.text } : item)));
      setEditing(null);
      notify("Memory updated.", "success");
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const forgetOne = async (id: string) => {
    setBusy(true);
    try {
      await api.forgetMemory(id);
      setItems((curr) => curr.filter((item) => item.id !== id));
      notify("Forgotten.", "success");
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 text-[13px] text-muted sm:min-h-48 sm:text-sm">
        <Spinner className="size-5" label="Loading memory" />
        <span>Loading memories…</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <SwitchRow
        id={switchId}
        title="Remember facts between chats"
        hint="Short notes PROXIMA keeps across conversations — every note is yours to edit or delete."
        checked={enabled}
        disabled={busy}
        onChange={(next) => void toggleMemory(next)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold tracking-[0.2em] text-muted uppercase">
          Saved notes ({items.length})
        </p>
        <div className="flex items-center gap-2">
          <a
            href="/api/memory?format=md"
            download
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-3 text-[11px] font-bold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg sm:min-h-9"
          >
            <DownloadSimple weight="bold" className="size-3.5" aria-hidden /> Export
          </a>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-500/25 px-3 text-[11px] font-bold text-red-500 transition-colors duration-200 hover:bg-red-500/10 sm:min-h-9"
            >
              <Trash weight="bold" className="size-3.5" aria-hidden /> Wipe all
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-3 text-[13px] text-muted sm:p-4 sm:text-sm">
          No saved memories yet.{enabled ? " Say “remember that …” in chat to save one." : ""}
        </p>
      ) : (
        <ul className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-2xl border border-line">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 px-3 py-2.5 transition-colors duration-150 hover:bg-surface-hover/60"
            >
              {editing?.id === item.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveEdit();
                  }}
                  className="flex flex-1 items-center gap-1.5"
                >
                  <input
                    aria-label="Memory text"
                    value={editing.text}
                    onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                    maxLength={240}
                    className="h-9 flex-1 rounded-xl border border-line-strong bg-surface-solid px-2.5 text-sm font-medium focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    aria-label="Save memory"
                    className="inline-flex size-11 items-center justify-center rounded-xl bg-inverse text-on-inverse sm:size-9"
                  >
                    <Check weight="bold" className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    aria-label="Cancel edit"
                    className="inline-flex size-11 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-fg sm:size-9"
                  >
                    <X weight="bold" className="size-4" aria-hidden />
                  </button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium sm:text-sm">{item.text}</p>
                    <p className="text-[10px] font-bold tracking-wider text-subtle uppercase">{item.category}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing({ id: item.id, text: item.text })}
                    aria-label="Edit memory"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-fg sm:size-9"
                  >
                    <PencilSimple weight="bold" className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => void forgetOne(item.id)}
                    disabled={busy}
                    aria-label="Forget memory"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-red-500/10 hover:text-red-500 sm:size-9"
                  >
                    <Trash weight="bold" className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex justify-end border-t border-line pt-3">
        <ButtonLink href="/settings/memory" variant="secondary" onClick={onClose}>
          Open full Memory page
        </ButtonLink>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Forget all memories?"
        message="This permanently removes every saved memory from your account. This can't be undone."
        confirmLabel="Forget everything"
        busy={busy}
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api.clearMemory();
            setItems([]);
            notify("All memories cleared.", "success");
          } catch (error) {
            notify((error as Error).message, "error");
          } finally {
            setBusy(false);
            setConfirmClear(false);
          }
        }}
      />
    </div>
  );
}

function SkillsSettingsTab({ notify, onClose }: { notify: Notify; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState<SkillState[]>([]);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const idPrefix = useId();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.listSkills();
        if (!cancelled) setSkills(data.skills);
      } catch (error) {
        if (!cancelled) notify((error as Error).message, "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const installed = skills.filter((skill) => skill.installed);
  const selectedCount = installed.filter((skill) => skill.enabled && skill.selected).length;

  const setSelected = async (skill: SkillState, selected: boolean) => {
    if (pendingIds.has(skill.id)) return;
    if (selected && !skill.enabled) {
      notify("Enable this skill in the Skills library first.", "info");
      return;
    }
    if (selected && selectedCount >= MAX_SELECTED_SKILLS) {
      notify(`Choose up to ${MAX_SELECTED_SKILLS} skills for chat replies.`, "info");
      return;
    }

    setPendingIds((curr) => new Set(curr).add(skill.id));
    try {
      const result = await api.updateSkill({ action: "set-selected", skillId: skill.id, selected });
      setSkills((curr) =>
        curr.map((item) => (item.id === skill.id ? { ...item, selected: result.selected } : item)),
      );
      notify(
        selected
          ? `${skill.displayName} will guide every reply.`
          : `${skill.displayName} removed from chat replies.`,
        "success",
      );
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setPendingIds((curr) => {
        const next = new Set(curr);
        next.delete(skill.id);
        return next;
      });
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 text-[13px] text-muted sm:min-h-48 sm:text-sm">
        <Spinner className="size-5" label="Loading skills" />
        <span>Loading skills…</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <p>Choose up to {MAX_SELECTED_SKILLS} enabled skills to guide your chats.</p>
        <span aria-live="polite" className="rounded-full border border-line px-2.5 py-1 font-bold tabular-nums">
          {selectedCount}/{MAX_SELECTED_SKILLS} selected
        </span>
      </div>

      {installed.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-3 text-[13px] text-muted sm:p-4 sm:text-sm">
          You haven&apos;t installed any skills yet. Open the Skills library to install built-in skills.
        </p>
      ) : (
        <div className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-2xl border border-line">
          {installed.map((skill) => {
            const atLimit = !skill.selected && selectedCount >= MAX_SELECTED_SKILLS;
            const disabled = !skill.enabled || pendingIds.has(skill.id) || atLimit;
            return (
              <SwitchRow
                bare
                key={skill.id}
                id={`${idPrefix}-${skill.id}`}
                title={skill.displayName}
                hint={
                  skill.enabled
                    ? `${skill.category} · ${skill.summary}`
                    : "Enable this skill in the Skills library first."
                }
                checked={skill.selected}
                disabled={disabled}
                onChange={(next) => void setSelected(skill, next)}
              />
            );
          })}
        </div>
      )}

      <div className="flex justify-end border-t border-line pt-3">
        <ButtonLink href="/skills" variant="secondary" onClick={onClose}>
          Browse Skills library
        </ButtonLink>
      </div>
    </div>
  );
}
