/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultToolRegistry } from "@/lib/ai/agent/tools";
import { extractGeneratedFiles } from "@/lib/chat/client/code-bundle";
import {
  createCommandTagStreamFilter,
  extractProximaCommands,
  extractWorkspaceFilesFromHistory,
  formatTerminalToolBlock,
  formatTerminalTranscript,
  formatToolObservationForModel,
  hasCommandPromptIntent,
  parseSlashCommand,
  stripProximaCommandTags,
} from "./chat-command-bridge";

describe("Proxima real-shell chat command bridge", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses slash commands and shell intent", () => {
    expect(parseSlashCommand("/cmd ls -la")).toBe("ls -la");
    expect(parseSlashCommand("/sh node -e 'console.log(1)'")).toBe("node -e 'console.log(1)'");
    expect(parseSlashCommand("/shell uname -a")).toBe("uname -a");
    expect(parseSlashCommand("hello world")).toBeNull();

    expect(hasCommandPromptIntent("run uname -a in your command prompt")).toBe(true);
    expect(hasCommandPromptIntent("execute `node -e 'console.log(2+2)'`")).toBe(true);
    expect(hasCommandPromptIntent("tell me a bedtime story")).toBe(false);
  });

  it("extracts and strips proxima_cmd tags", () => {
    const text = 'Sure! <proxima_cmd>uname && whoami</proxima_cmd> All done.';
    const extracted = extractProximaCommands(text);
    expect(extracted).toEqual(["uname && whoami"]);
    expect(stripProximaCommandTags(text)).toBe("Sure!  All done.");

    // Fenced form works too.
    expect(
      extractProximaCommands("```proxima_cmd\npwd\n```"),
    ).toEqual(["pwd"]);
  });

  it("intercepts chunked <proxima_cmd> tags without leaking raw markup", () => {
    const filter = createCommandTagStreamFilter();
    const chunks = [
      "Let me check ",
      "that for you. <pro",
      "xima_cmd>echo hi && ",
      "ls -la</proxima_",
      "cmd> Almost done!",
    ];
    let visible = "";
    for (const c of chunks) visible += filter.push(c);
    const flushed = filter.flush();
    visible += flushed.text;

    expect(visible).toBe("Let me check that for you.  Almost done!");
    expect(visible).not.toContain("proxima_cmd");
    expect(flushed.commands).toEqual(["echo hi && ls -la"]);
  });

  it("pulls code files from history for the real /workspace sync", () => {
    const historyFiles = extractWorkspaceFilesFromHistory([
      { content: "### `src/hi.js`\n```js\nconsole.log('from-history');\n```" },
    ]);
    expect(historyFiles.map((f) => f.path)).toEqual(["src/hi.js"]);
    expect(extractWorkspaceFilesFromHistory([{ content: "no code here" }])).toEqual([]);
  });

  it("renders reload-safe terminal cards that are never misclassified as generated files", () => {
    const card = formatTerminalToolBlock({
      command: "ls -la",
      cwd: "/workspace",
      stdout: "index.html",
      stderr: "",
      exitCode: 0,
      durationMs: 12,
      source: "real-linux",
    });
    expect(card).toContain("```proxima-terminal");
    expect(card).toContain('"source":"real-linux"');
    expect(extractGeneratedFiles(card)).toEqual([]);
  });

  it("labels real Linux observations explicitly for the model", () => {
    const observation = formatToolObservationForModel([
      {
        command: "cat hi.js",
        cwd: "/workspace",
        stdout: "console.log('hi');",
        stderr: "",
        exitCode: 0,
        durationMs: 8,
        source: "real-linux",
      },
      {
        command: "cat missing.js",
        cwd: "/workspace",
        stdout: "",
        stderr: "missing file",
        exitCode: 1,
        durationMs: 4,
        truncated: true,
      },
    ]);
    expect(observation).toContain("source: REAL LINUX");
    expect(observation).toContain("outcome: success");
    expect(observation).toContain("outcome: failed");
    expect(observation).toContain("output was truncated");
    expect(observation).not.toContain("SIMULATED");
  });

  it("transcripts stay Markdown-safe", () => {
    const transcript = formatTerminalTranscript([
      {
        command: "pwd",
        cwd: "/workspace",
        stdout: "/workspace",
        stderr: "",
        exitCode: 0,
        durationMs: 5,
        source: "real-linux",
      },
    ]);
    expect(transcript).toContain("pwd");
    expect(transcript).toContain("/workspace");
  });

  it("run_command fails honestly when no real shell is configured — never simulated", async () => {
    vi.stubEnv("PROXIMA_LOCAL_SHELL", "off");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("SANDBOXAPI_KEY", "");

    const registry = createDefaultToolRegistry();
    const invocation = await registry.invoke({
      callId: "cmd-unconfigured-1",
      toolName: "run_command",
      args: { command: "echo should-never-run" },
      ctx: { userId: "u-unconfigured" },
    });

    expect(invocation.ok).toBe(false);
    expect(invocation.code).toBe("sandbox_not_configured");
    expect(invocation.retryable).toBe(false);
    expect(invocation.output).not.toContain("should-never-run");
    expect((invocation.error ?? "").toLowerCase()).toContain("no simulated output was used");
  });
});
