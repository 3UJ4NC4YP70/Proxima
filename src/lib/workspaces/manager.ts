/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ApiError, apiErrors } from "@/lib/api/http";
import { resolveGithubRepositorySelection } from "@/lib/connectors/github";
import { verifyWorkspaceApproval } from "@/lib/cloud/sandbox/approval";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import {
  executePersistentShellCommand,
  getPersistentCloudSandboxProvider,
  workspaceNameForUser,
} from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT, type CloudSandboxHandle, type SandboxCommandResult } from "@/lib/cloud/sandbox/types";
import { db } from "@/lib/db";

const workspaceNameSchema = z.string().trim().min(1).max(120);
const repositoryNameSchema = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/);
const branchSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Use a valid Git branch name.")
  .refine((value) => !value.includes("..") && !value.includes("@{") && !value.endsWith("/") && !value.endsWith(".lock"), "Use a valid Git branch name.");
const cwdSchema = z.string().max(512).refine((value) => {
  try {
    resolveWorkspacePath(value);
    return true;
  } catch {
    return false;
  }
}, "Working directory must stay inside /workspace.");

export const createWorkspaceSchema = z
  .object({
    projectName: workspaceNameSchema,
    repository: z.object({ fullName: repositoryNameSchema }).strict().optional(),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    projectName: workspaceNameSchema.optional(),
    currentBranch: branchSchema.nullable().optional(),
    workingDirectory: cwdSchema.optional(),
    status: z.enum(["active", "paused", "archived"]).optional(),
  })
  .strict();

export const workspaceCommandSchema = z
  .object({
    command: z.string().min(1).max(4_000),
    cwd: cwdSchema.optional(),
    timeoutMs: z.number().int().min(1_000).max(120_000).optional(),
    env: z
      .record(z.string(), z.string().max(4_096))
      .refine((value) => Object.keys(value).length <= 20, "Too many environment variables.")
      .optional(),
  })
  .strict();

export type WorkspaceRecord = {
  id: string;
  ownerId: string;
  projectName: string;
  repositoryId: string | null;
  repositoryName: string | null;
  defaultBranch: string | null;
  currentBranch: string | null;
  workingDirectory: string;
  executionSessionId: string | null;
  status: string;
  providerName: string;
  createdAt: Date;
  lastAccessedAt: Date;
  updatedAt: Date;
};

export type WorkspaceDTO = Omit<WorkspaceRecord, "ownerId" | "providerName">;

function dto(record: WorkspaceRecord): WorkspaceDTO {
  return {
    id: record.id,
    projectName: record.projectName,
    repositoryId: record.repositoryId,
    repositoryName: record.repositoryName,
    defaultBranch: record.defaultBranch,
    currentBranch: record.currentBranch,
    workingDirectory: record.workingDirectory,
    executionSessionId: record.executionSessionId,
    status: record.status,
    createdAt: record.createdAt,
    lastAccessedAt: record.lastAccessedAt,
    updatedAt: record.updatedAt,
  };
}

async function recordForOwner(userId: string, workspaceId: string): Promise<WorkspaceRecord> {
  const record = await db.devWorkspace.findFirst({ where: { id: workspaceId, ownerId: userId } });
  if (!record) throw apiErrors.notFound("Workspace");
  return record;
}

function providerNameFor(userId: string, repositoryName?: string): string {
  const scope = repositoryName
    ? `github:${repositoryName.toLowerCase()}`
    : `project:${randomUUID()}`;
  return workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", scope);
}

function safeMetadata(metadata: Record<string, unknown> | undefined): Prisma.InputJsonValue | undefined {
  if (!metadata) return undefined;
  const entries = Object.entries(metadata)
    .filter(([key]) => !/(?:token|secret|password|credential|private|source|output|command)/i.test(key))
    .slice(0, 20)
    .map(([key, value]): [string, Prisma.InputJsonValue] => {
      if (typeof value === "string") return [key, value.slice(0, 200)];
      if (typeof value === "number" && Number.isFinite(value)) return [key, value];
      if (typeof value === "boolean") return [key, value];
      if (value === null) return [key, "null"];
      return [key, String(value).slice(0, 200)];
    });
  return Object.fromEntries(entries);
}

export async function recordWorkspaceAudit(
  userId: string,
  workspaceId: string | null,
  action: string,
  status: "success" | "failure" | "approval_requested" | "approval_denied",
  options: { durationMs?: number; metadata?: Record<string, unknown> } = {},
): Promise<void> {
  if (!/^[a-z][a-z0-9_]{2,63}$/.test(action)) throw new Error("Invalid audit action.");
  if (workspaceId) await recordForOwner(userId, workspaceId);
  await db.workspaceAuditEvent.create({
    data: {
      ownerId: userId,
      workspaceId,
      action,
      status,
      durationMs: options.durationMs === undefined ? undefined : Math.max(0, Math.round(options.durationMs)),
      metadata: safeMetadata(options.metadata),
    },
  });
}

export async function listDevWorkspaces(userId: string): Promise<WorkspaceDTO[]> {
  const records = await db.devWorkspace.findMany({
    where: { ownerId: userId },
    orderBy: { lastAccessedAt: "desc" },
    take: 50,
  });
  return records.map(dto);
}

export async function getDevWorkspace(userId: string, workspaceId: string): Promise<WorkspaceDTO> {
  return dto(await recordForOwner(userId, workspaceId));
}

