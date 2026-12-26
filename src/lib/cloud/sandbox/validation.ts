/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { z } from "zod";
import { resolveWorkspacePath } from "./path";
import { DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_TIMEOUT_MS } from "./types";

export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80).default("Coding workspace"),
  })
  .strict();

export const workspaceCwdSchema = z
  .string()
  .max(512)
  .refine((value) => {
    try {
      resolveWorkspacePath(value);
      return true;
    } catch {
      return false;
    }
  }, "Working directory must stay inside /workspace.");

export const workspaceCommandSchema = z
  .object({
    cmd: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z0-9_./+-]+$/, "Use an executable name or path without shell metacharacters."),
    args: z.array(z.string().max(8_000)).max(64).default([]),
    cwd: workspaceCwdSchema.default("/workspace"),
    timeoutMs: z.number().int().min(1_000).max(MAX_COMMAND_TIMEOUT_MS).default(DEFAULT_COMMAND_TIMEOUT_MS),
  })
  .strict();

export const workspaceFileSchema = z
  .object({
    path: z.string().min(1).max(512),
    content: z.string().max(1024 * 1024),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/i).nullable().optional(),
    expectedExists: z.boolean().optional(),
  })
  .strict();

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type WorkspaceCommandInput = z.infer<typeof workspaceCommandSchema>;
export type WorkspaceFileInput = z.infer<typeof workspaceFileSchema>;
