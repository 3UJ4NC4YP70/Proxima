/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { config } from "dotenv";

import { SandboxConfigurationError, SandboxNotConfiguredError } from "../src/lib/cloud/sandbox/config";
import { proveConfiguredSandbox } from "../src/lib/cloud/sandbox/proof";

// Match Next.js local environment loading so `vercel env pull` is sufficient.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main(): Promise<void> {
  const proof = await proveConfiguredSandbox();
  process.stdout.write(`CLOUD_SANDBOX_PROOF=${JSON.stringify(proof)}\n`);
}

main().catch((error: unknown) => {
  if (error instanceof SandboxNotConfiguredError) {
    console.error("CLOUD_SANDBOX_PROOF_NOT_CONFIGURED:", error.message);
  } else if (error instanceof SandboxConfigurationError) {
    console.error("CLOUD_SANDBOX_PROOF_MISCONFIGURED:", error.message);
  } else {
    console.error("CLOUD_SANDBOX_PROOF_FAILED:", error);
  }
  process.exitCode = 1;
});
