/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Guarded helpers for recovering from Prisma P3009 (a failed migration row in
 * `_prisma_migrations` that blocks `prisma migrate deploy`).
 *
 * Prisma's `migrate resolve` requires a matching folder in `prisma/migrations`.
 * Auto-resolution is therefore allowed only for an explicit *tombstone*: a
 * migration whose `migration.sql` contains no executable SQL (comments only).
 * Failed migrations that contain real SQL must be inspected and resolved by
 * hand.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function migrationsDir() {
  return resolve(process.cwd(), "prisma/migrations");
}

export function localMigrationNames() {
  return new Set(
    readdirSync(migrationsDir(), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );
}

/** Extract the migration name Prisma reports in its P3009 error. */
export function failedMigrationFromOutput(output) {
  const match = /The `([^`]+)` migration started at [^\n]* failed/.exec(output || "");
  return match ? match[1] : null;
}

/** True only when the named migration exists locally and has no SQL to apply. */
export function isTombstoneMigration(name, localNames = localMigrationNames()) {
  if (!name || !localNames.has(name) || !/^[a-zA-Z0-9_.-]+$/.test(name)) return false;
  let sql = "";
  try {
    sql = readFileSync(resolve(migrationsDir(), name, "migration.sql"), "utf8");
  } catch {
    return false;
  }
  // Remove line and block comments; any remaining non-whitespace is real SQL.
  const stripped = sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "").trim();
  return stripped === "";
}
