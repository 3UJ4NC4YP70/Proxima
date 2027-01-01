/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ToolConnector — maps a real tool name to a concise, argument-free activity.
 * Commands, arguments and output are never copied; only the public label and
 * an opaque tool id cross the boundary.
 */
import { createCognitionActivityId, normalizeCognitionActivity } from "./SharedHelpers.js";

const TOOL_MAP = {
  repository_read: ["source", "Inspecting sources"],
  repository_status: ["source", "Inspecting sources"],
  list_directory: ["source", "Inspecting sources"],
  read_file: ["source", "Inspecting sources"],
  get_file_info: ["source", "Inspecting sources"],
  search_files: ["source", "Inspecting sources"],
  web_search: ["search", "Searching the web"],
  search_web: ["search", "Searching the web"],
  repository_write: ["code", "Writing code"],
  repository_delete: ["tool", "Executing tools"],
  write_file: ["code", "Writing code"],
  create_directory: ["code", "Writing code"],
  apply_patch: ["code", "Writing code"],
  edit_file: ["code", "Writing code"],
  create_file: ["code", "Writing code"],
  delete_file: ["code", "Writing code"],
  move_file: ["code", "Writing code"],
  run_command: ["tool", "Executing tools"],
  shell_exec: ["tool", "Executing tools"],
  repository_command: ["tool", "Executing tools"],
  generate_image: ["image", "Generating images"],
  image_generate: ["image", "Generating images"],
};

/** Convert a real tool call into a concise, argument-free activity. */
export function thinkingActivityForTool(toolName, callId, phase = "started") {
  if (typeof toolName !== "string" || !toolName.trim()) return null;
  const name = toolName.trim();
  const [kind, label] = TOOL_MAP[name] ?? ["tool", "Executing tools"];
  const status = phase === "completed" || phase === "failed" || phase === "paused"
    ? phase
    : phase === "progress"
      ? "progress"
      : "started";
  const toolId =
    typeof callId === "string" && callId.trim()
      ? callId.trim().slice(0, 120)
      : name;
  return normalizeCognitionActivity({
    id: createCognitionActivityId("tool", toolId, name),
    kind,
    label,
    status,
    toolId,
    toolName: name,
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class ToolConnector {
  activity(toolName, callId, phase) {
    return thinkingActivityForTool(toolName, callId, phase);
  }
}
