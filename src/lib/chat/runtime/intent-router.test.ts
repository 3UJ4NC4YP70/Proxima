/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import type { ChatRequest } from "@/lib/validation";
import { assertContinuationShape, resolveChatIntent } from "./intent-router";

const request = (overrides: Partial<ChatRequest>): ChatRequest =>
  ({ message: "hello", ...overrides }) as ChatRequest;

describe("resolveChatIntent", () => {
  it("uses the requested mode and defaults sensibly", () => {
    const intent = resolveChatIntent(request({ message: "hi", mode: "fast" }), []);
    expect(intent.mode).toBe("fast");
    expect(intent.answerMode).toBe("fast");
    expect(intent.modeConfig.id).toBe("fast");
    expect(intent.temporary).toBe(false);
    expect(intent.multiFileIntent).toBe(false);
  });

  it("keeps an explicitly selected Thinking mode for multi-file requests", () => {
    const intent = resolveChatIntent(
      request({ message: "build a multi-file app", mode: "thinking" }),
      [],
    );
    expect(intent.multiFileIntent).toBe(true);
    expect(intent.answerMode).toBe("thinking");
    expect(intent.modeConfig.id).toBe("thinking");
    expect(intent.mode).toBe("thinking");
  });

  it.each(["fast", "analyze", "coding"] as const)(
    "preserves an explicitly selected %s mode for multi-file requests",
    (mode) => {
      const intent = resolveChatIntent(request({ message: "build a multi-file app", mode }), []);
      expect(intent.multiFileIntent).toBe(true);
      expect(intent.answerMode).toBe(mode);
      expect(intent.modeConfig.id).toBe(mode);
    },
  );

  it("only escalates multi-file builds when no mode was explicitly selected", () => {
    const intent = resolveChatIntent(request({ message: "build a multi-file app" }), []);
    expect(intent.multiFileIntent).toBe(true);
    expect(intent.answerMode).toBe("coding");
    expect(intent.modeConfig.id).toBe("coding");
  });

  it("counts attachment names toward multi-file detection", () => {
    const intent = resolveChatIntent(request({ message: "wire these up" }), [
      "src/a.ts",
      "src/b.ts",
    ]);
    expect(intent.multiFileIntent).toBe(true);
    expect(intent.answerMode).toBe("coding");
  });

  it("agent intent suppresses the coding escalation", () => {
    const intent = resolveChatIntent(
      request({ message: "/agent build a multi-file app", mode: "thinking" }),
      [],
    );
    expect(intent.explicitAgentIntent).toBe(true);
    expect(intent.multiFileIntent).toBe(false);
    expect(intent.answerMode).toBe("thinking");
  });

  it("agentMode and repository selection both count as explicit agent intent", () => {
    expect(resolveChatIntent(request({ message: "fix it", agentMode: true }), []).explicitAgentIntent).toBe(true);
    expect(
      resolveChatIntent(
        request({ message: "fix it", githubRepository: { fullName: "o/r" } as never }),
        [],
      ).explicitAgentIntent,
    ).toBe(true);
  });

  it("flags code-build intent for routing without changing the answering mode", () => {
    const fast = resolveChatIntent(
      request({ message: "write a python script that renames files", mode: "fast" }),
      [],
    );
    expect(fast.codeBuildIntent).toBe(true);
    // Routing only: the picked persona/mode is untouched.
    expect(fast.answerMode).toBe("fast");

    const thinking = resolveChatIntent(
      request({ message: "write a function that sorts an array", mode: "thinking" }),
      [],
    );
    expect(thinking.codeBuildIntent).toBe(true);
    expect(thinking.answerMode).toBe("thinking");
  });

  it("does not flag conversational messages as code builds", () => {
    for (const message of [
      "explain how closures work",
      "make me a workout plan",
      "hello, how are you?",
      "fix the typo in my essay",
    ]) {
      expect(resolveChatIntent(request({ message }), []).codeBuildIntent).toBe(false);
    }
  });

  it("agent intent suppresses code-build routing (the agent loop routes itself)", () => {
    const intent = resolveChatIntent(
      request({ message: "/agent write a python script", mode: "fast" }),
      [],
    );
    expect(intent.explicitAgentIntent).toBe(true);
    expect(intent.codeBuildIntent).toBe(false);
  });

  it("reads the temporary flag strictly", () => {
    expect(resolveChatIntent(request({ message: "hi", temporary: true }), []).temporary).toBe(true);
    expect(resolveChatIntent(request({ message: "hi" }), []).temporary).toBe(false);
  });
});

describe("assertContinuationShape", () => {
  it("rejects a coding continuation from a guest or temporary chat", () => {
    const input = request({
      message: "continue",
      codingContinue: true,
      conversationId: "c1",
      retry: true,
      codingStep: true,
    });
    expect(() => assertContinuationShape(input, null, false)).toThrow("Invalid coding continuation.");
    expect(() => assertContinuationShape(input, "u1", true)).toThrow("Invalid coding continuation.");
    expect(() => assertContinuationShape(input, "u1", false)).not.toThrow();
  });

  it("rejects a coding continuation without its step payload", () => {
    const input = request({
      message: "continue",
      codingContinue: true,
      conversationId: "c1",
      retry: true,
    });
    expect(() => assertContinuationShape(input, "u1", false)).toThrow("Invalid coding continuation.");
  });

  it("rejects an agent continuation without a retry", () => {
    const input = request({ message: "continue", agentContinue: true, conversationId: "c1" });
    expect(() => assertContinuationShape(input, "u1", false)).toThrow("Invalid agent continuation.");
    expect(() =>
      assertContinuationShape(request({ ...input, retry: true }), "u1", false),
    ).not.toThrow();
  });

  it("allows ordinary messages untouched", () => {
    expect(() => assertContinuationShape(request({ message: "hi" }), null, false)).not.toThrow();
  });
});
