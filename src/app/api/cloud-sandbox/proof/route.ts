import "server-only";

import { ApiError, json, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { getRemoteSandboxConfig, sandboxConfigurationResponse } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError, SandboxProofError } from "@/lib/cloud/sandbox/errors";
import { proveVercelSandbox } from "@/lib/cloud/sandbox/proof";
import { RemoteSandboxProvider } from "@/lib/cloud/sandbox/remote";
import type { SandboxProof } from "@/lib/cloud/sandbox/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Authenticated real-provider proof, runnable from the deployed Vercel app. */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(
    `sandbox-proof:user:${userId}`,
    RATE_LIMITS.sandboxProof,
    "You already ran the cloud proof recently. Please try again later.",
  );
  await enforceRateLimit(
    "sandbox-proof:global",
    RATE_LIMITS.sandboxProofGlobal,
    "Another cloud proof is running or just finished. Please wait a few minutes.",
  );

  try {
    const remote = getRemoteSandboxConfig();
    if (remote) {
      const provider = new RemoteSandboxProvider(remote);
      const data = await provider.request<{ proof: SandboxProof }>("/api/proof", {}, request.signal);
      return json({ provider: "vercel", proof: data.proof });
    }

    const proof = await proveVercelSandbox({ signal: request.signal });
    return json({ provider: "vercel", proof });
  } catch (error) {
    if (error instanceof SandboxProofError || error instanceof SandboxOperationError) {
      console.error("[cloud-sandbox] proof failed:", error);
      throw new ApiError(
        502,
        "sandbox_proof_failed",
        "The real cloud workspace proof failed. Please check the server logs and try again.",
      );
    }
    throw sandboxConfigurationResponse(error);
  }
});
