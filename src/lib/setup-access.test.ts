/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/api", () => ({ getApiUserId }));

const { assertSetupAccess } = await import("./setup-access");

const TOKEN = "setup-token-".padEnd(48, "x");

function request(headers: Record<string, string> = {}, url = "https://proxima.test/api/status?setup=1") {
  return new Request(url, { headers });
}

beforeEach(() => {
  getApiUserId.mockReset();
  getApiUserId.mockResolvedValue(null);
  vi.stubEnv("SETUP_CHECK_TOKEN", TOKEN);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("assertSetupAccess", () => {
  it("accepts a valid bearer token without consulting authentication", async () => {
    await expect(assertSetupAccess(request({ authorization: `Bearer ${TOKEN}` }))).resolves.toBeUndefined();
    expect(getApiUserId).not.toHaveBeenCalled();
  });

  it("accepts the dedicated header for recovery tooling", async () => {
    await expect(assertSetupAccess(request({ "x-setup-token": TOKEN }))).resolves.toBeUndefined();
    expect(getApiUserId).not.toHaveBeenCalled();
  });

  it("rejects an invalid token for a guest", async () => {
    await expect(assertSetupAccess(request({ authorization: "Bearer wrong-token" }))).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
    });
  });

  it("does not accept a token in the query string", async () => {
    await expect(
      assertSetupAccess(request({}, `https://proxima.test/api/status?setup=1&token=${TOKEN}`)),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a configured token that is too short", async () => {
    vi.stubEnv("SETUP_CHECK_TOKEN", "short");
    await expect(assertSetupAccess(request({ authorization: "Bearer short" }))).rejects.toMatchObject({
      status: 401,
    });
  });

  it("allows a signed-in user when no setup token matches", async () => {
    getApiUserId.mockResolvedValue("user-1");
    await expect(assertSetupAccess(request())).resolves.toBeUndefined();
  });

  it("turns an auth failure into 401 rather than leaking a 500", async () => {
    getApiUserId.mockRejectedValue(new Error("auth secret missing"));
    await expect(assertSetupAccess(request())).rejects.toMatchObject({ status: 401 });
  });
});
