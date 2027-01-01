/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * AgentConnector — adapts real agent checkpoint/step state into safe viewport
 * activities. Step titles remain server-side; the viewport uses fixed public
 * labels. Tool calls are mapped through the ToolConnector so their arguments
 * and output never reach the UI.
 */
import { thinkingActivityForTool } from "./ToolConnector.js";
import { createCognitionActivityId, normalizeCognitionActivity, safeCognitionLabel } from "./SharedHelpers.js";

function reasoningStepActivity(step, index, status) {
  const id = step.id ?? String(index);
  return normalizeCognitionActivity({
    // Match the id emitted by ActivityResolver before execution.
    id: createCognitionActivityId(id, "process", "Processing information"),
    kind: "process",
    label: "Processing information",
    status,
    toolId: step.id ? String(step.id) : undefined,
  });
}

/** Adapt a real agent step into safe viewport activity. */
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
  if (
    step.status === "completed" ||
    step.status === "failed" ||
    step.status === "awaiting-approval"
  ) {
    return reasoningStepActivity(
      step,
      index,
      step.status === "completed" ? "completed" : step.status === "failed" ? "failed" : "paused",
    );
  }
  return null;
}

/** Adapt an agent phase (plan/act/observe/evaluate/verify) into activity. */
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
  return normalizeCognitionActivity({
    id: createCognitionActivityId("agent-phase", phase, String(index), String(total)),
    kind: entry[0],
    label: entry[1],
    status: "progress",
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class AgentConnector {
  fromStep(step, index, total) {
    return thinkingActivityFromAgentStep(step, index, total);
  }

  fromPhase(phase, index, total) {
    return thinkingActivityFromAgentPhase(phase, index, total);
  }

  /** Step titles remain server-side; the viewport uses fixed public labels. */
  safeStepTitle(step) {
    return safeCognitionLabel(step?.title, 180);
  }
}
