/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { json, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { disconnectGithubConnection, getGithubConnectorStatus } from "@/lib/connectors/github";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

/** Browser-safe GitHub connector status. Never returns an access token. */
export const GET = withApi(async () => {
  const userId = await requireApiUserId();
  return json({ connector: await getGithubConnectorStatus(userId) });
});

/** Remove Proxima's stored GitHub credentials for the signed-in user. */
export const DELETE = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`api:user:${userId}`, RATE_LIMITS.api);
  await disconnectGithubConnection(userId);
  return json({ connected: false });
});
