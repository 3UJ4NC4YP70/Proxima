/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { req } from "./helpers";

const state = vi.hoisted(() => ({ db: undefined as unknown, userId: "" }));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_target, property) => Reflect.get(state.db as object, property) }),
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: state.userId } })),
}));

import { POST as postSkills } from "@/app/api/skills/route";

let tdb: TestDb;
const skillIds = [
  "coding-assistant",
  "web-research",
  "writing-assistant",
  "mathematics",
] as const;

const select = (skillId: string, selected = true) =>
  postSkills(req("/api/skills", { method: "POST", body: { action: "set-selected", skillId, selected } }), {
    params: Promise.resolve({}),
  });

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
  const user = await tdb.prisma.user.create({
    data: { email: "skills-test@example.com", name: "Skills Tester" },
  });
  state.userId = user.id;
});

beforeEach(async () => {
  await tdb.prisma.userSkill.deleteMany({ where: { userId: state.userId } });
  await tdb.prisma.rateLimit.deleteMany();
  await tdb.prisma.userSkill.createMany({
    data: skillIds.map((skillId) => ({ userId: state.userId, skillId, enabled: true, selected: false })),
  });
});

afterAll(async () => {
  await tdb.close();
});

describe("POST /api/skills selection cap", () => {
  it("never exceeds three selected skills", async () => {
    for (const skillId of skillIds.slice(0, 3)) {
      const response = await select(skillId);
      expect(response.status).toBe(200);
    }

    const rejected = await select(skillIds[3]);
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error.message).toContain("up to 3 skills");
    expect(await tdb.prisma.userSkill.count({ where: { userId: state.userId, selected: true } })).toBe(3);
  });

  it("keeps the cap when two requests race for the last slot", async () => {
    for (const skillId of skillIds.slice(0, 2)) {
      expect((await select(skillId)).status).toBe(200);
    }

    const responses = await Promise.all([select(skillIds[2]), select(skillIds[3])]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    expect(await tdb.prisma.userSkill.count({ where: { userId: state.userId, selected: true } })).toBe(3);
  });

  it("does not select a disabled skill", async () => {
    await tdb.prisma.userSkill.update({
      where: { userId_skillId: { userId: state.userId, skillId: skillIds[0] } },
      data: { enabled: false },
    });

    const response = await select(skillIds[0]);
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toContain("Enable this skill");
    expect(
      await tdb.prisma.userSkill.findUnique({
        where: { userId_skillId: { userId: state.userId, skillId: skillIds[0] } },
      }),
    ).toMatchObject({ selected: false });
  });
});
