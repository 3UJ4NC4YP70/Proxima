/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Standalone HTTP server for ProximaLinuxRealShell.
 *
 * Implements the exact protocol expected by Proxima's `RemoteSandboxProvider`
 * (`src/lib/cloud/sandbox/remote.ts`). Deploy this on any Linux host or Docker
 * container, then point Proxima at it with:
 *
 *   SANDBOX_API_URL="https://your-shell-host.example"
 *   SANDBOX_API_SECRET="<strong-random-secret>"
 *
 * Endpoints (all POST endpoints require `Authorization: Bearer <SANDBOX_API_SECRET>`):
 *   GET  /health
 *   POST /api/sandboxes/create
 *   POST /api/execute
 *   POST /api/files/write
 *   POST /api/files/read
 *   POST /api/sandboxes/stop
 *   POST /api/sandboxes/delete
 */
import { spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { buildNamespaceArgs } from "./namespace.mjs";

const PORT = Number(process.env.PORT || process.env.PROXIMA_SHELL_PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const SECRET = (process.env.SANDBOX_API_SECRET || "").trim();
const ROOT_DIR = path.resolve(
  (process.env.PROXIMA_LOCAL_SHELL_ROOT || "").trim() ||
    path.join(os.tmpdir(), "proxima-linux-real-shell"),
);
const WORKSPACE_ROOT = "/workspace";
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 300_000;
const KILL_GRACE_MS = 1_500;
const ALLOW_NETWORK = ["1", "true", "yes", "on"].includes(
  (process.env.PROXIMA_LOCAL_SHELL_NETWORK || process.env.PROXIMA_SHELL_NETWORK || "").trim().toLowerCase(),
);

const WORKSPACE_NAME_RE = /^[a-z][a-z0-9-]{3,47}$/;
const CMD_RE = /^[A-Za-z0-9_./+-]+$/;
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SAFE_HOST_ENV_KEYS = ["PATH", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "USER", "LOGNAME", "TZ"];

if (!SECRET || SECRET.length < 16) {
  console.error(
    "[ProximaLinuxRealShell] Refusing to start: set SANDBOX_API_SECRET (at least 16 characters).",
  );
  process.exit(1);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function isAuthorized(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return false;
  const provided = Buffer.from(header.slice(7).trim(), "utf8");
  const expected = Buffer.from(SECRET, "utf8");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request body too large."), { status: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Invalid JSON body."), { status: 400 });
  }
}

function resolveVirtualPath(input) {
  if (typeof input !== "string" || input.length === 0 || input.length > 512) {
    throw Object.assign(new Error("Invalid workspace path."), { status: 400 });
  }
  if (input.includes("\0") || input.includes("\\") || /[\r\n]/.test(input)) {
    throw Object.assign(new Error("Invalid characters in workspace path."), { status: 400 });
  }
  if (input.split("/").includes("..")) {
    throw Object.assign(new Error("Parent-directory segments are not allowed."), { status: 400 });
  }
  const normalized = path.posix.normalize(
    path.posix.isAbsolute(input) ? input : path.posix.join(WORKSPACE_ROOT, input),
  );
  if (normalized !== WORKSPACE_ROOT && !normalized.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw Object.assign(new Error("Paths must stay inside /workspace."), { status: 400 });
  }
  return normalized;
}

async function realpathClosestExisting(targetPath) {
  let current = path.resolve(targetPath);
  const missing = [];
  for (;;) {
    try {
      const existing = await fs.realpath(current);
      return missing.length ? path.resolve(existing, ...missing.reverse()) : existing;
    } catch (err) {
      if (err && err.code === "ENOENT") {
        const parent = path.dirname(current);
        if (parent === current) throw err;
        missing.push(path.basename(current));
        current = parent;
        continue;
      }
      throw err;
    }
  }
}

function assertInside(root, target) {
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw Object.assign(new Error("Path leaves /workspace."), { status: 400 });
  }
}

