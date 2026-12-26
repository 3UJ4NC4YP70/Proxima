// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { githubGitEnvironment, redactGithubSecrets } from "./github-workspace";

describe("GitHub workspace credential handling", () => {
  it("uses Git config environment instead of putting the token in a URL", () => {
    const env = githubGitEnvironment("secret-token");
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
    expect(env.GIT_CONFIG_VALUE_0).not.toContain("secret-token");
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
  });

  it("redacts raw and basic-auth credential forms from output and errors", () => {
    const token = "secret-token";
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    const output = `token=${token} auth=${basic} encoded=${encodeURIComponent(token)}`;
    const redacted = redactGithubSecrets(output, token);
    expect(redacted).not.toContain(token);
    expect(redacted).not.toContain(basic);
    expect(redacted).not.toContain(encodeURIComponent(token));
    expect(redacted).toContain("[redacted]");
  });
});
