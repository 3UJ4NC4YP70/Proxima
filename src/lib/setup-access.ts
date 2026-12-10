/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { getApiUserId } from "@/lib/auth/api";
import { ApiError } from "@/lib/api/http";
import { cleanEnvValue } from "@/lib/env-clean";

const MIN_SETUP_TOKEN_LENGTH = 32;

function fingerprint(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function requestSetupToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) return bearer;
  return request.headers.get("x-setup-token")?.trim() || null;
}

function hasValidSetupToken(request: Request): boolean {
  const expected = cleanEnvValue(process.env.SETUP_CHECK_TOKEN, "SETUP_CHECK_TOKEN");
  const provided = requestSetupToken(request);
  if (!expected || expected.length < MIN_SETUP_TOKEN_LENGTH || !provided) return false;

  // Hash first so timingSafeEqual always compares equal-length values.
  return timingSafeEqual(fingerprint(expected), fingerprint(provided));
}

/**
 * Setup diagnostics expose configuration details and make outbound requests.
 * Allow a signed-in user, or a dedicated token when authentication itself is
 * broken. Auth failures deliberately fall through to 401 instead of becoming
 * a 500, so the token-based recovery path remains usable.
 */
export async function assertSetupAccess(request: Request): Promise<void> {
  if (hasValidSetupToken(request)) return;

  try {
    if (await getApiUserId()) return;
  } catch {
    // A broken auth setup must not block token-based recovery.
  }

  throw new ApiError(
    401,
    "unauthorized",
    "Setup diagnostics require a signed-in account or a valid setup token.",
  );
}
