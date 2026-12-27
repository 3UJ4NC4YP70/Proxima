/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent } from "./log";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logEvent", () => {
  it("emits one JSON line with ts, level, event and fields", () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    logEvent("info", "chat.request", { requestId: "r1", durationMs: 42, mode: "fast" });
    expect(info).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(info.mock.calls[0][0] as string);
    expect(parsed).toMatchObject({
      level: "info",
      event: "chat.request",
      requestId: "r1",
      durationMs: 42,
      mode: "fast",
    });
    expect(typeof parsed.ts).toBe("string");
  });

  it("routes warn and error to the matching console methods", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logEvent("warn", "ai.provider_fallback", { provider: "nvidia", code: "unavailable" });
    logEvent("error", "chat.failed", { code: "timeout" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("redacts secret-bearing field names", () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    logEvent("info", "test", {
      apiKey: "sk-live-123",
      authorization: "Bearer abc",
      access_token: "tok",
      note: "visible",
    });
    const parsed = JSON.parse(info.mock.calls[0][0] as string);
    expect(parsed.apiKey).toBe("[redacted]");
    expect(parsed.authorization).toBe("[redacted]");
    expect(parsed.access_token).toBe("[redacted]");
    expect(parsed.note).toBe("visible");
  });
});
