import "server-only";
import { z } from "zod";
import { apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { createGithubRepositoryToolRegistry } from "@/lib/ai/agent/github-repository";
import { repositoryToolNames } from "@/lib/ai/agent/github-repository-contract";
import {
  hasValidRepositoryToolBridgeToken,
  REPOSITORY_TOOL_BRIDGE_HEADER,
} from "@/lib/ai/agent/repository-bridge";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const repositoryNameSchema = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/);

const repositoryBridgeSchema = z
  .object({
    userId: z.string().min(1),
    repository: z.object({ fullName: repositoryNameSchema }).strict(),
    toolName: z.enum(repositoryToolNames),
    args: z.record(z.string(), z.unknown()),
    approvedStepId: z.string().trim().min(1).max(64).optional(),
    commandApproval: z.string().max(4_096).optional(),
    deleteApproval: z.string().max(4_096).optional(),
  })
  .strict();

/**
 * Isolated repository tool executor. The chat route has already authenticated
 * the user and resolved the repository grant before minting this capability.
 * No session cookie or GitHub token is forwarded across this boundary.
 */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const body = repositoryBridgeSchema.parse(await readJson(request, 2 * 1024 * 1024));
  if (
    !hasValidRepositoryToolBridgeToken(request.headers.get(REPOSITORY_TOOL_BRIDGE_HEADER), {
      userId: body.userId,
      fullName: body.repository.fullName,
      toolName: body.toolName,
      args: body.args,
      approvedStepId: body.approvedStepId,
      commandApproval: body.commandApproval,
      deleteApproval: body.deleteApproval,
    })
  ) {
    throw apiErrors.forbidden("Cross-site requests are not allowed.");
  }

  await enforceRateLimit(`repository-agent:user:${body.userId}`, RATE_LIMITS.sandbox);
  const registry = createGithubRepositoryToolRegistry({ fullName: body.repository.fullName });
  const result = await registry.invoke({
    callId: crypto.randomUUID(),
    toolName: body.toolName,
    args: body.args,
    ctx: {
      userId: body.userId,
      signal: request.signal,
      approvedStepId: body.approvedStepId,
      commandApproval: body.commandApproval,
      deleteApproval: body.deleteApproval,
    },
    approved: Boolean(body.approvedStepId),
    timeoutMs: 120_000,
    maxOutputChars: 8_000,
  });
  return json({ result });
});
