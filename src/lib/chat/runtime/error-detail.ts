/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { AiProviderError, type AiErrorCode } from "@/lib/ai/types";

/**
 * Public error detail for provider failures, extracted from the chat
 * route's error path.
 *
 * A provider-authored reason (e.g. "model not found") is bounded to 200
 * chars and scrubbed of anything credential-shaped — URL userinfo,
 * GitHub token prefixes, bearer/basic auth schemes — before it can
 * reach the SSE payload or the user. Only failures whose cause is
 * actionable for the user (bad upstream response, repository/sandbox
 * problems) expose the detail at all; the rest stay behind the generic
 * friendly message. Prompts and responses are never involved here.
 */

const DETAIL_CODES: ReadonlySet<AiErrorCode> = new Set([
  "bad_response",
  "repository_failed",
  "sandbox_failed",
  "sandbox_not_configured",
]);

export function toPublicErrorDetail(error: unknown): string | undefined {
  if (!(error instanceof AiProviderError) || !error.message) return undefined;
  return error.message
    .slice(0, 200)
    .replace(/https?:\/\/[^\s/:@]+:[^\s/@]+@/gi, "https://[redacted]@")
    .replace(/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]+\b/g, "[redacted]")
    .replace(/\b(?:basic|bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "[redacted]");
}

export function shouldShowErrorDetail(
  code: AiErrorCode,
  detail: string | undefined,
): boolean {
  return DETAIL_CODES.has(code) && Boolean(detail) && (detail as string).length <= 200;
}
