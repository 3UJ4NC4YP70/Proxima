/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { apiErrors } from "@/lib/api/http";
import { db } from "@/lib/db";
import { MAX_SELECTED_SKILLS } from "./constants";

const MAX_SERIALIZABLE_ATTEMPTS = 4;

type SkillState = {
  skillId: string;
  enabled: boolean;
  selected: boolean;
};

function isSerializationFailure(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2034"
  );
}

/**
 * Changes one skill's chat selection without allowing concurrent requests to
 * exceed the per-user cap. Serializable isolation makes the count and update
 * one conflict-checked unit; a losing transaction is retried against the
 * winner's committed state.
 */
export async function setSkillSelected(
  userId: string,
  skillId: string,
  selected: boolean,
): Promise<SkillState> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(
        async (tx) => {
          const skill = await tx.userSkill.findUnique({
            where: { userId_skillId: { userId, skillId } },
            select: { enabled: true, selected: true },
          });
          if (!skill) throw apiErrors.notFound("That skill is not installed");
          if (selected && !skill.enabled) {
            throw apiErrors.badRequest(
              "Enable this skill in the Skills library before selecting it for chat.",
            );
          }

          if (selected && !skill.selected) {
            const selectedCount = await tx.userSkill.count({
              where: { userId, enabled: true, selected: true },
            });
            if (selectedCount >= MAX_SELECTED_SKILLS) {
              throw apiErrors.badRequest(
                `You can select up to ${MAX_SELECTED_SKILLS} skills in Settings.`,
              );
            }
          }

          return tx.userSkill.update({
            where: { userId_skillId: { userId, skillId } },
            data: { selected },
            select: { skillId: true, enabled: true, selected: true },
          });
        },
        { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 },
      );
    } catch (error) {
      if (!isSerializationFailure(error) || attempt >= MAX_SERIALIZABLE_ATTEMPTS) throw error;
    }
  }
}
