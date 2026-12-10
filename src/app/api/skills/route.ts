/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { db } from "@/lib/db";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { buildSkillState } from "@/lib/skills/catalog";
import { setSkillSelected } from "@/lib/skills/selection";
import { skillMutationSchema } from "@/lib/skills/validation";

/**
 * GET  /api/skills — app-owned catalog plus this account's install/selection state.
 * POST /api/skills — install, uninstall, enable/disable, or select a catalog skill for Settings.
 *
 * Skill instructions are not sent here. They stay in the server registry and
 * are resolved again at chat time, after checking ownership, enabled, and selected state.
 */
export const GET = withApi(async () => {
  const userId = await requireApiUserId();
  const installed = await db.userSkill.findMany({
    where: { userId },
    select: { skillId: true, enabled: true, selected: true },
  });
  return json({ skills: buildSkillState(installed) });
});

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`api:user:${userId}`, RATE_LIMITS.api);
  const input = skillMutationSchema.parse(await readJson(request));

  if (input.action === "install") {
    const install = await db.userSkill.upsert({
      where: { userId_skillId: { userId, skillId: input.skillId } },
      create: { userId, skillId: input.skillId, enabled: true, selected: false },
      // Installing twice is idempotent and does not silently re-enable a skill.
      update: {},
      select: { skillId: true, enabled: true, selected: true },
    });
    return json({
      skillId: install.skillId,
      installed: true,
      enabled: install.enabled,
      selected: install.selected,
    });
  }

  if (input.action === "uninstall") {
    await db.userSkill.deleteMany({ where: { userId, skillId: input.skillId } });
    return json({ skillId: input.skillId, installed: false, enabled: false, selected: false });
  }

  if (input.action === "set-enabled") {
    const { count } = await db.userSkill.updateMany({
      where: { userId, skillId: input.skillId },
      data: { enabled: input.enabled, ...(!input.enabled ? { selected: false } : {}) },
    });
    if (!count) throw apiErrors.notFound("That skill is not installed");
    const skill = await db.userSkill.findUniqueOrThrow({
      where: { userId_skillId: { userId, skillId: input.skillId } },
      select: { skillId: true, enabled: true, selected: true },
    });
    return json({
      skillId: skill.skillId,
      installed: true,
      enabled: skill.enabled,
      selected: skill.selected,
    });
  }

  const updated = await setSkillSelected(userId, input.skillId, input.selected);
  return json({
    skillId: updated.skillId,
    installed: true,
    enabled: updated.enabled,
    selected: updated.selected,
  });
});
