/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { z } from "zod";
import { MAX_SELECTED_SKILLS } from "./constants";
import { SKILL_IDS } from "./catalog";

export const skillSelectionSchema = z
  .array(z.enum(SKILL_IDS))
  .max(MAX_SELECTED_SKILLS, `Choose up to ${MAX_SELECTED_SKILLS} skills in Settings.`)
  .refine((ids) => new Set(ids).size === ids.length, "A skill can only be selected once.");

export const skillMutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("install"), skillId: z.enum(SKILL_IDS) }),
  z.object({ action: z.literal("uninstall"), skillId: z.enum(SKILL_IDS) }),
  z.object({ action: z.literal("set-enabled"), skillId: z.enum(SKILL_IDS), enabled: z.boolean() }),
  z.object({ action: z.literal("set-selected"), skillId: z.enum(SKILL_IDS), selected: z.boolean() }),
]);

export type SkillMutation = z.infer<typeof skillMutationSchema>;

/**
 * A user-authored custom skill carried in the chat request. Custom skills
 * live on the user's device (Skills workspace); the server only accepts
 * bounded copies per request and requires a signed-in session to apply
 * them. Caps mirror the client workspace limits.
 */
export const CUSTOM_SKILL_NAME_MAX_LENGTH = 80;
export const CUSTOM_SKILL_INSTRUCTIONS_MAX_LENGTH = 6000;
export const CUSTOM_SKILLS_MAX_PER_REQUEST = 3;

export const customSkillSchema = z.object({
  name: z.string().trim().min(1).max(CUSTOM_SKILL_NAME_MAX_LENGTH),
  instructions: z.string().trim().min(1).max(CUSTOM_SKILL_INSTRUCTIONS_MAX_LENGTH),
});

export const customSkillsSchema = z.array(customSkillSchema).max(CUSTOM_SKILLS_MAX_PER_REQUEST);

export type CustomSkillInput = z.infer<typeof customSkillSchema>;
