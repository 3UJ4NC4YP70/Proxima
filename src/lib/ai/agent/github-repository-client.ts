import "server-only";
import { z } from "zod";
import type { GithubRepositoryReference } from "@/lib/connectors/types";
import { registerGithubRepositoryTools } from "./github-repository-contract";
import {
  REPOSITORY_TOOL_BRIDGE_HEADER,
  repositoryToolBridgeToken,
  repositoryToolBridgeUrl,
} from "./repository-bridge";
import { createDefaultToolRegistry, type AgentToolRegistry } from "./tools";
import { unregisterDevelopmentTools } from "./development-tools";

const bridgeResultSchema = z.object({
  result: z.object({
    callId: z.string(),
    toolName: z.string(),
    ok: z.boolean(),
    output: z.string(),
    error: z.string().optional(),
    code: z.string().optional(),
    retryable: z.boolean().optional(),
    durationMs: z.number(),
  }),
});

type BridgeErrorBody = { error?: { message?: string; code?: string } } | null;

function bridgeError(
  message: string,
  code: string,
  retryable: boolean,
): Error & { code: string; retryable: boolean } {
  return Object.assign(new Error(message), { code, retryable });
}

/**
 * Creates the chat-side repository registry. Tool metadata and approval checks
 * stay local; only the actual operation crosses the isolated route boundary.
 */
export function createRemoteGithubRepositoryToolRegistry(
  repository: GithubRepositoryReference,
  request: Request,
): AgentToolRegistry {
  const registry = createDefaultToolRegistry();
  registry.unregister("run_command");
  unregisterDevelopmentTools(registry);
  const url = repositoryToolBridgeUrl(request);

  return registerGithubRepositoryTools(registry, repository, async (toolName, args, ctx) => {
    const approvedStepId = ctx.approvedStepId;
    const commandApproval = ctx.commandApproval;
    const deleteApproval = ctx.deleteApproval;
    const body = {
      userId: ctx.userId,
      repository: { fullName: repository.fullName },
      toolName,
      args,
      ...(approvedStepId ? { approvedStepId } : {}),
      ...(commandApproval ? { commandApproval } : {}),
      ...(deleteApproval ? { deleteApproval } : {}),
    };
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: url.origin,
        [REPOSITORY_TOOL_BRIDGE_HEADER]: repositoryToolBridgeToken(
          ctx.userId,
          repository.fullName,
          toolName,
          args,
          approvedStepId,
          commandApproval,
          deleteApproval,
        ),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: ctx.signal ?? request.signal,
    });
    const responseBody = (await response.json().catch(() => null)) as
      | z.infer<typeof bridgeResultSchema>
      | BridgeErrorBody;
    if (!response.ok) {
      const detail =
        responseBody && typeof responseBody === "object" && "error" in responseBody
          ? responseBody.error
          : undefined;
      const code = detail?.code ?? "repository_bridge_http";
      const isConfigFailure = code === "sandbox_not_configured" || code === "sandbox_misconfigured";
      throw bridgeError(
        detail?.message?.slice(0, 500) || `Repository workspace request failed (${response.status}).`,
        code,
        !isConfigFailure && (response.status === 429 || response.status >= 500),
      );
    }
    const parsed = bridgeResultSchema.safeParse(responseBody);
    if (!parsed.success) {
      throw bridgeError(
        "The repository workspace returned an invalid response.",
        "repository_bridge_invalid_response",
        false,
      );
    }
    const result = parsed.data.result;
    if (!result.ok) {
      return {
        output: result.output || result.error || "Repository tool execution failed.",
        ok: false,
        error: (result.error || "Repository tool execution failed.").slice(0, 1_000),
        code: result.code ?? "repository_tool_failed",
        retryable: result.retryable ?? true,
      };
    }
    return result.output;
  });
}
