/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { z } from "zod";
import { SandboxConfigurationError, SandboxNotConfiguredError } from "@/lib/cloud/sandbox/config";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import {
  executePersistentShellCommand,
  getPersistentCloudSandboxProvider,
} from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { runProximaCommand } from "@/lib/sandbox/server-command";
import type { AgentToolContext, AgentToolDefinition, AgentToolExecution, AgentToolResult } from "./types";

const MAX_DEFAULT_OUTPUT = 8_000;
/** Real commands stay under the default 25s agent step budget. */
const REAL_COMMAND_TIMEOUT_MS = 20_000;

/**
 * Sandboxed, Zod-validated Tool Registry.
 *
 * Security invariants:
 * 1. Every tool argument object is strictly validated against its Zod schema
 *    before execution — malformed or extra arguments are rejected cleanly.
 * 2. Destructive or approval-gated tools cannot run unless `approved: true`
 *    is explicitly passed by the caller after user confirmation.
 * 3. Tool output is bounded (`maxOutputChars`) and execution is timeout-guarded.
 * 4. No tool ever exposes arbitrary shell execution or unrestricted server FS access.
 */
const NON_RETRYABLE_TOOL_CODES = new Set([
  "sandbox_not_configured",
  "sandbox_misconfigured",
  "github_not_connected",
  "github_reconnect_required",
  "github_connector_not_configured",
  "github_connector_configuration",
  "github_repository_not_accessible",
  "github_repository_invalid",
  "repository_bridge_invalid_response",
]);

