/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { APERTURE, finLengthAt, profileHash } from "./aperture-profile";

/**
 * The shared profile is the contract between the WebGL instrument and the SVG
 * mark. If these numbers drift, the two stop being the same object.
 */
describe("aperture profile", () => {
  it("is deterministic — the same angle always draws the same fin", () => {
    for (let i = 0; i < 64; i += 1) {
      const angle = (i / 64) * Math.PI * 2;
      expect(finLengthAt(angle, i)).toBe(finLengthAt(angle, i));
    }
  });

  it("keeps every fin inside the length domain the shaders assume", () => {
    for (let i = 0; i < 360; i += 1) {
      const value = finLengthAt((i / 360) * Math.PI * 2, i);
      expect(value).toBeGreaterThan(0.05);
      expect(value).toBeLessThan(0.95);
    }
  });

  it("never becomes a regular polygon", () => {
    const lengths = Array.from({ length: 48 }, (_, i) => finLengthAt((i / 48) * Math.PI * 2, i));
    const rounded = new Set(lengths.map((v) => v.toFixed(1)));
    // A machined iris reads as irregular: several distinct length buckets, and
    // neighbouring fins differ (no visible repeating pattern).
    expect(rounded.size).toBeGreaterThan(3);
    expect(Math.abs(lengths[0] - lengths[1])).toBeGreaterThan(0.001);
  });

  it("hashes into the unit interval", () => {
    for (let i = 0; i < 200; i += 1) {
      const value = profileHash(i * 3.7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("keeps the accent arm a fraction of a turn", () => {
    expect(APERTURE.arm.length).toBeGreaterThan(0);
    expect(APERTURE.arm.length).toBeLessThan(Math.PI);
    expect(APERTURE.radius).toBeGreaterThan(0);
  });
});
