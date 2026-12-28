/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * User-authored custom skills for the Skills workspace.
 *
 * Custom skills live only on the user's device (localStorage). Enabled
 * skills (first three) are sent with chat requests; the server validates
 * the same caps again and applies them as guidance only — never as tool
 * or external-access permission. Pure helpers take an injectable storage
 * so they can be unit-tested without a browser.
 */

export type CustomSkill = {
  id: string;
  name: string;
  instructions: string;
  enabled: boolean;
};

export const CUSTOM_SKILL_LIMITS = {
  /** How many custom skills one browser may keep. */
  maxStored: 20,
  /** How many enabled skills ride along with a single chat request. */
  maxSentPerRequest: 3,
  maxNameLength: 80,
  maxInstructionsLength: 6000,
} as const;

export const CUSTOM_SKILLS_STORAGE_KEY = "proxima.custom-skills.v1";
const STORAGE_KEY = CUSTOM_SKILLS_STORAGE_KEY;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function newSkillId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const clamp = (value: string, max: number) => value.trim().slice(0, max);

/** Create one valid custom skill from user text (name/instructions trimmed + capped). */
export function createCustomSkill(name: string, instructions: string): CustomSkill {
  return {
    id: newSkillId(),
    name: clamp(name, CUSTOM_SKILL_LIMITS.maxNameLength),
    instructions: clamp(instructions, CUSTOM_SKILL_LIMITS.maxInstructionsLength),
    enabled: true,
  };
}

/**
 * Turn an uploaded .md/.txt skill file into a draft skill. A leading
 * "# Title" heading (the usual SKILL.md shape) becomes the name and is
 * removed from the instructions; otherwise the filename is the name.
 */
export function parseCustomSkillFile(
  filename: string,
  text: string,
): { name: string; instructions: string } {
  const fallbackName =
    filename
      .replace(/\.[^.]*$/, "")
      .replace(/[-_]+/g, " ")
      .trim() || "Imported skill";

  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const firstLine = lines[0]?.trim() ?? "";
  const heading = firstLine.startsWith("# ") ? firstLine.slice(2).trim() : "";
  const body = heading ? lines.slice(1).join("\n").trim() : text.trim();

  return {
    name: clamp(heading || fallbackName, CUSTOM_SKILL_LIMITS.maxNameLength),
    instructions: clamp(body || text.trim(), CUSTOM_SKILL_LIMITS.maxInstructionsLength),
  };
}

/** Coerce unknown stored data into valid custom skills (drops junk, caps sizes/count). */
export function normalizeCustomSkills(raw: unknown): CustomSkill[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const skills: CustomSkill[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<CustomSkill>;
    const name = typeof candidate.name === "string" ? clamp(candidate.name, CUSTOM_SKILL_LIMITS.maxNameLength) : "";
    const instructions =
      typeof candidate.instructions === "string"
        ? clamp(candidate.instructions, CUSTOM_SKILL_LIMITS.maxInstructionsLength)
        : "";
    if (!name || !instructions) continue;
    const id =
      typeof candidate.id === "string" && candidate.id.trim() && !seen.has(candidate.id)
        ? candidate.id
        : newSkillId();
    seen.add(id);
    skills.push({ id, name, instructions, enabled: candidate.enabled !== false });
    if (skills.length >= CUSTOM_SKILL_LIMITS.maxStored) break;
  }
  return skills;
}

export function loadCustomSkills(storage: StorageLike | null = defaultStorage()): CustomSkill[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return normalizeCustomSkills(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function saveCustomSkills(
  skills: readonly CustomSkill[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeCustomSkills(skills)));
  } catch {
    // Private-mode/quota failures must never break the workspace UI.
  }
}

/** The bounded payload actually sent with chat requests: first enabled skills, capped. */
export function enabledCustomSkillPayload(
  skills: readonly CustomSkill[],
): { name: string; instructions: string }[] {
  return skills
    .filter((skill) => skill.enabled)
    .slice(0, CUSTOM_SKILL_LIMITS.maxSentPerRequest)
    .map((skill) => ({
      name: clamp(skill.name, CUSTOM_SKILL_LIMITS.maxNameLength),
      instructions: clamp(skill.instructions, CUSTOM_SKILL_LIMITS.maxInstructionsLength),
    }));
}
