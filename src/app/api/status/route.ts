/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { getAiProvider } from "@/lib/ai";
import type { ProviderHealth } from "@/lib/ai/types";
import { json, withApi } from "@/lib/api/http";
import { hashedClientId } from "@/lib/api/security";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { assertSetupAccess } from "@/lib/setup-access";
import { runSetupCheck } from "@/lib/setup-check";
import { site } from "@/lib/site";

/**
 * GET /api/status — real "ENGINE ONLINE" indicator + latency (the original
 * file showed a fake "42ms"). Calling it also WAKES the Render server early,
 * so your first message is faster. The app calls it when /app opens.
 *
 *   { ai: { status: "online" | "waking" | "offline", latencyMs }, version }
 *
 * GET /api/status?setup=1 — sign-in doctor: checks the login keys and the
 * database, and says what to fix (never shows a key). Requires a signed-in
 * session or SETUP_CHECK_TOKEN bearer token. See src/lib/setup-check.ts.
 */
const PING_TIMEOUT_MS = 3_500;

export const GET = withApi(async (request: Request) => {
  const url = new URL(request.url);

  if (url.searchParams.get("setup") === "1") {
    await assertSetupAccess(request);
    await enforceRateLimit(
      `setup:${hashedClientId(request)}`,
      RATE_LIMITS.setup,
      "Too many setup checks. Please wait a few minutes and try again.",
      { failOpen: true },
    );
    const setup = await runSetupCheck(url.origin);
    return json({ setup });
  }

  await enforceRateLimit(`status:${hashedClientId(request)}`, RATE_LIMITS.status, undefined, {
    failOpen: true,
  });

  const provider = getAiProvider();

  let status: "online" | "waking" | "offline" = "online";
  let latencyMs: number | null = null;

  if (provider.ping) {
    try {
      latencyMs = await provider.ping(AbortSignal.timeout(PING_TIMEOUT_MS));
    } catch (error) {
      // Timed out = Render is still starting up. Anything else = unreachable.
      status = (error as { code?: string }).code === "timeout" ? "waking" : "offline";
    }
  }

  // Coarse resilience signal: whether the coding provider's fallback circuit
  // is currently open (primary cooling down). Omitted when the active
  // provider chain tracks no circuit state.
  const codingHealth = getAiProvider("coding").health?.();
  const circuit = codingHealth?.state;

  // Cumulative provider counters are operator diagnostics, not part of the
  // public ping: only an admin session receives them. The guard import is
  // lazy and cookie-gated so anonymous pings never load auth/DB code paths.
  let counters: ProviderHealth["counters"];
  if ((request.headers.get("cookie") ?? "").includes("authjs.session-token")) {
    try {
      const { getAdminIdentity } = await import("@/lib/admin/guard");
      if (await getAdminIdentity()) counters = codingHealth?.counters;
    } catch {
      // Diagnostics must never break the wake-up ping.
    }
  }

  return json({
    ai: {
      status,
      latencyMs,
      provider: provider.id,
      ...(circuit ? { circuit } : {}),
      ...(counters ? { counters } : {}),
    },
    version: site.version,
  });
});
