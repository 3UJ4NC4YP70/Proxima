/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { AiErrorCode } from "@/lib/ai/types";
import type { AgentCheckpoint } from "./types";

export const DURABLE_SHELL_NOT_CONFIGURED =
  "No durable real Linux shell is configured on this deployment. Configure a persistent workspace provider and redeploy. No simulated output was used.";

export type SandboxConfigurationFailure = {
  code: Extract<AiErrorCode, "sandbox_not_configured">;
  message: string;
};

/** Explicit shell work must not enter the model loop when its provider is absent. */
export function shouldReportMissingDurableShell(input: {
  userId?: string | null;
  temporary: boolean;
  directSlashCommand: boolean;
  fileByFile: boolean;
  realShellAvailable: boolean;
  commandPromptIntent: boolean;
}): boolean {
  return Boolean(
    input.userId &&
      !input.temporary &&
      !input.directSlashCommand &&
      !input.fileByFile &&
      !input.realShellAvailable &&
      input.commandPromptIntent,
  );
}

/**
 * A missing provider is a deployment failure, not a model response failure.
 * It must remain visible even when earlier agent steps completed.
 */
export function getSandboxConfigurationFailure(
  checkpoint: AgentCheckpoint,
): SandboxConfigurationFailure | null {
  if (checkpoint.phase !== "failed") return null;
  const failedStep = checkpoint.steps.find((step) => step.status === "failed");
  if (!failedStep) return null;
  const toolCode = failedStep.observation?.code;
  if (toolCode !== "sandbox_not_configured" && toolCode !== "sandbox_misconfigured") return null;
  return {
    code: "sandbox_not_configured",
    message:
      failedStep.observation?.error || checkpoint.verificationNote || DURABLE_SHELL_NOT_CONFIGURED,
  };
}
