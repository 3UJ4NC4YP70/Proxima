/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import type { AiDelta, AiProvider, AiRequest } from "../types";
import { createAgentCheckpoint, createDefaultToolRegistry, executeNextAgentStep } from "./index";
import {
  isAgentTaskRequest,
  parseAgentPlan,
  planAgentSteps,
  resolveAgentAction,
  stripAgentPrefix,
  synthesizeAgentAnswer,
} from "./runner";

function makeScriptedProvider(replies: string[]): AiProvider {
  let idx = 0;
  return {
    id: "scripted-agent",
    label: "Scripted Agent",
    async *stream(): AsyncGenerator<AiDelta> {
      const text = replies[idx++] ?? "";
      yield { type: "text", text };
    },
  };
}

describe("PROXIMA Agent Runner (Server Integration)", () => {
  it("detects explicit /agent requests and strips the command prefix", () => {
    expect(isAgentTaskRequest("/agent compute 12 * 14")).toBe(true);
    expect(isAgentTaskRequest("hello world", true)).toBe(true);
    expect(isAgentTaskRequest("hello world")).toBe(false);
    expect(stripAgentPrefix("/agent   compute 12 * 14")).toBe("compute 12 * 14");
  });

  it("parses JSON step plans and falls back cleanly on plain text", () => {
    expect(parseAgentPlan('{"steps":["Calculate sum","Validate JSON"]}', "fallback")).toEqual([
      "Calculate sum",
      "Validate JSON",
    ]);
    expect(parseAgentPlan("not json at all", "Compute tax")).toEqual(["Compute tax"]);
  });

  it("plans, executes a sandboxed tool step, observes output, and synthesizes a verified answer", async () => {
    const provider = makeScriptedProvider([
      '{"steps":["Compute 15 * 4"]}',
      '{"tool":"calculate","args":{"expression":"15 * 4"}}',
      "The verified result of 15 * 4 is 60.",
    ]);
    const registry = createDefaultToolRegistry();
    const baseReq: AiRequest = {
      message: "/agent compute 15 * 4",
      sessionId: "s1",
      signal: new AbortController().signal,
      mode: "thinking",
      system: "Be concise.",
    };

    const steps = await planAgentSteps(provider, baseReq, registry);
    expect(steps).toEqual(["Compute 15 * 4"]);

    let checkpoint = createAgentCheckpoint("compute 15 * 4", steps);
    checkpoint = await executeNextAgentStep({
      checkpoint,
      registry,
      ctx: { userId: "u1" },
      resolveAction: (step, cp) => resolveAgentAction(provider, baseReq, step, cp, registry),
    });
    expect(checkpoint.steps[0].status).toBe("completed");
    expect(checkpoint.steps[0].observation?.output).toBe("60");

    checkpoint = await executeNextAgentStep({
      checkpoint,
      registry,
      ctx: { userId: "u1" },
      resolveAction: () => null,
    });
    expect(checkpoint.phase).toBe("done");

    const final = await synthesizeAgentAnswer(provider, baseReq, checkpoint);
    expect(final).toContain("60");
  });

  it("retries malformed or unknown actions once, then degrades instead of failing", async () => {
    const registry = createDefaultToolRegistry();
    const checkpoint = createAgentCheckpoint("Inspect repository", ["Inspect repository"]);
    const step = checkpoint.steps[0]!;
    const req: AiRequest = {
      message: "Inspect repository",
      sessionId: "s1",
      signal: new AbortController().signal,
      mode: "thinking",
    };

    // Malformed reply → corrective retry succeeds with a valid action.
    const retried = await resolveAgentAction(
      makeScriptedProvider(["not json at all", '{"tool":"calculate","args":{"expression":"2+2"}}']),
      req,
      step,
      checkpoint,
      registry,
    );
    expect(retried).toEqual({
      id: "call-step-1-1",
      toolName: "calculate",
      args: { expression: "2+2" },
    });

    // Unknown tool → retry with the available-tool list; still unknown → the
    // step degrades to a reasoned completion instead of throwing bad_response.
    const degraded = await resolveAgentAction(
      makeScriptedProvider(['{"tool":"web_search","args":{}}', '{"tool":null,"args":{}}']),
      req,
      step,
      checkpoint,
      registry,
    );
    expect(degraded).toBeNull();

    // Malformed twice → prose reply degrades to a reasoned step (no throw).
    const prose = await resolveAgentAction(
      makeScriptedProvider(["I will just reason about it.", "still prose, no json"]),
      req,
      step,
      checkpoint,
      registry,
    );
    expect(prose).toBeNull();

    // Nothing usable at all → only then the run fails with bad_response.
    await expect(
      resolveAgentAction(makeScriptedProvider(["", ""]), req, step, checkpoint, registry),
    ).rejects.toMatchObject({ code: "bad_response" });

    // Explicit no-tool reply (with or without args) resolves immediately.
    await expect(
      resolveAgentAction(
        makeScriptedProvider(['{"tool":null,"args":{}}']),
        req,
        step,
        checkpoint,
        registry,
      ),
    ).resolves.toBeNull();
    await expect(
      resolveAgentAction(makeScriptedProvider(['{"tool":null}']), req, step, checkpoint, registry),
    ).resolves.toBeNull();
  });

  it("parses OpenAI-native tool-call shapes as agent actions", async () => {
    const registry = createDefaultToolRegistry();
    const checkpoint = createAgentCheckpoint("Compute 2^8", ["Compute 2^8"]);
    const step = checkpoint.steps[0]!;
    const req: AiRequest = {
      message: "Compute 2^8",
      sessionId: "s1",
      signal: new AbortController().signal,
      mode: "thinking",
    };

    for (const reply of [
      '{"name":"calculate","arguments":{"expression":"2^8"}}',
      '{"function":{"name":"calculate","arguments":"{\\"expression\\":\\"2^8\\"}"}}',
    ]) {
      const action = await resolveAgentAction(makeScriptedProvider([reply]), req, step, checkpoint, registry);
      expect(action).toEqual({
        id: "call-step-1-1",
        toolName: "calculate",
        args: { expression: "2^8" },
      });
    }

    // Missing args are accepted as {} (schema validation reports the error).
    const noArgs = await resolveAgentAction(
      makeScriptedProvider(['{"tool":"calculate"}']),
      req,
      step,
      checkpoint,
      registry,
    );
    expect(noArgs).toEqual({ id: "call-step-1-1", toolName: "calculate", args: {} });
  });
});
