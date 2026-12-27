/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { AiProviderError } from "@/lib/ai/types";
import { shouldShowErrorDetail, toPublicErrorDetail } from "./error-detail";

describe("toPublicErrorDetail", () => {
  it("passes through a plain provider reason, bounded to 200 chars", () => {
    expect(toPublicErrorDetail(new AiProviderError("model not found", "bad_response"))).toBe(
      "model not found",
    );
    const long = toPublicErrorDetail(new AiProviderError("x".repeat(500), "bad_response"));
    expect(long).toHaveLength(200);
  });

  it("redacts URL credentials", () => {
    const detail = toPublicErrorDetail(
      new AiProviderError("failed at https://user:hunter2@api.example.com/v1", "bad_response"),
    );
    expect(detail).toBe("failed at https://[redacted]@api.example.com/v1");
    expect(detail).not.toContain("hunter2");
  });

  it("redacts GitHub token prefixes", () => {
    const detail = toPublicErrorDetail(
      new AiProviderError("bad token ghp_abc123XYZ and github_pat_11ABCDEFG", "bad_response"),
    );
    expect(detail).not.toContain("ghp_abc123XYZ");
    expect(detail).not.toContain("github_pat_11ABCDEFG");
    expect(detail).toBe("bad token [redacted] and [redacted]");
  });

  it("redacts bearer/basic auth schemes", () => {
    const detail = toPublicErrorDetail(
      new AiProviderError("rejected: Bearer abc.def-123_=", "bad_response"),
    );
    expect(detail).toBe("rejected: [redacted]");
  });

  it("returns undefined for non-provider errors and empty messages", () => {
    expect(toPublicErrorDetail(new Error("boom"))).toBeUndefined();
    expect(toPublicErrorDetail(new AiProviderError("", "bad_response"))).toBeUndefined();
    expect(toPublicErrorDetail("string failure")).toBeUndefined();
    expect(toPublicErrorDetail(undefined)).toBeUndefined();
  });
});

describe("shouldShowErrorDetail", () => {
  it("only exposes detail for actionable failure codes", () => {
    expect(shouldShowErrorDetail("bad_response", "model not found")).toBe(true);
    expect(shouldShowErrorDetail("repository_failed", "no access")).toBe(true);
    expect(shouldShowErrorDetail("sandbox_failed", "boom")).toBe(true);
    expect(shouldShowErrorDetail("sandbox_not_configured", "boom")).toBe(true);
    expect(shouldShowErrorDetail("timeout", "slow")).toBe(false);
    expect(shouldShowErrorDetail("unavailable", "down")).toBe(false);
    expect(shouldShowErrorDetail("aborted", "stop")).toBe(false);
  });

  it("requires a present, bounded detail", () => {
    expect(shouldShowErrorDetail("bad_response", undefined)).toBe(false);
    expect(shouldShowErrorDetail("bad_response", "")).toBe(false);
    expect(shouldShowErrorDetail("bad_response", "x".repeat(201))).toBe(false);
  });
});
