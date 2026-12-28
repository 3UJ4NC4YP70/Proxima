"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { m } from "motion/react";
import { FileMd, PencilSimple, Sparkle, Trash, UploadSimple } from "@phosphor-icons/react";
import {
  CUSTOM_SKILL_LIMITS,
  CUSTOM_SKILLS_STORAGE_KEY,
  createCustomSkill,
  enabledCustomSkillPayload,
  loadCustomSkills,
  parseCustomSkillFile,
  saveCustomSkills,
  type CustomSkill,
} from "@/lib/skills/custom";
import { cn } from "@/lib/cn";

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-white/30";

/** Same-tab change signal for the device-stored skills (plus cross-tab `storage`). */
const CUSTOM_SKILLS_EVENT = "proxima:custom-skills-change";
const EMPTY_SKILLS: readonly CustomSkill[] = [];

function subscribeCustomSkills(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CUSTOM_SKILLS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CUSTOM_SKILLS_EVENT, callback);
  };
}

// useSyncExternalStore needs a stable snapshot reference between changes;
// cache the parsed list keyed by the raw stored string.
let snapshotRaw: string | null = null;
let snapshotSkills: CustomSkill[] = [];
let snapshotReady = false;

function getCustomSkillsSnapshot(): CustomSkill[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CUSTOM_SKILLS_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (!snapshotReady || raw !== snapshotRaw) {
    snapshotReady = true;
    snapshotRaw = raw;
    snapshotSkills = raw ? loadCustomSkills() : [];
  }
  return snapshotSkills;
}

const getServerCustomSkills = (): readonly CustomSkill[] => EMPTY_SKILLS;

/**
 * The user's own skill workspace: write a skill by hand or import a .md
 * file, then enable it and Proxima applies it to replies (first three
 * enabled skills are sent with each request). Skills live only on this
 * device and are never executed — they guide the reply as instructions.
 */
