/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

/** The permission categories shared by shell, filesystem, Git, and GitHub tools. */
export type ExecutionPermission = "read-only" | "workspace-write" | "external-write" | "destructive";

const READ_ONLY_COMMANDS = new Set([
  "[",
  "cat",
  "cd",
  "echo",
  "exit",
  "false",
  "file",
  "find",
  "grep",
  "head",
  "printf",
  "pwd",
  "realpath",
  "rg",
  "stat",
  "tail",
  "test",
  "true",
  "uname",
  "wc",
  "which",
  "ls",
]);

const READ_ONLY_GIT_COMMANDS = new Set([
  "diff",
  "log",
  "ls-files",
  "ls-remote",
  "rev-parse",
  "show",
  "status",
]);

const WRITE_GIT_COMMANDS = new Set([
  "add",
  "branch",
  "checkout",
  "cherry-pick",
  "commit",
  "merge",
  "mv",
  "rebase",
  "restore",
  "revert",
  "rm",
  "stash",
  "switch",
  "tag",
]);

const SENSITIVE_ENV_KEY = /(?:^|_)(?:AUTH|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE_KEY|ACCESS_KEY|API_KEY|DATABASE_URL)(?:$|_)/i;
const RESERVED_ENV_KEY = /^(?:PATH|HOME|PWD|SHELL|USER|LOGNAME|PROXIMA_|LD_|NODE_OPTIONS|BASH_ENV|ENV|PYTHONPATH|PYTHONSTARTUP|GIT_|SSH_|CURL_|NPM_CONFIG_)/i;

function rank(permission: ExecutionPermission): number {
  return permission === "read-only" ? 0 : permission === "workspace-write" ? 1 : permission === "external-write" ? 2 : 3;
}

function highest(current: ExecutionPermission, next: ExecutionPermission): ExecutionPermission {
  return rank(next) > rank(current) ? next : current;
}

/** Split only at unquoted shell operators. This is deliberately conservative. */
function commandSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let escaped = false;
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index]!;
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== "'") {
      current += character;
      escaped = true;
      continue;
    }
    if (quote) {
      current += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      current += character;
      continue;
    }
    if (
      character === ";" ||
      character === "\n" ||
      character === "\r" ||
      character === "|" ||
      (character === "&" && command[index - 1] !== ">")
    ) {
      if (current.trim()) segments.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim()) segments.push(current);
  return segments;
}

function firstWord(segment: string): string {
  const withoutAssignments = segment
    .trim()
    .replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=(?:'[^']*'|"[^"]*"|\S+)\s+)+/, "");
  const match = withoutAssignments.match(/^([^\s]+)/);
  return (match?.[1] ?? "").replace(/^['"]|['"]$/g, "").toLowerCase();
}

function hasOutputRedirection(segment: string): boolean {
  let quote: "'" | '"' | null = null;
  let escaped = false;
  for (let index = 0; index < segment.length; index += 1) {
    const character = segment[index]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character !== ">") continue;
    const next = segment[index + 1];
    // 2>&1 and similar descriptor duplication do not create a file.
    if (next === "&") continue;
    return true;
  }
  return false;
}

function hasUnsafeRedirection(segment: string): boolean {
  let quote: "'" | '"' | null = null;
  let escaped = false;
  for (let index = 0; index < segment.length; index += 1) {
    const character = segment[index]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "<" && segment[index + 1] === "<") return true;
    if (character !== ">" && character !== "<") continue;
    const next = segment[index + 1];
    if (next === "&" || (character === ">" && next === ">")) {
      if (next === "&") continue;
    }
    const rest = segment.slice(index + 1).trimStart().replace(/^>/, "").trimStart();
    if (!rest || rest.startsWith("&")) continue;
    const target = rest.match(/^(?:"([^"]*)"|'([^']*)'|(\S+))/)?.slice(1).find((value) => value !== undefined) ?? "";
    if (!target) continue;
    if (target.startsWith("$") || target.split("/").includes("..")) return true;
    if (target.startsWith("/")) {
      const safe = target === "/workspace" || target.startsWith("/workspace/") ||
        ["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/fd/1", "/dev/fd/2"].includes(target);
      if (!safe) return true;
    }
  }
  return false;
}

