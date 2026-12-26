/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { issueWorkspaceApproval } from "@/lib/cloud/sandbox/approval";

const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_target, property) => Reflect.get(state.db as object, property) }),
}));

import {
  createDevWorkspace,
  deleteDevWorkspace,
  executeDevWorkspaceCommand,
  getDevWorkspace,
  listDevWorkspaces,
  listWorkspaceAudit,
  openDevWorkspace,
} from "@/lib/workspaces/manager";

let tdb: TestDb;
let rootDir: string;
const ownerA = "workspace-owner-a";
const ownerB = "workspace-owner-b";

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "proxima-workspaces-test-"));
  vi.stubEnv("AUTH_SECRET", "workspace-test-signing-secret-that-is-not-a-production-secret");
  vi.stubEnv("PROXIMA_LOCAL_SHELL", "true");
  vi.stubEnv("PROXIMA_LOCAL_SHELL_ROOT", rootDir);
  await tdb.prisma.user.createMany({
    data: [
      { id: ownerA, email: `${ownerA}@example.test` },
      { id: ownerB, email: `${ownerB}@example.test` },
    ],
  });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await tdb?.close();
  if (rootDir) await fs.rm(rootDir, { recursive: true, force: true }).catch(() => undefined);
});

describe("persistent development workspaces", () => {
  it("persists real files and command results while enforcing ownership", async () => {
    const created = await createDevWorkspace(ownerA, { projectName: "Integration workspace" });
    expect(created.status).toBe("active");
    expect(created).not.toHaveProperty("providerName");
    expect((await listDevWorkspaces(ownerA)).map((item) => item.id)).toContain(created.id);

    const first = await executeDevWorkspaceCommand(ownerA, created.id, {
      command: "printf 'persisted-file' > note.txt; printf 'real-stdout'; printf 'real-stderr' >&2; exit 7",
    });
    expect(first.result).toMatchObject({ exitCode: 7, stdout: "real-stdout", stderr: "real-stderr" });

    const reopened = await openDevWorkspace(ownerA, created.id);
    expect(reopened.workspace.id).toBe(created.id);
    const second = await executeDevWorkspaceCommand(ownerA, created.id, { command: "cat note.txt" });
    expect(second.result).toMatchObject({ exitCode: 0, stdout: "persisted-file" });

    const audit = await listWorkspaceAudit(ownerA, created.id);
    expect(audit.length).toBeGreaterThanOrEqual(3);
    expect(audit.map((event) => (event as { action: string }).action)).toContain("command_executed");

    await expect(getDevWorkspace(ownerB, created.id)).rejects.toMatchObject({ status: 404 });
    await expect(
      executeDevWorkspaceCommand(ownerB, created.id, { command: "printf should-not-run" }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(deleteDevWorkspace(ownerA, created.id, "")).rejects.toMatchObject({ status: 403 });
    const workspaceApproval = issueWorkspaceApproval(ownerA, created.id).token;
    await deleteDevWorkspace(ownerA, created.id, workspaceApproval);
    await expect(getDevWorkspace(ownerA, created.id)).rejects.toMatchObject({ status: 404 });
  });
});