async function ensureWorkspace(name) {
  if (typeof name !== "string" || !WORKSPACE_NAME_RE.test(name)) {
    throw Object.assign(new Error("Invalid workspace name."), { status: 400 });
  }
  const sandboxDir = path.resolve(ROOT_DIR, name);
  if (!sandboxDir.startsWith(`${ROOT_DIR}${path.sep}`)) {
    throw Object.assign(new Error("Invalid workspace directory."), { status: 400 });
  }
  const workspaceHostRoot = path.join(sandboxDir, "workspace");
  await fs.mkdir(ROOT_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(workspaceHostRoot, { recursive: true, mode: 0o700 });
  await fs.mkdir(path.join(sandboxDir, "runtime-root"), { recursive: true, mode: 0o700 });
  const [realBase, realWorkspace] = await Promise.all([
    fs.realpath(ROOT_DIR),
    fs.realpath(workspaceHostRoot),
  ]);
  assertInside(realBase, realWorkspace);
  return { sandboxDir, workspaceHostRoot: realWorkspace };
}

function toHostPath(workspaceHostRoot, input) {
  const virtual = resolveVirtualPath(input);
  const rel = virtual === WORKSPACE_ROOT ? "" : virtual.slice(WORKSPACE_ROOT.length + 1);
  const hostPath = rel ? path.resolve(workspaceHostRoot, rel) : workspaceHostRoot;
  assertInside(workspaceHostRoot, hostPath);
  return { virtual, hostPath };
}

function createCollector() {
  const chunks = [];
  let bytes = 0;
  let truncated = false;
  return {
    append(chunk) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (bytes >= MAX_OUTPUT_BYTES) {
        truncated = true;
        return;
      }
      const room = MAX_OUTPUT_BYTES - bytes;
      if (buf.length > room) {
        chunks.push(buf.subarray(0, room));
        bytes += room;
        truncated = true;
      } else {
        chunks.push(buf);
        bytes += buf.length;
      }
    },
    text() {
      return Buffer.concat(chunks).toString("utf8");
    },
    truncated() {
      return truncated;
    },
  };
}

function replaceHost(text, hostRoot) {
  if (!text) return text;
  return text.split(hostRoot).join(WORKSPACE_ROOT);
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

function assertTrustedEnv(env) {
  if (!env) return;
  for (const [key, value] of Object.entries(env)) {
    if (!TRUSTED_GIT_ENV_KEYS.has(key) || typeof value !== "string" || value.includes("\0") || /[\r\n]/.test(value)) {
      throw Object.assign(new Error("Invalid trusted Git environment variable."), { status: 400 });
    }
    if (key === "GIT_TERMINAL_PROMPT" && value !== "0") {
      throw Object.assign(new Error("Git terminal prompting is disabled."), { status: 400 });
    }
    if (key === "GIT_CONFIG_NOSYSTEM" && value !== "1") {
      throw Object.assign(new Error("Invalid trusted Git config setting."), { status: 400 });
    }
    if (key === "GIT_CONFIG_GLOBAL" && value !== "/dev/null") {
      throw Object.assign(new Error("Only the null global Git config is trusted."), { status: 400 });
    }
    if (key === "GIT_CONFIG_COUNT" && value !== "1") {
      throw Object.assign(new Error("Only one trusted Git config value is allowed."), { status: 400 });
    }
    if (key === "GIT_CONFIG_KEY_0" && value !== "http.https://github.com/.extraheader") {
      throw Object.assign(new Error("Only the fixed GitHub authentication header is trusted."), { status: 400 });
    }
    if (key === "GIT_CONFIG_VALUE_0" && !/^AUTHORIZATION: basic [A-Za-z0-9+/=]+$/.test(value)) {
      throw Object.assign(new Error("Invalid trusted GitHub authorization value."), { status: 400 });
    }
  }
}

function buildEnv(virtualCwd, extraEnv, trustedEnv) {
  assertTrustedEnv(trustedEnv);
  const reserved = /^(?:PATH|HOME|PWD|SHELL|USER|LOGNAME|PROXIMA_|LD_|NODE_OPTIONS|BASH_ENV|ENV|PYTHONPATH|PYTHONSTARTUP|GIT_|SSH_|CURL_|NPM_CONFIG_)/i;
  const sensitive = /(?:^|_)(?:AUTH|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE_KEY|ACCESS_KEY|API_KEY|DATABASE_URL)(?:$|_)/i;
  const env = {
    PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    HOME: WORKSPACE_ROOT,
    PWD: virtualCwd,
    SHELL: "/bin/bash",
    TERM: "xterm-256color",
    LANG: process.env.LANG || "C.UTF-8",
    PROXIMA_SHELL: "ProximaLinuxRealShell",
    PROXIMA_WORKSPACE: WORKSPACE_ROOT,
    USER: "root",
    LOGNAME: "root",
  };
  for (const key of SAFE_HOST_ENV_KEYS) {
    if (!["PATH", "USER", "LOGNAME"].includes(key) && process.env[key]) env[key] = process.env[key];
  }
  if (extraEnv && typeof extraEnv === "object" && !Array.isArray(extraEnv)) {
    for (const [key, value] of Object.entries(extraEnv)) {
      if (!ENV_KEY_RE.test(key) || typeof value !== "string" || value.includes("\0") || reserved.test(key) || sensitive.test(key)) {
        throw Object.assign(new Error("Invalid or reserved environment variable."), { status: 400 });
      }
      env[key] = value;
    }
  }
  if (trustedEnv) {
    for (const [key, value] of Object.entries(trustedEnv)) env[key] = value;
  }
  return env;
}

function killGroup(child, signal) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {}
  }
}