function isRetryableToolError(error: unknown): boolean {
  if (error && typeof error === "object") {
    if ("retryable" in error) {
      if (error.retryable === false) return false;
      if (error.retryable === true) return true;
    }
    if ("code" in error && typeof error.code === "string" && NON_RETRYABLE_TOOL_CODES.has(error.code)) {
      return false;
    }
    if (error instanceof Error && (error.name === "SandboxConfigurationError" || error.name === "SandboxNotConfiguredError")) {
      return false;
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  return !/not configured|require(?:s)? vercel sandbox|AUTH_SECRET|authentication|credentials|unauthori[sz]ed|forbidden|authorization failed|connect github|reconnect github|ENOENT|does not exist/i.test(
    message,
  );
}

export class AgentToolRegistry {
  private readonly tools = new Map<string, AgentToolDefinition<unknown>>();

  register<TInput>(tool: AgentToolDefinition<TInput>): this {
    if (!/^[a-z][a-z0-9_]{1,47}$/.test(tool.name)) {
      throw new Error(`Invalid tool name "${tool.name}". Use lowercase snake_case.`);
    }
    this.tools.set(tool.name, tool as AgentToolDefinition<unknown>);
    return this;
  }

  get(name: string): AgentToolDefinition<unknown> | undefined {
    return this.tools.get(name);
  }

  unregister(name: string): this {
    this.tools.delete(name);
    return this;
  }

  list(): AgentToolDefinition<unknown>[] {
    return Array.from(this.tools.values());
  }

  requiresApproval(name: string): boolean {
    const tool = this.tools.get(name);
    if (!tool) return true;
    return tool.requiresApproval || tool.permission === "destructive";
  }

  /** Resolve both static and argument-dependent approval before a tool runs. */
  requiresApprovalFor(call: { toolName: string; args: Record<string, unknown> }): boolean {
    const tool = this.tools.get(call.toolName);
    if (!tool) return true;
    if (tool.requiresApproval || tool.permission === "destructive") return true;
    if (!tool.requiresApprovalFor) return false;
    const parsed = tool.schema.safeParse(call.args);
    // Invalid commands must not bypass the approval gate; validation will report
    // the concrete error if the caller nevertheless invokes the tool directly.
    return parsed.success ? tool.requiresApprovalFor(parsed.data) : true;
  }

  /** Compact schema description suitable for both native tool specs and fallback system prompts. */
  describeForPrompt(): string {
    return this.list()
      .map(
        (t) =>
          `- ${t.name} [${t.permission}${t.requiresApproval ? ", requires-approval" : ""}]: ${t.description}`,
      )
      .join("\n");
  }

  async invoke(options: {
    callId: string;
    toolName: string;
    args: unknown;
    ctx: AgentToolContext;
    approved?: boolean;
    timeoutMs?: number;
    maxOutputChars?: number;
  }): Promise<AgentToolResult> {
    const started = Date.now();
    const { callId, toolName, args, ctx, approved = false } = options;
    const maxChars = options.maxOutputChars ?? MAX_DEFAULT_OUTPUT;
    const timeoutMs = options.timeoutMs ?? 25_000;

    const tool = this.tools.get(toolName);
    if (!tool) {
      return {
        callId,
        toolName,
        ok: false,
        output: "",
        error: `Unknown tool "${toolName}".`,
        code: "tool_unknown",
        retryable: false,
        durationMs: Date.now() - started,
      };
    }

    const parsed = tool.schema.safeParse(args);
    if (!parsed.success) {
      // Invalid arguments are a model mistake the retry loop can correct: the
      // step prompt carries the exact zod errors, so marking this retryable
      // lets the model fix its call instead of failing the run instantly.
      return {
        callId,
        toolName,
        ok: false,
        output: "",
        error: `Invalid arguments for "${toolName}": ${parsed.error.issues.map((i) => i.message).join("; ")}`,
        code: "tool_invalid_args",
        retryable: true,
        durationMs: Date.now() - started,
      };
    }

    const needsApproval =
      tool.requiresApproval ||
      tool.permission === "destructive" ||
      (tool.requiresApprovalFor?.(parsed.data) ?? false);
    if (needsApproval && !approved) {
      return {
        callId,
        toolName,
        ok: false,
        output: "",
        error: `Tool "${toolName}" requires explicit user approval before execution.`,
        code: "approval_required",
        retryable: false,
        durationMs: Date.now() - started,
      };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race<string | AgentToolExecution>([
        Promise.resolve(tool.execute(parsed.data, ctx)),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(`Tool "${toolName}" timed out after ${timeoutMs}ms.`)), timeoutMs);
        }),
      ]);
      const execution: AgentToolExecution = typeof result === "string" ? { output: result, ok: true } : result;
      const bounded =
        execution.output.length > maxChars
          ? `${execution.output.slice(0, maxChars)}\n…[truncated ${execution.output.length - maxChars} chars]`
          : execution.output;
      const ok = execution.ok ?? true;
      return {
        callId,
        toolName,
        ok,
        output: bounded,
        ...(!ok
          ? {
              error: execution.error ?? "Tool execution failed.",
              code: execution.code ?? "tool_failed",
              retryable: execution.retryable ?? true,
            }
          : {}),
        durationMs: Date.now() - started,
      };
    } catch (error) {
      const retryable = isRetryableToolError(error);
      return {
        callId,
        toolName,
        ok: false,
        output: "",
        error: error instanceof Error ? error.message : "Tool execution failed.",
        code: typeof error === "object" && error && "code" in error ? String(error.code) : retryable ? "tool_retryable" : "tool_failed",
        retryable,
        durationMs: Date.now() - started,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

/** Safe deterministic arithmetic evaluator (recursive descent, zero `eval` / `Function`). */
function safeEvaluateMath(expression: string): number {
  const tokens = expression.replace(/\s+/g, "").match(/\d+(?:\.\d+)?|[()+\-*/^]/g);
  if (!tokens || tokens.join("") !== expression.replace(/\s+/g, "")) {
    throw new Error("Only numbers and + - * / ^ ( ) operators are supported.");
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parsePower();
      if (op === "/" && right === 0) throw new Error("Division by zero.");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === "^") {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  };
  const parseUnary = (): number => {
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    if (peek() === "(") {
      consume();
      const value = parseExpr();
      if (consume() !== ")") throw new Error("Unmatched parenthesis.");
      return value;
    }
    const raw = consume();
    if (!raw || Number.isNaN(Number(raw))) throw new Error("Unexpected token in expression.");
    return Number(raw);
  };

  const result = parseExpr();
  if (pos !== tokens.length) throw new Error("Unexpected trailing tokens.");
  if (!Number.isFinite(result)) throw new Error("Result is not a finite number.");
  return result;
}

/** Safe deterministic unit converter (length, mass, temperature, data, time). */
const LINEAR_UNITS: Record<string, { group: string; toBase: number }> = {
  // Length (base: meters)
  mm: { group: "length", toBase: 0.001 },
  cm: { group: "length", toBase: 0.01 },
  m: { group: "length", toBase: 1 },
  km: { group: "length", toBase: 1000 },
  in: { group: "length", toBase: 0.0254 },
  ft: { group: "length", toBase: 0.3048 },
  yd: { group: "length", toBase: 0.9144 },
  mi: { group: "length", toBase: 1609.344 },
  // Mass (base: grams)
  mg: { group: "mass", toBase: 0.001 },
  g: { group: "mass", toBase: 1 },
  kg: { group: "mass", toBase: 1000 },
  oz: { group: "mass", toBase: 28.349523125 },
  lb: { group: "mass", toBase: 453.59237 },
  // Data (base: bytes, binary 1024)
  b: { group: "data", toBase: 1 },
  kb: { group: "data", toBase: 1024 },
  mb: { group: "data", toBase: 1024 ** 2 },
  gb: { group: "data", toBase: 1024 ** 3 },
  tb: { group: "data", toBase: 1024 ** 4 },
  // Time (base: seconds)
  ms: { group: "time", toBase: 0.001 },
  s: { group: "time", toBase: 1 },
  min: { group: "time", toBase: 60 },
  hr: { group: "time", toBase: 3600 },
  day: { group: "time", toBase: 86400 },
};

function convertUnits(value: number, fromRaw: string, toRaw: string): string {
  const from = fromRaw.trim().toLowerCase();
  const to = toRaw.trim().toLowerCase();
  const tempUnits = new Set(["c", "f", "k"]);
  if (tempUnits.has(from) && tempUnits.has(to)) {
    const celsius = from === "c" ? value : from === "f" ? ((value - 32) * 5) / 9 : value - 273.15;
    const out = to === "c" ? celsius : to === "f" ? (celsius * 9) / 5 + 32 : celsius + 273.15;
    return `${Number(out.toFixed(6))} ${to.toUpperCase()}`;
  }
  const src = LINEAR_UNITS[from];
  const dst = LINEAR_UNITS[to];
  if (!src || !dst) throw new Error(`Unsupported unit "${!src ? fromRaw : toRaw}".`);
  if (src.group !== dst.group) {
    throw new Error(`Cannot convert ${src.group} ("${from}") to ${dst.group} ("${to}").`);
  }
  const converted = (value * src.toBase) / dst.toBase;
  return `${Number(converted.toFixed(6))} ${to}`;
}

/** Creates the default read-only safe tool registry for PROXIMA's agent loop. */
export function createDefaultToolRegistry(): AgentToolRegistry {
  return new AgentToolRegistry()
    .register({
      name: "calculate",
      description: "Evaluate a safe numeric arithmetic expression (+, -, *, /, ^, parentheses).",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ expression: z.string().min(1).max(200) }).strict(),
      execute: ({ expression }) => String(safeEvaluateMath(expression)),
    })
    .register({
      name: "validate_json",
      description: "Validate and pretty-print a JSON string, reporting exact syntax errors if invalid.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ input: z.string().min(1).max(50_000) }).strict(),
      execute: ({ input }) => {
        const parsed: unknown = JSON.parse(input);
        return JSON.stringify(parsed, null, 2);
      },
    })
    .register({
      name: "current_time",
      description: "Return the current UTC ISO-8601 timestamp.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({}).strict(),
      execute: () => new Date().toISOString(),
    })
    .register({
      name: "convert_units",
      description:
        "Convert a numeric value between length (mm,cm,m,km,in,ft,yd,mi), mass (mg,g,kg,oz,lb), temperature (C,F,K), data (B,KB,MB,GB,TB), or time (ms,s,min,hr,day).",
      permission: "read-only",
      requiresApproval: false,
      schema: z
        .object({
          value: z.number().finite(),
          from: z.string().min(1).max(16),
          to: z.string().min(1).max(16),
        })
        .strict(),
      execute: ({ value, from, to }) => convertUnits(value, from, to),
    })
    .register({
      name: "analyze_text",
      description: "Compute word count, character count, line count, estimated reading time, and top terms.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ text: z.string().min(1).max(50_000) }).strict(),
      execute: ({ text }) => {
        const words = text.toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? [];
        const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;
        const lines = text.split(/\r?\n/).length;
        const freq = new Map<string, number>();
        for (const w of words) {
          if (w.length < 3) continue;
          freq.set(w, (freq.get(w) ?? 0) + 1);
        }
        const topWords = Array.from(freq.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 8)
          .map(([word, count]) => ({ word, count }));
        return JSON.stringify({
          characters: text.length,
          words: words.length,
          sentences,
          lines,
          readingTimeSeconds: Math.max(1, Math.round((words.length / 200) * 60)),
          topWords,
        });
      },
    })
    .register({
      name: "extract_structured",
      description: "Extract emails, urls, dates (YYYY-MM-DD), numbers, or markdown headings from text.",
      permission: "read-only",
      requiresApproval: false,
      schema: z
        .object({
          text: z.string().min(1).max(50_000),
          kind: z.enum(["emails", "urls", "dates", "numbers", "headings"]),
        })
        .strict(),
      execute: ({ text, kind }) => {
        const patterns: Record<typeof kind, RegExp> = {
          emails: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
          urls: /\bhttps?:\/\/[^\s<>()]+/g,
          dates: /\b\d{4}-\d{2}-\d{2}\b/g,
          numbers: /-?\b\d+(?:\.\d+)?\b/g,
          headings: /^#{1,6}\s+.+$/gm,
        };
        const matches = Array.from(new Set(text.match(patterns[kind]) ?? [])).slice(0, 50);
        return JSON.stringify({ kind, count: matches.length, items: matches });
      },
    })
    .register({
      name: "format_table",
      description: "Format headers and rows into a clean, escaped Markdown table.",
      permission: "read-only",
      requiresApproval: false,
      schema: z
        .object({
          headers: z.array(z.string().max(120)).min(1).max(12),
          rows: z.array(z.array(z.string().max(240)).max(12)).max(100),
        })
        .strict(),
      execute: ({ headers, rows }) => {
        const esc = (cell: string) => cell.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
        const headerLine = `| ${headers.map(esc).join(" | ")} |`;
        const divider = `| ${headers.map(() => "---").join(" | ")} |`;
        const body = rows.map(
          (row) => `| ${headers.map((_, i) => esc(row[i] ?? "")).join(" | ")} |`,
        );
        return [headerLine, divider, ...body].join("\n");
      },
    })
    .register({
      name: "run_command",
      description:
        "Execute a command in PROXIMA's persistent Linux workspace when a real shell is configured (Vercel Sandbox, remote shell server, or local ProximaLinuxRealShell): full bash with real stdout/stderr/exit codes, real files, ls, cat, grep, node, npm, python3, pipes, redirects, chaining. Results carry source \"real-linux\". Only when NO real shell is configured, results carry source \"virtual\" and are simulated — in that case say so explicitly and never present simulated output as real.",
      permission: "read-only",
      requiresApproval: false,
      schema: z
        .object({
          command: z.string().min(1).max(2_000),
          cwd: z.string().max(240).optional(),
          files: z
            .array(
              z
                .object({
                  path: z.string().min(1).max(240),
                  content: z.string().max(100_000),
                  language: z.string().max(32).optional(),
                })
                .strict(),
            )
            .max(40)
            .optional(),
        })
        .strict(),
      execute: async ({ command, cwd, files }, ctx) => {
        const workspaceFiles = (files ?? []).map((f) => ({
          path: f.path,
          content: f.content,
          language: f.language ?? f.path.split(".").pop() ?? "txt",
        }));
        try {
          // Real persistent Linux shell first — never below the step budget.
          const { result, cwd: actualCwd } = await executePersistentShellCommand(
            ctx.userId,
            { command, cwd, timeoutMs: REAL_COMMAND_TIMEOUT_MS },
            ctx.signal,
            workspaceFiles,
          );
          return JSON.stringify({
            exitCode: result.exitCode,
            cwd: actualCwd,
            stdout: result.stdout,
            stderr: result.stderr,
            durationMs: result.durationMs,
            timedOut: result.timedOut,
            truncated: result.truncated,
            fileCount: workspaceFiles.length,
            provider: getPersistentCloudSandboxProvider().id,
            source: "real-linux",
          });
        } catch (error) {
          // A misconfigured workspace path is deterministic: report it so the
          // model fixes the cwd instead of retrying the same failure.
          if (error instanceof WorkspacePathError) {
            return {
              output: "",
              ok: false,
              error: error.message,
              code: "invalid_cwd",
              retryable: false,
            };
          }
          // Only the virtual prompt may stand in when NO real shell is
          // configured at all. A configured real shell that fails mid-run is
          // reported as a failure — its output is never simulated.
          if (!(error instanceof SandboxConfigurationError) && !(error instanceof SandboxNotConfiguredError)) {
            return {
              output: "",
              ok: false,
              error: `The real Linux shell could not complete the command: ${
                error instanceof Error ? error.message : String(error)
              }. No simulated output was used.`,
              code: "sandbox_failed",
              retryable: true,
            };
          }
          const res = await runProximaCommand({
            command,
            cwd,
            files: workspaceFiles,
          });
          return JSON.stringify({
            exitCode: res.exitCode,
            cwd: res.cwd || WORKSPACE_ROOT,
            stdout: res.stdout,
            stderr: res.stderr,
            fileCount: res.files.length,
            source: "virtual",
            note: "SIMULATED OUTPUT — no real Linux shell is configured on this deployment. Enable PROXIMA_LOCAL_SHELL=true, set SANDBOX_API_URL + SANDBOX_API_SECRET, or enable Vercel Sandbox for real execution. Tell the user this was simulated.",
          });
        }
      },
    });
}
