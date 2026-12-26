/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { createAgentCheckpoint } from "./planner";
import {
  DURABLE_SHELL_NOT_CONFIGURED,
  getSandboxConfigurationFailure,
  shouldReportMissingDurableShell,
} from "./shell-configuration";
import type { AgentCheckpoint } from "./types";

const availableRequest = {
  userId: "user-1",
  temporary: false,
  directSlashCommand: false,
  fileByFile: false,
  realShellAvailable: true,
  commandPromptIntent: false,
};

describe("durable shell request requirements", () => {
  it("stops an explicit shell request before model planning when no provider exists", () => {
    expect(
      shouldReportMissingDurableShell({
        ...availableRequest,
        realShellAvailable: false,
        commandPromptIntent: true,
      }),
    ).toBe(true);
  });

  it("does not block non-shell agent tasks that only need reasoning tools", () => {
    expect(shouldReportMissingDurableShell({ ...availableRequest, realShellAvailable: false })).toBe(false);
  });

  it("leaves direct commands, file editing, temporary chats, and available providers to their existing paths", () => {
    expect(
      shouldReportMissingDurableShell({ ...availableRequest, realShellAvailable: false, directSlashCommand: true }),
    ).toBe(false);
    expect(
      shouldReportMissingDurableShell({ ...availableRequest, realShellAvailable: false, fileByFile: true }),
    ).toBe(false);
    expect(
      shouldReportMissingDurableShell({ ...availableRequest, realShellAvailable: false, temporary: true }),
    ).toBe(false);
    expect(
      shouldReportMissingDurableShell({ ...availableRequest, realShellAvailable: false, userId: null }),
    ).toBe(false);
    expect(shouldReportMissingDurableShell(availableRequest)).toBe(false);
  });
});

function checkpointWithFailure(code: string, withCompletedStep = false): AgentCheckpoint {
  const checkpoint = createAgentCheckpoint("Run a real command", ["First step", "Shell step"]);
  checkpoint.phase = "failed";
  checkpoint.steps = [
    {
      id: "step-1",
      title: "First step",
      status: withCompletedStep ? "completed" : "pending",
      attempts: withCompletedStep ? 1 : 0,
    },
    {
      id: "step-2",
      title: "Shell step",
      status: "failed",
      attempts: 1,
      observation: {
        callId: "call-2",
        toolName: "shell_exec",
        ok: false,
        output: "",
        error: DURABLE_SHELL_NOT_CONFIGURED,
        code,
        retryable: false,
        durationMs: 1,
      },
    },
  ];
  checkpoint.verificationNote = `Step "Shell step" failed: ${DURABLE_SHELL_NOT_CONFIGURED}`;
  return checkpoint;
}

describe("agent sandbox configuration failures", () => {
  it.each(["sandbox_not_configured", "sandbox_misconfigured"])(
    "preserves the deployment error for %s instead of reporting a bad model response",
    (code) => {
      expect(getSandboxConfigurationFailure(checkpointWithFailure(code))).toEqual({
        code: "sandbox_not_configured",
        message: DURABLE_SHELL_NOT_CONFIGURED,
      });
    },
  );

  it("does not hide a missing provider behind earlier completed steps", () => {
    expect(getSandboxConfigurationFailure(checkpointWithFailure("sandbox_not_configured", true))).toMatchObject({
      code: "sandbox_not_configured",
      message: DURABLE_SHELL_NOT_CONFIGURED,
    });
  });

  it("does not reclassify ordinary model, command, or repository failures", () => {
    expect(getSandboxConfigurationFailure(checkpointWithFailure("command_failed"))).toBeNull();
    const checkpoint = checkpointWithFailure("sandbox_not_configured");
    checkpoint.phase = "continue";
    expect(getSandboxConfigurationFailure(checkpoint)).toBeNull();
  });
});
