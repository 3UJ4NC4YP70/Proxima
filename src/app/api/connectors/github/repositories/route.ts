/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { json, withApi } from "@/lib/api/http";
import { requireApiUserId } from "@/lib/auth/api";
import { listGithubRepositoriesForUser } from "@/lib/connectors/github";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

/** List repositories visible to the connected GitHub user (up to 300). */
export const GET = withApi(async () => {
  const userId = await requireApiUserId();
  await enforceRateLimit(`github-repositories:${userId}`, RATE_LIMITS.api);
  return json({ repositories: await listGithubRepositoriesForUser(userId) });
});
