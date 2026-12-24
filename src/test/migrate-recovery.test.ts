import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  failedMigrationFromOutput,
  isTombstoneMigration,
  localMigrationNames,
} from "../../scripts/migrate-recovery.mjs";

const P3009 = `Error: P3009

migrate found failed migrations in the target database, new migrations will not be applied. Read more about how to resolve migration issues in a production database: https://pris.ly/d/migrate-resolve

The \`20261224000000_terms_accepted\` migration started at 2026-12-24 16:54:40.753966 UTC failed`;

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function withFakePrisma(script: string, p3009Output: string) {
  const dir = mkdtempSync(join(tmpdir(), "proxima-migrate-"));
  tempDirs.push(dir);
  const npx = join(dir, "npx");
  const err = join(dir, "p3009.txt");
  writeFileSync(err, p3009Output);
  writeFileSync(npx, script.replace("__P3009_FILE__", err), { mode: 0o755 });
  chmodSync(npx, 0o755);
  return { dir, log: join(dir, "calls.log") };
}

function runDeploy(dir: string, log: string) {
  return execFileSync("node", [resolve("scripts/migrate-deploy.mjs")], {
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      DIRECT_URL: "postgresql://user:pass@localhost:5432/db",
      LOG: log,
    },
    encoding: "utf8",
    stdio: "pipe",
  });
}

describe("migrate-deploy P3009 recovery", () => {
  it("extracts the failed migration name from Prisma P3009 output", () => {
    expect(failedMigrationFromOutput(P3009)).toBe("20261224000000_terms_accepted");
    expect(failedMigrationFromOutput("Error: P1001 Can't reach database server")).toBeNull();
    expect(failedMigrationFromOutput("")).toBeNull();
  });

  it("auto-resolves only explicit no-SQL tombstone migrations", () => {
    const local = localMigrationNames();
    expect(isTombstoneMigration("20261224000000_terms_accepted", local)).toBe(true);
    expect(isTombstoneMigration("20261224160000_signup_terms", local)).toBe(false);
    expect(isTombstoneMigration("20261224999999_does_not_exist", local)).toBe(false);
    expect(isTombstoneMigration(null, local)).toBe(false);
    expect(isTombstoneMigration("../etc/passwd", local)).toBe(false);
  });

  it("resolves a tombstoned failed migration and retries once", () => {
    const { dir, log } = withFakePrisma(
      `#!/bin/sh
echo "$*" >> "$LOG"
case "$*" in
  "prisma migrate deploy")
    if grep -q "migrate resolve" "$LOG"; then echo "up to date"; exit 0; fi
    cat "__P3009_FILE__" >&2
    exit 1
    ;;
  "prisma migrate resolve --applied 20261224000000_terms_accepted") exit 0 ;;
  *) exit 1 ;;
esac
`,
      P3009,
    );
    const out = runDeploy(dir, log);
    expect(out).toContain("Resolving tombstoned failed migration `20261224000000_terms_accepted`");
    expect(out).toContain("Migrations applied — database is up to date");
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual([
      "prisma migrate deploy",
      "prisma migrate resolve --applied 20261224000000_terms_accepted",
      "prisma migrate deploy",
    ]);
  });

  it("does not auto-resolve a failed migration containing real SQL", () => {
    const { dir, log } = withFakePrisma(
      `#!/bin/sh
echo "$*" >> "$LOG"
cat "__P3009_FILE__" >&2
exit 1
`,
      "Error: P3009\n\nThe `20261224160000_signup_terms` migration started at 2026-12-24 16:54:40 UTC failed",
    );
    expect(() => runDeploy(dir, log)).toThrow();
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual(["prisma migrate deploy"]);
  });
});
