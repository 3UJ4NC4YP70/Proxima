/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import {
  createAgentCheckpoint,
  createDefaultToolRegistry,
  executeNextAgentStep,
} from "./index";

describe("agent tool activity callbacks", () => {
  it("reports the real call start and observation finish", async () => {
    const onToolStart = vi.fn();
    const onToolFinish = vi.fn();
    const call = {
      id: "call-1",
      toolName: "calculate",
      args: { expression: "1 + 2" },
    };
    const result = await executeNextAgentStep({
      checkpoint: createAgentCheckpoint("Calculate", ["Calculate total"]),
      registry: createDefaultToolRegistry(),
      ctx: { userId: "u1" },
      resolveAction: () => call,
      onToolStart,
      onToolFinish,
    });

    expect(onToolStart).toHaveBeenCalledWith(call);
    expect(onToolFinish).toHaveBeenCalledWith(
      call,
      expect.objectContaining({ ok: true, output: "3", toolName: "calculate" }),
    );
    expect(result.phase).toBe("verify");
  });
});