async function execute(body) {
  const { sandboxDir, workspaceHostRoot } = await ensureWorkspace(body.workspace);
  const cmd = String(body.cmd || "");
  if (!CMD_RE.test(cmd)) throw Object.assign(new Error("Invalid command name."), { status: 400 });
  const args = Array.isArray(body.args) ? body.args.map(String) : [];
  if (args.length > 64) throw Object.assign(new Error("Too many command arguments."), { status: 400 });
  const { virtual: virtualCwd, hostPath: hostCwd } = toHostPath(
    workspaceHostRoot,
    body.cwd || WORKSPACE_ROOT,
  );
  const realCwd = await realpathClosestExisting(hostCwd);
  assertInside(workspaceHostRoot, realCwd);
  await fs.mkdir(realCwd, { recursive: true, mode: 0o700 });

  const timeoutMs = Math.max(
    1_000,
    Math.min(Number(body.timeoutMs) || DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS),
  );
  const namespaceArgs = buildNamespaceArgs({
    root: path.join(sandboxDir, "runtime-root"),
    workspace: workspaceHostRoot,
    cwd: virtualCwd,
    cmd,
    args,
    allowNetwork: ALLOW_NETWORK,
  });
  const env = buildEnv(virtualCwd, body.env, body.trustedEnv);
  const stdout = createCollector();
  const stderr = createCollector();
  const started = Date.now();
  let timedOut = false;
  let settled = false;
  const nullHandle = await fs.open("/dev/null", "r+");

  return new Promise((resolve, reject) => {
    const child = (() => {
      try {
        return spawn("unshare", namespaceArgs, {
          cwd: realCwd,
          env,
          stdio: [nullHandle.fd, "pipe", "pipe"],
          detached: process.platform !== "win32",
        });
      } finally {
        void nullHandle.close();
      }
    })();

    let killTimer;
    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      killGroup(child, "SIGTERM");
      killTimer = setTimeout(() => {
        if (!settled) killGroup(child, "SIGKILL");
      }, KILL_GRACE_MS);
    }, timeoutMs);

    const finish = () => {
      clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
    };

    child.stdout?.on("data", (chunk) => stdout.append(chunk));
    child.stderr?.on("data", (chunk) => stderr.append(chunk));
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      finish();
      if (err && err.code === "ENOENT") {
        resolve({
          cmd,
          args,
          cwd: virtualCwd,
          exitCode: 127,
          stdout: "",
          stderr: `${cmd}: command not found\n`,
          durationMs: Math.max(1, Date.now() - started),
          timedOut: false,
          truncated: false,
        });
        return;
      }
      reject(err);
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      finish();
      resolve({
        cmd,
        args,
        cwd: virtualCwd,
        exitCode: typeof code === "number" ? code : signal === "SIGKILL" ? 137 : 143,
        stdout: replaceHost(stdout.text(), workspaceHostRoot),
        stderr: replaceHost(stderr.text(), workspaceHostRoot),
        durationMs: Math.max(1, Date.now() - started),
        timedOut,
        truncated: stdout.truncated() || stderr.truncated(),
      });
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, shell: "ProximaLinuxRealShell" });
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 404, { error: { message: "Not found." } });
    return;
  }
  if (!isAuthorized(req)) {
    sendJson(res, 401, { error: { message: "Unauthorized." } });
    return;
  }

  try {
    const body = await readJsonBody(req);
    switch (url.pathname) {
      case "/api/sandboxes/create": {
        await ensureWorkspace(body.workspace);
        sendJson(res, 200, { ok: true, workspace: body.workspace });
        return;
      }
      case "/api/execute": {
        const result = await execute(body);
        sendJson(res, 200, { result });
        return;
      }
      case "/api/files/write": {
        const { workspaceHostRoot } = await ensureWorkspace(body.workspace);
        const { virtual, hostPath } = toHostPath(workspaceHostRoot, body.path);
        if (virtual === WORKSPACE_ROOT) throw Object.assign(new Error("Cannot write /workspace itself."), { status: 400 });
        const bytes = Buffer.from(String(body.content ?? ""), "utf8");
        if (bytes.length > MAX_FILE_BYTES) throw Object.assign(new Error("File exceeds 1 MiB limit."), { status: 413 });
        const parent = await realpathClosestExisting(path.dirname(hostPath));
        assertInside(workspaceHostRoot, parent);
        await fs.mkdir(parent, { recursive: true, mode: 0o700 });
        const verifiedParent = await fs.realpath(parent);
        assertInside(workspaceHostRoot, verifiedParent);
        const target = path.join(verifiedParent, path.basename(hostPath));
        const temp = path.join(verifiedParent, `.proxima-${randomUUID()}.tmp`);
        try {
          await fs.writeFile(temp, bytes, { mode: 0o600 });
          await fs.rename(temp, target);
        } catch (err) {
          await fs.rm(temp, { force: true }).catch(() => undefined);
          throw err;
        }
        sendJson(res, 200, { ok: true });
        return;
      }
      case "/api/files/read": {
        const { workspaceHostRoot } = await ensureWorkspace(body.workspace);
        const { hostPath } = toHostPath(workspaceHostRoot, body.path);
        const real = await fs.realpath(hostPath).catch((err) => {
          if (err && err.code === "ENOENT") return null;
          throw err;
        });
        if (!real) {
          sendJson(res, 200, { content: null });
          return;
        }
        assertInside(workspaceHostRoot, real);
        const stat = await fs.lstat(real);
        if (!stat.isFile()) throw Object.assign(new Error("Path is not a regular file."), { status: 400 });
        if (stat.size > MAX_FILE_BYTES) throw Object.assign(new Error("File exceeds 1 MiB limit."), { status: 413 });
        const content = await fs.readFile(real);
        sendJson(res, 200, { content: content.toString("base64") });
        return;
      }
      case "/api/sandboxes/stop": {
        sendJson(res, 200, { result: {} });
        return;
      }
      case "/api/sandboxes/delete": {
        const { sandboxDir } = await ensureWorkspace(body.workspace);
        await fs.rm(sandboxDir, { recursive: true, force: true });
        sendJson(res, 200, { ok: true });
        return;
      }
      default:
        sendJson(res, 404, { error: { message: "Not found." } });
    }
  } catch (err) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Shell operation failed.";
    sendJson(res, status, { error: { message } });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[ProximaLinuxRealShell] Listening on http://${HOST}:${PORT} (root: ${ROOT_DIR})`);
});