export function CustomSkillsWorkspace() {
  const skills = useSyncExternalStore(
    subscribeCustomSkills,
    getCustomSkillsSnapshot,
    getServerCustomSkills,
  );
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const persist = (next: CustomSkill[]) => {
    saveCustomSkills(next);
    window.dispatchEvent(new Event(CUSTOM_SKILLS_EVENT));
  };

  const resetForm = () => {
    setName("");
    setInstructions("");
    setEditingId(null);
  };

  const submit = () => {
    if (!name.trim() || !instructions.trim()) {
      setNotice("Give the skill a name and some instructions first.");
      return;
    }
    if (editingId) {
      persist(
        skills.map((skill) =>
          skill.id === editingId
            ? {
                ...skill,
                name: name.trim().slice(0, CUSTOM_SKILL_LIMITS.maxNameLength),
                instructions: instructions.trim().slice(0, CUSTOM_SKILL_LIMITS.maxInstructionsLength),
              }
            : skill,
        ),
      );
      setNotice("Skill updated — it applies to your next replies.");
    } else {
      if (skills.length >= CUSTOM_SKILL_LIMITS.maxStored) {
        setNotice(`You can keep up to ${CUSTOM_SKILL_LIMITS.maxStored} custom skills on this device.`);
        return;
      }
      persist([...skills, createCustomSkill(name, instructions)]);
      setNotice("Skill added and enabled — Proxima will follow it in chat.");
    }
    resetForm();
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseCustomSkillFile(file.name, await file.text());
      setName(parsed.name);
      setInstructions(parsed.instructions);
      setEditingId(null);
      setNotice(`Imported “${parsed.name}” from ${file.name} — review it, then add the skill.`);
    } catch {
      setNotice("That file could not be read. Try a plain .md or .txt file.");
    }
  };

  const sentCount = enabledCustomSkillPayload(skills).length;

  return (
    <section aria-labelledby="my-skills-heading" className="mb-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="my-skills-heading" className="flex items-center gap-2 text-lg font-semibold text-white">
            <Sparkle className="size-5 text-accent" aria-hidden />
            My skills
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Write your own skill or import a <span className="text-zinc-300">.md</span> skill file. Enabled
            skills guide how Proxima answers you (the first {CUSTOM_SKILL_LIMITS.maxSentPerRequest} enabled
            ones ride along with each reply). They live only on this device and never run code.
          </p>
        </div>
        {skills.length > 0 ? (
          <p className="text-xs font-medium text-zinc-400">
            {sentCount} of {skills.filter((s) => s.enabled).length} enabled skill
            {skills.filter((s) => s.enabled).length === 1 ? "" : "s"} sent with replies
          </p>
        ) : null}
      </div>

      <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor="custom-skill-name">Skill name</label>
          <input
            id="custom-skill-name"
            className={inputClass}
            placeholder="Skill name — e.g. Landing-page designer"
            value={name}
            maxLength={CUSTOM_SKILL_LIMITS.maxNameLength}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={submit}
              className="rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-zinc-200"
            >
              {editingId ? "Save changes" : "Add skill"}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-3 text-sm font-medium text-white transition hover:border-white/35 hover:bg-white/[0.06]"
            >
              <UploadSimple className="size-4" aria-hidden />
              Import .md
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            className="sr-only"
            aria-label="Import a skill file"
            onChange={(event) => {
              void importFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </div>
        <label className="sr-only" htmlFor="custom-skill-instructions">Skill instructions</label>
        <textarea
          id="custom-skill-instructions"
          className={cn(inputClass, "mt-3 min-h-32 resize-y leading-6")}
          placeholder={"Tell Proxima how to behave when this skill is on.\n\nExample:\nWhen I ask for a landing page, …"}
          value={instructions}
          maxLength={CUSTOM_SKILL_LIMITS.maxInstructionsLength}
          onChange={(event) => setInstructions(event.target.value)}
        />
        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5">
            <FileMd className="size-4" aria-hidden />
            A leading “# Title” in an imported file becomes the skill name.
          </p>
          <p>
            {instructions.length}/{CUSTOM_SKILL_LIMITS.maxInstructionsLength}
          </p>
        </div>
        {notice ? (
          <p role="status" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-300">
            {notice}
          </p>
        ) : null}
      </div>

      {skills.length > 0 ? (
        <ul className="mt-4 grid gap-3">
          {skills.map((skill, index) => {
            const sentIndex = skills.filter((s) => s.enabled).findIndex((s) => s.id === skill.id);
            const isSent = skill.enabled && sentIndex >= 0 && sentIndex < CUSTOM_SKILL_LIMITS.maxSentPerRequest;
            return (
              <m.li
                key={skill.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-wrap items-start gap-3 rounded-[24px] border border-white/10 bg-white/[0.04] p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{skill.name}</p>
                  <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                    {skill.instructions}
                  </p>
                  <p className="mt-2 text-xs font-medium text-zinc-500">
                    {!skill.enabled
                      ? "Off — not sent with replies."
                      : isSent
                        ? "On — sent with your replies."
                        : `On, but waiting — only the first ${CUSTOM_SKILL_LIMITS.maxSentPerRequest} enabled skills are sent.`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={skill.enabled}
                    aria-label={`Send ${skill.name} with replies`}
                    onClick={() => persist(skills.map((s) => (s.id === skill.id ? { ...s, enabled: !s.enabled } : s)))}
                    className={cn(
                      "relative h-7 w-12 rounded-full transition",
                      skill.enabled ? "bg-white" : "bg-white/15",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-1 size-5 rounded-full transition-all",
                        skill.enabled ? "left-6 bg-black" : "left-1 bg-white",
                      )}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit ${skill.name}`}
                    onClick={() => {
                      setEditingId(skill.id);
                      setName(skill.name);
                      setInstructions(skill.instructions);
                    }}
                    className="rounded-full border border-white/15 p-2.5 text-zinc-300 transition hover:border-white/35 hover:bg-white/[0.06]"
                  >
                    <PencilSimple className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${skill.name}`}
                    onClick={() => {
                      persist(skills.filter((s) => s.id !== skill.id));
                      if (editingId === skill.id) resetForm();
                    }}
                    className="rounded-full border border-white/15 p-2.5 text-zinc-300 transition hover:border-red-400/60 hover:bg-red-400/10 hover:text-red-300"
                  >
                    <Trash className="size-4" aria-hidden />
                  </button>
                </div>
                <span className="sr-only">Skill {index + 1}</span>
              </m.li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
