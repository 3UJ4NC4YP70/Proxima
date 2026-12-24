/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Guarded helpers for recovering from Prisma P3009 (a failed migration row in
 * `_prisma_migrations` that blocks `prisma migrate deploy`).
 *
 * Only orphaned failures — migration names with no matching folder in
 * `prisma/migrations` — are eligible for automatic resolution. A real migration
 * from this repository that failed must be inspected and resolved by hand.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

export function localMigrationNames() {
  const migrationsDir = resolve(process.cwd(), "prisma/migrations");
  return new Set(
    readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );
}

/** Extract the migration name Prisma reports in its P3009 error. */
export function failedMigrationFromOutput(output) {
  const match = /The `([^`]+)` migration started at [^\n]* failed/.exec(output || "");
  return match ? match[1] : null;
}

/** Never auto-resolve a migration that this repository still owns. */
export function isOrphanedFailedMigration(name, localNames = localMigrationNames()) {
  return Boolean(name) && !localNames.has(name);
}
