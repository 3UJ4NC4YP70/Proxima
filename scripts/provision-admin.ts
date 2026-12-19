/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * One-time (repeatable) provisioning of the PROXIMA administrator account.
 *
 *   npm run admin:provision                      → prompts for a password
 *   npm run admin:provision -- --generate        → generates a strong one, prints it once
 *   npm run admin:provision -- --password=...    → reads it from the flag (least safe;
 *                                                  prefer the prompt or ADMIN_INITIAL_PASSWORD)
 *
 * What it does — all server-side, nothing in the browser:
 *   1. finds the designated admin address (src/lib/admin/config.ts),
 *   2. creates the account (or updates the existing one) with role=ADMIN,
 *   3. stores only a scrypt hash of the password (never plaintext).
 *
 * It never prints an existing password, never assigns ADMIN to any other
 * address, and never signs anyone in. Requires DATABASE_URL (see
 * docs/ACCOUNTS.md) — run it from the project root.
 */
import { createInterface } from "node:readline/promises";
import { config } from "dotenv";
import { ADMIN_EMAIL, isAdminEmail } from "../src/lib/admin/config";
import { hashPassword, validateAdminPassword } from "../src/lib/admin/password";

// Match Next.js local environment loading so `vercel env pull` is sufficient.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

function generatePassword(): string {
  // 20 chars from a wide alphabet ≈ 118 bits — comfortably above the bar.
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_=+";
  const bytes = new Uint32Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => alphabet[n % alphabet.length]).join("");
}

async function readPassword(args: string[]): Promise<string> {
  const flag = args.find((a) => a.startsWith("--password="));
  if (flag) return flag.slice("--password=".length);

  if (process.env.ADMIN_INITIAL_PASSWORD) return process.env.ADMIN_INITIAL_PASSWORD;

  if (args.includes("--generate")) return generatePassword();

  if (!process.stdin.isTTY) {
    throw new Error(
      "No TTY to prompt. Pass --password=…, set ADMIN_INITIAL_PASSWORD, or use --generate.",
    );
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  try {
    const answer = await rl.question(`Password for ${ADMIN_EMAIL} (min 12 chars): `);
    const confirm = await rl.question("Repeat password: ");
    if (answer !== confirm) throw new Error("Passwords did not match.");
    return answer;
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  if (!isAdminEmail(ADMIN_EMAIL)) {
    // Guards against a copy-paste edit of config.ts pointing somewhere else.
    throw new Error(`ADMIN_EMAIL (${ADMIN_EMAIL}) is not the designated administrator address.`);
  }
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not set. Copy the pooled connection string from Neon into .env.local (see docs/ACCOUNTS.md).",
    );
  }

  const password = await readPassword(process.argv.slice(2));
  const weakReason = validateAdminPassword(password);
  if (weakReason) throw new Error(weakReason);

  const passwordHash = await hashPassword(password);

  // Import lazily so env checks above run with readable errors first.
  const { db } = await import("../src/lib/db");
  const existing = await db.user.findUnique({
    where: { email: ADMIN_EMAIL },
    select: { id: true, role: true },
  });

  if (existing) {
    await db.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", passwordHash },
    });
    process.stdout.write(
      `Updated existing account ${ADMIN_EMAIL} → role ADMIN, password rotated.\n` +
        `Sign in at /admin/login\n`,
    );
  } else {
    await db.user.create({
      data: { email: ADMIN_EMAIL, name: "Administrator", role: "ADMIN", passwordHash },
    });
    process.stdout.write(
      `Created administrator ${ADMIN_EMAIL} (role ADMIN).\nSign in at /admin/login\n`,
    );
  }

  if (process.argv.includes("--generate")) {
    process.stdout.write(`Generated password (shown once, store it now): ${password}\n`);
  }
}

main().catch((error: unknown) => {
  console.error(`ADMIN_PROVISION_FAILED: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
