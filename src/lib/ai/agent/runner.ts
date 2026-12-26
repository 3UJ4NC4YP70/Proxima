/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { generateReply } from "../reply";
import { AiProviderError, type AiProvider, type AiRequest } from "../types";
import { parseToolCallFallback } from "./planner";
import type { AgentToolRegistry } from "./tools";
import type { AgentCheckpoint, AgentStep, AgentToolCall } from "./types";

const MAX_AGENT_STEPS = 6;

/** Detects an explicit autonomous agent request (`/agent <goal>` or `agentMode: true`). */
export function isAgentTaskRequest(message: string, agentMode?: boolean): boolean {
  if (agentMode === true) return true;
  return /^\/agent(?:\s+|$)/i.test(message.trim());
}

/** Strips an optional leading `/agent` command prefix to reveal the user's goal. */
export function stripAgentPrefix(message: string): string {
  return message.trim().replace(/^\/agent\s*/i, "").trim();
}

async function collectProviderText(provider: AiProvider, req: AiRequest): Promise<string> {
  let out = "";
  for await (const delta of generateReply(provider, req)) {
    if (delta.type === "text") out += delta.text;
  }
  return out.trim();
}

/** Parses `{"steps": ["..."]}` from model output with a resilient fallback. */
export function parseAgentPlan(text: string, fallbackGoal: string): string[] {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as { steps?: unknown };
      if (Array.isArray(parsed.steps)) {
        const clean = parsed.steps
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, 180))
          .filter(Boolean)
          .slice(0, MAX_AGENT_STEPS);
        if (clean.length > 0) return clean;
      }
    } catch {
      /* fall through to single-step fallback */
    }
  }
  return [fallbackGoal.slice(0, 180) || "Complete the requested task"];
}

/**
 * Stage 1 (Plan): Breaks the user's goal into bounded, ordered steps using the
 * active AI provider and the registered sandboxed tools.
 */
export async function planAgentSteps(
  provider: AiProvider,
  req: AiRequest,
  registry: AgentToolRegistry,
): Promise<string[]> {
  const goal = stripAgentPrefix(req.message);
  const planSystem = [
    req.system,
    "You are PROXIMA's autonomous task planner.",
    "Break the user's goal into 1 to 5 concise, verifiable steps.",
    "Available sandboxed tools:\n" + registry.describeForPrompt(),
    'Respond with ONLY JSON in this exact format: {"steps":["Step 1","Step 2"]}. No markdown fences or commentary.',
  ]
    .filter(Boolean)
    .join("\n\n");

  const raw = await collectProviderText(provider, {
    ...req,
    message: `Goal: ${goal}`,
    system: planSystem,
    showReasoning: false,
  });
  return parseAgentPlan(raw, goal);
}

/** Recognize the explicit no-tool response without confusing it with malformed JSON. */
function isNoToolFallback(text: string): boolean {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return false;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as { tool?: unknown; args?: unknown };
    if (parsed.tool !== null) return false;
    // args may be omitted, an object, or absent — the no-tool shape is just tool:null.
    if (parsed.args === undefined || parsed.args === null) return true;
    return typeof parsed.args === "object" && !Array.isArray(parsed.args);
  } catch {
    return false;
  }
}

/** One bounded corrective retry when the model's action reply is unusable. */
const ACTION_RETRY_INSTRUCTION = [
  "Your previous reply was not a valid tool action.",
  "Reply with ONLY JSON in exactly one of these forms:",
  '{"tool":"<tool-name>","args":{...}} to call a tool, or',
  '{"tool":null,"args":{}} when no tool is needed.',
  "Do not add commentary, markdown or any other text.",
].join(" ");

/** Turns an unusable action reply into a reasoned (no-tool) step when possible. */
function finishActionWithoutTool(raw: string): AgentToolCall | null {
  // Prose with real content is the model's own reasoned answer for this step;
  // accept it so the run continues instead of failing with "unexpected answer".
  if (raw.trim().length > 0) return null;
  throw new AiProviderError("The agent returned an invalid tool action. Please try again.", "bad_response");
}

/**
 * Stage 2 (Act selection): Decides whether the current step requires a registered
 * sandboxed tool call or can complete directly via reasoning.
 */