function cdEscapesWorkspace(segment: string): boolean {
  const words = segment.match(/'[^']*'|"[^"]*"|\S+/g) ?? [];
  const target = words.slice(1).find((word) => word !== "--");
  if (!target) return false;
  const normalized = target.replace(/^['"]|['"]$/g, "");
  if (normalized === "~" || normalized.startsWith("~/") || normalized.startsWith("$")) return true;
  if (normalized.startsWith("/")) return normalized !== "/workspace" && !normalized.startsWith("/workspace/");
  return normalized.split("/").includes("..");
}

function hasOutsideWorkspaceArgument(segment: string): boolean {
  const words = segment.match(/'[^']*'|"[^"]*"|\S+/g) ?? [];
  return words.slice(1).some((word) => {
    const value = word.replace(/^['"]|['"]$/g, "");
    if (value.startsWith("$") || value.split("/").includes("..")) return true;
    return value.startsWith("/") && value !== "/workspace" && !value.startsWith("/workspace/") &&
      !["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/fd/1", "/dev/fd/2"].includes(value);
  });
}

function gitPermission(args: string): ExecutionPermission {
  const words = args.match(/'[^']*'|"[^"]*"|\S+/g) ?? [];
  const normalized = words.map((word) => word.replace(/^['"]|['"]$/g, ""));
  const subcommand = normalized.find((word) => !word.startsWith("-") && word !== "--no-pager");
  if (!subcommand) return "read-only";
  if (normalized.some((word) => ["--ext-diff", "--textconv", "--output", "--exec"].includes(word) || word.startsWith("--output="))) {
    return "destructive";
  }
  if (READ_ONLY_GIT_COMMANDS.has(subcommand)) return "read-only";
  if (["push", "pull", "fetch", "clone"].includes(subcommand)) {
    return subcommand === "push" && normalized.some((word) => ["-f", "--force", "--force-with-lease", "--mirror"].includes(word))
      ? "destructive"
      : "external-write";
  }
  if (["commit", "merge", "rebase", "cherry-pick", "revert", "reset", "clean", "checkout", "switch", "restore", "rm", "mv", "am", "apply"].includes(subcommand)) {
    return "destructive";
  }
  if (subcommand === "branch" && normalized.some((word) => ["-D", "--delete"].includes(word))) return "destructive";
  if (subcommand === "tag" && normalized.includes("-d")) return "destructive";
  if (subcommand === "remote" && normalized.some((word) => ["add", "remove", "set-url", "prune"].includes(word))) {
    return "external-write";
  }
  if (WRITE_GIT_COMMANDS.has(subcommand)) return "workspace-write";
  // Unknown Git operations can change history, remotes, hooks, or remotes.
  return "destructive";
}

/**
 * Classify a Bash request without executing it. Read-only commands are the only
 * commands allowed to bypass approval. Known workspace development commands
 * are allowed in the isolated workspace; external and unknown operations pause
 * for an explicit user decision.
 */
export function classifyShellCommand(command: string): ExecutionPermission {
  // Command substitution can hide another executable inside an otherwise
  // read-only command. Fail closed rather than trying to parse nested shell.
  if (command.includes("$(") || command.includes("`")) return "destructive";
  let permission: ExecutionPermission = "read-only";
  for (const segment of commandSegments(command)) {
    if (hasOutputRedirection(segment)) permission = highest(permission, "workspace-write");
    if (hasUnsafeRedirection(segment)) permission = highest(permission, "destructive");
    const executable = firstWord(segment);
    if (!executable || executable.startsWith("#")) continue;
    if (executable === "cd" && cdEscapesWorkspace(segment)) permission = highest(permission, "destructive");

    if (executable === "git") {
      permission = highest(permission, gitPermission(segment.replace(/^\S+\s*/, "")));
      continue;
    }
    if (READ_ONLY_COMMANDS.has(executable)) {
      if (
        executable === "find" &&
        /(?:^|\s)-(?:delete|exec|execdir|ok|okdir|fprintf|fprint|fprint0)(?:\s|$)/.test(segment)
      ) {
        permission = highest(permission, "destructive");
      }
      if (executable === "rg" && /(?:^|\s)(?:--pre(?:=|\s)|--hostname-bin(?:=|\s))/.test(segment)) {
        permission = highest(permission, "destructive");
      }
      continue;
    }
    if (["bash", "sh", "/bin/bash", "/bin/sh", "eval", "exec", "source", "sudo", "su"].includes(executable)) {
      // Nested shells make static permission analysis unreliable. Require a
      // human decision rather than allowing a model to bypass the classifier.
      if (/(?:--version|-V|--help)\b/.test(segment) && executable !== "eval" && executable !== "exec") continue;
      permission = highest(permission, "destructive");
      continue;
    }
    if (["curl", "wget"].includes(executable)) {
      permission = highest(permission, "external-write");
      continue;
    }
    if (executable === "tsc") {
      if (/(?:--version|-V|--help)\b/.test(segment)) continue;
      permission = highest(permission, "workspace-write");
      continue;
    }
    if (["node", "python", "python3", "npm", "npx", "yarn", "pnpm", "bun", "bunx", "make", "cargo", "go", "pytest", "vite"].includes(executable)) {
      if (/(?:--version|-V|--help)\b/.test(segment)) continue;
      if (
        ["npx", "bunx"].includes(executable) ||
        (["npm", "yarn", "pnpm", "bun"].includes(executable) && /(?:^|\s)(?:install|exec|add|create|dlx|update|upgrade)(?:\s|$)/.test(segment))
      ) {
        permission = highest(permission, "external-write");
        continue;
      }
      // Interpreters, package scripts, build tools, and test runners can execute
      // arbitrary code even when their visible arguments look harmless.
      permission = highest(permission, "destructive");
      continue;
    }
    if (["mkdir", "touch", "cp", "mv", "tee", "patch", "sed", "awk", "tar", "unzip"].includes(executable)) {
      if (
        hasOutsideWorkspaceArgument(segment) ||
        (executable === "tar" && /(?:--checkpoint-action|--use-compress-program|--to-command)(?:\s|=)/.test(segment)) ||
        (executable === "awk" && /system\s*\(/.test(segment)) ||
        (executable === "sed" && /(?:^|;)\s*e(?:\s|;|$)/.test(segment))
      ) {
        permission = highest(permission, "destructive");
      } else {
        permission = highest(permission, executable === "mv" ? "destructive" : "workspace-write");
      }
      continue;
    }
    if (["rm", "rmdir", "shred", "dd", "mkfs", "mount", "umount", "kill", "pkill", "chmod", "chown"].includes(executable)) {
      permission = highest(permission, "destructive");
      continue;
    }
    // Fail closed: an unfamiliar executable is not a read-only operation.
    permission = highest(permission, "destructive");
  }
  return permission;
}

export function shellRequiresApproval(command: string): boolean {
  const permission = classifyShellCommand(command);
  return permission === "external-write" || permission === "destructive";
}

/** Classify strict argv without executing it. Raw arguments are analyzed
 * conservatively so quoted-looking flags cannot hide dangerous options. */
export function classifyArgvCommand(cmd: string, args: readonly string[] = []): ExecutionPermission {
  if (["bash", "sh", "/bin/bash", "/bin/sh"].includes(cmd)) {
    const scriptIndex = args.findIndex((arg) => /^-[a-zA-Z]*c$/.test(arg));
    const script = scriptIndex >= 0 ? args[scriptIndex + 1] : undefined;
    if (script) return classifyShellCommand(script);
  }
  return classifyShellCommand([cmd, ...args].join(" "));
}

export function shellPermissionDescription(command: string): string {
  const permission = classifyShellCommand(command);
  if (permission === "read-only") return "Read-only inspection command";
  if (permission === "workspace-write") return "Workspace modification or development command";
  if (permission === "external-write") return "External GitHub/network write — approval required";
  return "Destructive or unverified command — approval required";
}

/** Do not let a tool call re-inject backend credentials into its environment. */
export function assertSafeCommandEnvironment(env: Record<string, string> | undefined): void {
  if (!env) return;
  for (const [key, value] of Object.entries(env)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || value.includes("\0")) {
      throw new Error("Invalid command environment variable.");
    }
    if (SENSITIVE_ENV_KEY.test(key) || RESERVED_ENV_KEY.test(key)) {
      throw new Error(`Environment variable ${key} is reserved and cannot be set by a tool call.`);
    }
  }
}

const TRUSTED_GIT_ENV_KEYS = new Set([
  "GIT_TERMINAL_PROMPT",
  "GIT_CONFIG_NOSYSTEM",
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_COUNT",
  "GIT_CONFIG_KEY_0",
  "GIT_CONFIG_VALUE_0",
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
]);

/** Validate the narrow, server-only environment used for GitHub authentication. */
export function assertTrustedCommandEnvironment(env: Record<string, string> | undefined): void {
  if (!env) return;
  for (const [key, value] of Object.entries(env)) {
    if (!TRUSTED_GIT_ENV_KEYS.has(key) || typeof value !== "string" || value.includes("\0") || /[\r\n]/.test(value)) {
      throw new Error(`Invalid trusted Git environment variable ${key}.`);
    }
    if (key === "GIT_TERMINAL_PROMPT" && value !== "0") throw new Error("Git terminal prompting is disabled.");
    if (key === "GIT_CONFIG_NOSYSTEM" && value !== "1") throw new Error("Invalid trusted Git config setting.");
    if (key === "GIT_CONFIG_GLOBAL" && value !== "/dev/null") throw new Error("Only the null global Git config is trusted.");
    if (key === "GIT_CONFIG_COUNT" && value !== "1") throw new Error("Only one trusted Git config value is allowed.");
    if (key === "GIT_CONFIG_KEY_0" && value !== "http.https://github.com/.extraheader") {
      throw new Error("Only the fixed GitHub authentication header is trusted.");
    }
    if (key === "GIT_CONFIG_VALUE_0" && !/^AUTHORIZATION: basic [A-Za-z0-9+/=]+$/.test(value)) {
      throw new Error("Invalid trusted GitHub authorization value.");
    }
  }
}

/** Redact common credential shapes before command output reaches a model/UI. */
export function redactSensitiveText(text: string): string {
  return text
    .replace(/\b((?:AUTH_SECRET|DATABASE_URL|GITHUB_TOKEN|VERCEL_TOKEN|SANDBOX_API_SECRET|NVIDIA_API_KEY|OPENROUTER_API_KEY)=)[^\s]+/gi, "$1[redacted]")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]")
    .replace(/\b((?:access_token|refresh_token|client_secret|private_key)=)[^\s&]+/gi, "$1[redacted]");
}