export async function createDevWorkspace(userId: string, input: z.infer<typeof createWorkspaceSchema>): Promise<WorkspaceDTO> {
  const projectName = input.projectName.trim();
  let repository: Awaited<ReturnType<typeof resolveGithubRepositorySelection>> | null = null;
  if (input.repository) {
    repository = await resolveGithubRepositorySelection(userId, input.repository.fullName);
    const existing = await db.devWorkspace.findFirst({
      where: { ownerId: userId, repositoryName: repository.fullName.toLowerCase() },
      select: { id: true },
    });
    if (existing) throw new ApiError(409, "workspace_exists", "This repository workspace is already open.");
  }

  const providerName = providerNameFor(userId, repository?.fullName);
  const provider = getPersistentCloudSandboxProvider();
  let handle: CloudSandboxHandle | undefined;
  try {
    handle = await provider.create({ name: providerName, persistent: true });
    const record = await db.devWorkspace.create({
      data: {
        ownerId: userId,
        projectName,
        repositoryId: repository ? String(repository.id) : null,
        repositoryName: repository?.fullName.toLowerCase() ?? null,
        defaultBranch: repository?.defaultBranch ?? null,
        currentBranch: repository?.defaultBranch ?? null,
        workingDirectory: WORKSPACE_ROOT,
        providerName,
        status: "active",
      },
    });
    await recordWorkspaceAudit(userId, record.id, "workspace_opened", "success", {
      metadata: { projectName, repositoryName: record.repositoryName },
    });
    return dto(record);
  } catch (error) {
    if (handle) await handle.delete().catch(() => undefined);
    throw error;
  }
}

export async function openDevWorkspace(
  userId: string,
  workspaceId: string,
  signal?: AbortSignal,
): Promise<{ workspace: WorkspaceDTO; handle: CloudSandboxHandle; record: WorkspaceRecord }> {
  const record = await recordForOwner(userId, workspaceId);
  const handle = await getPersistentCloudSandboxProvider().getOrCreate({ name: record.providerName, persistent: true, signal });
  const updated = await db.devWorkspace.update({
    where: { id: record.id },
    data: { lastAccessedAt: new Date() },
  });
  await recordWorkspaceAudit(userId, record.id, "workspace_opened", "success");
  return { workspace: dto(updated), handle, record: updated };
}

export async function updateDevWorkspace(
  userId: string,
  workspaceId: string,
  input: z.infer<typeof updateWorkspaceSchema>,
): Promise<WorkspaceDTO> {
  await recordForOwner(userId, workspaceId);
  const record = await db.devWorkspace.update({
    where: { id: workspaceId },
    data: {
      ...(input.projectName ? { projectName: input.projectName.trim() } : {}),
      ...(input.currentBranch !== undefined ? { currentBranch: input.currentBranch } : {}),
      ...(input.workingDirectory ? { workingDirectory: resolveWorkspacePath(input.workingDirectory) } : {}),
      ...(input.status ? { status: input.status } : {}),
      lastAccessedAt: new Date(),
    },
  });
  await recordWorkspaceAudit(userId, workspaceId, "workspace_updated", "success");
  return dto(record);
}

export async function deleteDevWorkspace(
  userId: string,
  workspaceId: string,
  workspaceApproval: string,
): Promise<void> {
  verifyWorkspaceApproval(userId, workspaceId, workspaceApproval);
  const record = await recordForOwner(userId, workspaceId);
  const provider = getPersistentCloudSandboxProvider();
  const handle = await provider.open(record.providerName);
  await handle.delete();
  await recordWorkspaceAudit(userId, workspaceId, "workspace_deleted", "success");
  await db.devWorkspace.delete({ where: { id: record.id } });
}

export async function listWorkspaceAudit(userId: string, workspaceId?: string, limit = 100): Promise<unknown[]> {
  if (workspaceId) await recordForOwner(userId, workspaceId);
  const events = await db.workspaceAuditEvent.findMany({
    where: { ownerId: userId, ...(workspaceId ? { workspaceId } : {}) },
    orderBy: { createdAt: "desc" },
    take: Math.max(1, Math.min(200, limit)),
    select: {
      id: true,
      workspaceId: true,
      action: true,
      status: true,
      durationMs: true,
      metadata: true,
      createdAt: true,
    },
  });
  return events;
}

export async function executeDevWorkspaceCommand(
  userId: string,
  workspaceId: string,
  input: z.infer<typeof workspaceCommandSchema>,
  signal?: AbortSignal,
): Promise<{ result: SandboxCommandResult; cwd: string; workspace: WorkspaceDTO }> {
  const opened = await openDevWorkspace(userId, workspaceId, signal);
  const started = Date.now();
  try {
    const executed = await executePersistentShellCommand(
      userId,
      {
        command: input.command,
        cwd: input.cwd ?? opened.record.workingDirectory,
        timeoutMs: input.timeoutMs ?? 90_000,
        env: input.env,
      },
      signal,
      [],
      [],
      opened.handle,
    );
    const nextCwd = executed.cwd;
    const updated = await db.devWorkspace.update({
      where: { id: workspaceId },
      data: { workingDirectory: nextCwd, lastAccessedAt: new Date() },
    });
    await recordWorkspaceAudit(userId, workspaceId, "command_executed", executed.result.exitCode === 0 ? "success" : "failure", {
      durationMs: Date.now() - started,
      metadata: { exitCode: executed.result.exitCode, timedOut: executed.result.timedOut },
    });
    return { result: executed.result, cwd: nextCwd, workspace: dto(updated) };
  } catch (error) {
    await recordWorkspaceAudit(userId, workspaceId, "command_executed", "failure", {
      durationMs: Date.now() - started,
    }).catch(() => undefined);
    throw error;
  }
}