export async function resolveAgentAction(
  provider: AiProvider,
  req: AiRequest,
  step: AgentStep,
  checkpoint: AgentCheckpoint,
  registry: AgentToolRegistry,
): Promise<AgentToolCall | null> {
  const priorNotes = checkpoint.steps
    .filter((s) => s.status === "completed")
    .map((s) =>
      s.observation
        ? `- ${s.title} -> tool ${s.observation.toolName}: ${s.observation.output}`
        : `- ${s.title} -> ${s.evaluation ?? "done"}`,
    )
    .join("\n");
  const currentFailure =
    step.observation && !step.observation.ok
      ? `- Current step failed: ${step.observation.error ?? "unknown error"}${
          step.observation.output ? `\nOutput: ${step.observation.output.slice(0, 2_000)}` : ""
        }`
      : null;

  const actionSystem = [
    req.system,
    "You are executing one step of a multi-step task inside PROXIMA's sandboxed agent loop.",
    "Available tools (strict JSON schemas):\n" + registry.describeForPrompt(),
    "If a tool is helpful for this step, reply with ONLY JSON: {\"tool\":\"<name>\",\"args\":{...}}.",
    'If no tool is needed for this step, reply with ONLY JSON: {"tool":null,"args":{}}.',
    "For repository inspection, use repository_status or repository_read before describing repository contents; never claim an inspection happened without an observation.",
    "Never invent tools outside the available list; reply with valid JSON only.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const raw = await collectProviderText(provider, {
    ...req,
    message: [
      `Goal: ${checkpoint.goal}`,
      priorNotes ? `Completed steps:\n${priorNotes}` : null,
      currentFailure,
      `Current step (${step.id}): ${step.title}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    system: actionSystem,
    showReasoning: false,
  });

  const callId = `call-${step.id}-${step.attempts + 1}`;
  const parsed = parseToolCallFallback(raw, callId);
  if (parsed && registry.get(parsed.toolName)) return parsed;
  if (isNoToolFallback(raw)) return null;

  // One bounded corrective retry: the model either emitted an unusable shape
  // or named a tool that is not registered. Ask again with the exact protocol
  // (and, for unknown tools, the list of available tools) instead of failing
  // the whole run with "The engine sent an unexpected answer.".
  const retryMessage = parsed
    ? [
        `The tool "${parsed.toolName.slice(0, 80)}" is not available.`,
        `Available tools:\n${registry.describeForPrompt()}`,
        ACTION_RETRY_INSTRUCTION,
      ].join("\n\n")
    : ACTION_RETRY_INSTRUCTION;
  const retryRaw = await collectProviderText(provider, {
    ...req,
    message: [
      `Goal: ${checkpoint.goal}`,
      priorNotes ? `Completed steps:\n${priorNotes}` : null,
      currentFailure,
      `Current step (${step.id}): ${step.title}`,
      retryMessage,
    ]
      .filter(Boolean)
      .join("\n\n"),
    system: actionSystem,
    showReasoning: false,
  });

  const retryParsed = parseToolCallFallback(retryRaw, callId);
  if (retryParsed && registry.get(retryParsed.toolName)) return retryParsed;
  if (isNoToolFallback(retryRaw)) return null;
  return finishActionWithoutTool(retryRaw || raw);
}

/**
 * Stage 6 (Verify & Finalize): Produces the final grounded answer from all
 * observed tool outputs and completed checkpoint steps.
 */
export async function synthesizeAgentAnswer(
  provider: AiProvider,
  req: AiRequest,
  checkpoint: AgentCheckpoint,
): Promise<string> {
  const observations = checkpoint.steps
    .map((step, i) => {
      const obs = step.observation
        ? step.observation.ok
          ? `Tool \`${step.observation.toolName}\` output: ${step.observation.output}`
          : `Tool \`${step.observation.toolName}\` error: ${step.observation.error ?? "failed"}`
        : step.evaluation ?? step.status;
      return `${i + 1}. ${step.title} [${step.status}]\n   ${obs}`;
    })
    .join("\n");

  const verifySystem = [
    req.system,
    "You are finishing a verified multi-step agent run.",
    "Present a clear, direct, accurate final answer grounded strictly in the verified step observations below.",
    "Do not invent tool results that did not occur.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return collectProviderText(provider, {
    ...req,
    message: `Goal: ${checkpoint.goal}\n\nVerified execution log:\n${observations}`,
    system: verifySystem,
    showReasoning: false,
  });
}

/** Formats a transparent, scannable Markdown summary of a completed agent step. */
export function formatAgentStepNote(step: AgentStep, index: number, total: number): string {
  const header = `> **Step ${index + 1}/${total}:** ${step.title}`;
  if (step.observation?.ok) {
    const preview = step.observation.output.replace(/\s+/g, " ").slice(0, 160);
    return `${header} — \`${step.observation.toolName}\` → \`${preview}\`\n`;
  }
  return `${header} — verified\n`;
}
