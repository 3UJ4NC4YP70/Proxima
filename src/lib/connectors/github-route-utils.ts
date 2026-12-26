import "server-only";

import { safeCallbackUrl } from "@/lib/auth/redirect";

const DEFAULT_RETURN_TO = "/settings#settings-connectors";

/** Only return to the chat or Settings, never to an arbitrary/external URL. */
export function getConnectorReturnTo(value: unknown): string {
  const candidate = safeCallbackUrl(value, DEFAULT_RETURN_TO);
  try {
    const url = new URL(candidate, "http://proxima.local");
    const allowed =
      url.pathname === "/settings" ||
      url.pathname.startsWith("/settings/") ||
      url.pathname === "/app" ||
      url.pathname.startsWith("/app/");
    if (!allowed) return DEFAULT_RETURN_TO;
    // A previous connector error should not survive a new connection attempt.
    url.searchParams.delete("connectorError");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_RETURN_TO;
  }
}

/** Add a non-sensitive connector error to a same-site return URL. */
export function withConnectorError(returnTo: string, code: string): string {
  const url = new URL(getConnectorReturnTo(returnTo), "http://proxima.local");
  url.searchParams.set("connectorError", code);
  return `${url.pathname}${url.search}${url.hash}`;
}
