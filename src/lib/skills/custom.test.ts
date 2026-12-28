/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  CUSTOM_SKILL_LIMITS,
  createCustomSkill,
  enabledCustomSkillPayload,
  loadCustomSkills,
  normalizeCustomSkills,
  parseCustomSkillFile,
  saveCustomSkills,
  type CustomSkill,
} from "./custom";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    dump: () => data,
  };
}

describe("custom skill files", () => {
  it("uses a leading '# Title' heading as the name and strips it from the body", () => {
    const parsed = parseCustomSkillFile(
      "landing.md",
      "# Landing-page designer\n\nAlways dark hero sections with real copy.",
    );
    expect(parsed.name).toBe("Landing-page designer");
    expect(parsed.instructions).toBe("Always dark hero sections with real copy.");
  });

  it("falls back to a cleaned filename when there is no heading", () => {
    const parsed = parseCustomSkillFile("my_writing-skill.txt", "Keep answers short.");
    expect(parsed.name).toBe("my writing skill");
    expect(parsed.instructions).toBe("Keep answers short.");
  });

  it("caps very long imports to the workspace limits", () => {
    const parsed = parseCustomSkillFile("big.md", `# ${"n".repeat(200)}\n${"x".repeat(20000)}`);
    expect(parsed.name.length).toBeLessThanOrEqual(CUSTOM_SKILL_LIMITS.maxNameLength);
    expect(parsed.instructions.length).toBeLessThanOrEqual(CUSTOM_SKILL_LIMITS.maxInstructionsLength);
  });
});

describe("custom skill storage", () => {
  it("creates valid enabled skills with trimmed, capped fields", () => {
    const skill = createCustomSkill("  Short answers  ", "  Be brief.  ");
    expect(skill.name).toBe("Short answers");
    expect(skill.instructions).toBe("Be brief.");
    expect(skill.enabled).toBe(true);
    expect(skill.id.length).toBeGreaterThan(0);
  });

  it("round-trips skills through storage", () => {
    const storage = fakeStorage();
    const skill = createCustomSkill("Brief", "Be brief.");
    saveCustomSkills([skill], storage);
    expect(loadCustomSkills(storage)).toEqual([skill]);
  });

  it("returns an empty list for missing or corrupt storage", () => {
    expect(loadCustomSkills(fakeStorage())).toEqual([]);
    expect(loadCustomSkills(fakeStorage({ "proxima.custom-skills.v1": "{not json" }))).toEqual([]);
    expect(loadCustomSkills(null)).toEqual([]);
  });

  it("drops junk entries and repairs duplicate ids when normalizing", () => {
    const normalized = normalizeCustomSkills([
      { id: "a", name: "One", instructions: "First.", enabled: true },
      { id: "a", name: "Two", instructions: "Second." },
      { name: "", instructions: "No name." },
      { name: "No instructions" },
      "junk",
      null,
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toMatchObject({ name: "One", instructions: "First.", enabled: true });
    expect(normalized[1].id).not.toBe("a");
    expect(normalized[1].enabled).toBe(true);
  });

  it("caps the number of stored skills", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `id-${i}`,
      name: `Skill ${i}`,
      instructions: "Do things.",
      enabled: true,
    }));
    expect(normalizeCustomSkills(many)).toHaveLength(CUSTOM_SKILL_LIMITS.maxStored);
  });
});

describe("custom skill request payload", () => {
  it("sends only enabled skills, capped at three per request", () => {
    const make = (name: string, enabled: boolean): CustomSkill => ({
      id: name,
      name,
      instructions: `${name} instructions`,
      enabled,
    });
    const payload = enabledCustomSkillPayload([
      make("Off", false),
      make("A", true),
      make("B", true),
      make("C", true),
      make("D", true),
    ]);
    expect(payload.map((skill) => skill.name)).toEqual(["A", "B", "C"]);
  });

  it("sends an empty payload when nothing is enabled", () => {
    expect(enabledCustomSkillPayload([createCustomSkill("X", "Y")].map((s) => ({ ...s, enabled: false })))).toEqual(
      [],
    );
  });
});
