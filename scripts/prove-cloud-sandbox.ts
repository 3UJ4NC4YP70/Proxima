/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { config } from "dotenv";

// Match Next.js local environment loading. Load provider modules only after
// dotenv has populated process.env; static ESM imports are initialized first.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main(): Promise<void> {
  const [{ proveConfiguredSandbox }, { SandboxConfigurationError, SandboxNotConfiguredError }] =
    await Promise.all([
      import("../src/lib/cloud/sandbox/proof"),
      import("../src/lib/cloud/sandbox/config"),
    ]);

  try {
    const proof = await proveConfiguredSandbox();
    process.stdout.write(`CLOUD_SANDBOX_PROOF=${JSON.stringify(proof)}\n`);
  } catch (error: unknown) {
    if (error instanceof SandboxNotConfiguredError) {
      console.error("CLOUD_SANDBOX_PROOF_NOT_CONFIGURED:", error.message);
    } else if (error instanceof SandboxConfigurationError) {
      console.error("CLOUD_SANDBOX_PROOF_MISCONFIGURED:", error.message);
    } else {
      console.error("CLOUD_SANDBOX_PROOF_FAILED:", error);
    }
    process.exitCode = 1;
  }
}

main();
