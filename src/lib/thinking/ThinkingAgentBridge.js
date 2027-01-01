import { thinkingActivityForTool } from "./ThinkingToolBridge.js";
import { createThinkingActivityId, normalizeThinkingActivity, safeThinkingLabel } from "./ThinkingUtils.js";

function reasoningStepActivity(step, index, status) {
  const id = step.id ?? String(index);
  return normalizeThinkingActivity({
    // Match the id emitted by ThinkingActivityDetector before execution.
    id: createThinkingActivityId(id, "process", "Processing information"),
    kind: "process",
    label: "Processing information",
    status,
    toolId: step.id ? String(step.id) : undefined,
  });
}

/** Adapts real agent checkpoint/step state to safe viewport activity. */
export function thinkingActivityFromAgentStep(step, index = 0) {
  if (!step || typeof step !== "object") return null;
  const call = step.toolCall;
  if (call && typeof call.toolName === "string") {
    const phase =
      step.status === "completed"
        ? "completed"
        : step.status === "failed"
          ? "failed"
          : step.status === "awaiting-approval"
            ? "paused"
            : step.status === "running"
              ? "started"
              : null;
    if (phase) return thinkingActivityForTool(call.toolName, call.id, phase);
  }
  if (step.status === "completed" || step.status === "failed" || step.status === "awaiting-approval") {
    return reasoningStepActivity(
      step,
      index,
      step.status === "completed" ? "completed" : step.status === "failed" ? "failed" : "paused",
    );
  }
  return null;
}

export function thinkingActivityFromAgentPhase(phase, index = 0, total = 0) {
  const labels = {
    plan: ["plan", "Preparing the task"],
    act: ["tool", "Executing tools"],
    observe: ["source", "Inspecting sources"],
    evaluate: ["process", "Processing information"],
    verify: ["verify", "Verifying results"],
  };
  const entry = labels[phase];
  if (!entry) return null;
  return normalizeThinkingActivity({
    id: createThinkingActivityId("agent-phase", phase, String(index), String(total)),
    kind: entry[0],
    label: entry[1],
    status: "progress",
  });
}

export class ThinkingAgentBridge {
  fromStep(step, index, total) {
    return thinkingActivityFromAgentStep(step, index, total);
  }

  fromPhase(phase, index, total) {
    return thinkingActivityFromAgentPhase(phase, index, total);
  }

  /** Step titles remain server-side; the viewport uses fixed public labels. */
  safeStepTitle(step) {
    return safeThinkingLabel(step?.title, 180);
  }
}
