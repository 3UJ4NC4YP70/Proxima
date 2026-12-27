/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isProtectedPath, PROTECTED_PREFIXES } from "./auth.config";

describe("isProtectedPath", () => {
  it("protects the app, settings, admin and sandbox areas", () => {
    // /skills and /studio are guarded by requireUser in their pages instead
    // (they sit in the proxy matcher only for cookie validation).
    for (const path of [
      "/app",
      "/app/new",
      "/welcome",
      "/settings",
      "/admin",
      "/admin/users",
      "/sandbox",
      "/sandbox/proof",
    ]) {
      expect(isProtectedPath(path), path).toBe(true);
    }
  });

  it("leaves public pages open", () => {
    for (const path of ["/", "/login", "/pricing", "/api/auth/session", "/favicon.ico"]) {
      expect(isProtectedPath(path), path).toBe(false);
    }
  });

  it("keeps the admin sign-in form reachable (no redirect loop)", () => {
    expect(isProtectedPath("/admin/login")).toBe(false);
  });

  it("keeps the key-gated adminkey dashboard reachable without an Auth.js session", () => {
    expect(isProtectedPath("/admin/adminkey")).toBe(false);
    // Lookalikes under it stay protected (the page itself gates the data).
    expect(isProtectedPath("/admin/adminkey/extra")).toBe(true);
  });

  it("does not treat lookalike prefixes as protected", () => {
    expect(isProtectedPath("/application")).toBe(false);
    expect(isProtectedPath("/settings-old")).toBe(false);
    expect(isProtectedPath("/sandboxx")).toBe(false);
    expect(isProtectedPath("/adminx")).toBe(false);
  });

  it("exposes the same prefixes the proxy matches", () => {
    expect([...PROTECTED_PREFIXES]).toEqual(["/app", "/welcome", "/settings", "/admin", "/sandbox"]);
  });
});
