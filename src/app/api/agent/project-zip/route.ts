/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { SandboxConfigurationError } from "@/lib/cloud/sandbox/config";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import { getPersistentUserWorkspace } from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { parseProjectZip, ProjectZipError } from "@/lib/project-zip/parse";
import { PROJECT_ZIP_LIMITS } from "@/lib/project-zip/limits";
import { projectZipUploadSchema } from "@/lib/validation";

/**
 * /api/agent/project-zip — a project .zip for Agent mode.
 *
 *   POST { name, dataBase64 } → unzips the archive and syncs its readable
 *     text files into the person's persistent agent workspace (/workspace),
 *     where the agent's filesystem tools (list_directory, read_file,
 *     search_files, write_file…) can explore and edit them.
 *   GET → the workspace's current text files, so the browser can download
 *     them back as an updated .zip after the agent edits them.
 *
 * Signed-in only. Everything is capped by PROJECT_ZIP_LIMITS; binaries,
 * dependencies and unsafe paths inside the zip are skipped, never executed.
 */
export const maxDuration = 120;

const WORKSPACE_UNAVAILABLE =
  "Your agent workspace isn't available right now. Sign in and try again, or ask in a normal chat instead.";

function workspaceUnavailable(error: unknown): ApiError {
  if (error instanceof SandboxConfigurationError) {
    return new ApiError(503, "workspace_unavailable", WORKSPACE_UNAVAILABLE);
  }
  return new ApiError(503, "workspace_unavailable", WORKSPACE_UNAVAILABLE);
}

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`api:user:${userId}`, RATE_LIMITS.api);

  const input = projectZipUploadSchema.parse(
    await readJson(request, PROJECT_ZIP_LIMITS.dataBase64Max + 4096),
  );
  const bytes = Buffer.from(input.dataBase64, "base64");
  if (bytes.length > PROJECT_ZIP_LIMITS.maxZipBytes) throw apiErrors.tooLarge();

  let parsed;
  try {
    parsed = parseProjectZip(bytes);
  } catch (error) {
    if (error instanceof ProjectZipError) throw apiErrors.badRequest(error.message);
    throw error;
  }
  if (parsed.files.length === 0) {
    throw apiErrors.badRequest(
      "No readable text files inside that zip. The agent workspace holds text/code files — binaries and folders like node_modules are skipped.",
    );
  }

  let workspace;
  try {
    workspace = await getPersistentUserWorkspace(userId, request.signal);
  } catch (error) {
    throw workspaceUnavailable(error);
  }
  try {
    for (const file of parsed.files) {
      await workspace.writeFile(resolveWorkspacePath(file.path), file.content, request.signal);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw workspaceUnavailable(error);
  }

  return json(
    {
      name: input.name,
      fileCount: parsed.files.length,
      skippedCount: parsed.skipped.length,
      skipped: parsed.skipped.slice(0, 8),
    },
    { status: 201 },
  );
});

const utf8Strict = new TextDecoder("utf-8", { fatal: true });

export const GET = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`api:user:${userId}`, RATE_LIMITS.api);

  let workspace;
  try {
    workspace = await getPersistentUserWorkspace(userId, request.signal);
  } catch (error) {
    throw workspaceUnavailable(error);
  }

  let listing;
  try {
    listing = await workspace.runCommand({
      cmd: "find",
      args: [
        ".",
        "-type",
        "f",
        "-not",
        "-path",
        "./.git/*",
        "-not",
        "-path",
        "./node_modules/*",
        "-not",
        "-name",
        ".proxima-*",
        "-not",
        "-name",
        ".DS_Store",
        "-not",
        "-name",
        "Thumbs.db",
      ],
      cwd: WORKSPACE_ROOT,
      timeoutMs: 30_000,
      signal: request.signal,
    });
  } catch (error) {
    throw workspaceUnavailable(error);
  }
  if (listing.timedOut || listing.exitCode !== 0) throw workspaceUnavailable(new Error("list failed"));

  const lines = listing.stdout.split("\n").filter(Boolean);
  if (listing.truncated) lines.pop(); // last line may be cut mid-path
  const relativePaths = [
    ...new Set(
      lines
        .map((line) => (line.startsWith("./") ? line.slice(2) : line))
        .filter((line) => line && !line.startsWith("/") && !line.includes("\0")),
    ),
  ].slice(0, PROJECT_ZIP_LIMITS.maxFiles);

  const files: { path: string; content: string }[] = [];
  let skipped = 0;
  let totalBytes = 0;
  for (const relativePath of relativePaths) {
    let resolved: string;
    try {
      resolved = resolveWorkspacePath(relativePath);
    } catch {
      skipped++;
      continue;
    }
    let bytes: Buffer | null;
    try {
      bytes = await workspace.readFile(resolved, request.signal);
    } catch {
      skipped++;
      continue;
    }
    if (!bytes || bytes.length > PROJECT_ZIP_LIMITS.maxFileBytes) {
      skipped++;
      continue;
    }
    if (totalBytes + bytes.length > PROJECT_ZIP_LIMITS.maxTotalBytes) {
      skipped++;
      continue;
    }
    if (bytes.subarray(0, 8192).includes(0)) {
      skipped++;
      continue;
    }
    try {
      files.push({ path: relativePath, content: utf8Strict.decode(bytes) });
      totalBytes += bytes.length;
    } catch {
      skipped++;
    }
  }

  return json({ files, skippedCount: skipped });
});
