/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { bytesToBase64, projectZipFileProblem } from "./project-zip";

describe("bytesToBase64", () => {
  it("round-trips small and multi-chunk inputs", () => {
    expect(Buffer.from(bytesToBase64(new TextEncoder().encode("hi")), "base64").toString()).toBe("hi");
    const big = new Uint8Array(200_000).map((_, i) => i % 251);
    expect(Buffer.from(bytesToBase64(big), "base64")).toEqual(Buffer.from(big));
  });

  it("encodes empty input as empty", () => {
    expect(bytesToBase64(new Uint8Array())).toBe("");
  });
});

describe("projectZipFileProblem", () => {
  it("accepts a reasonable zip", () => {
    expect(projectZipFileProblem({ name: "app.zip", size: 1024 })).toBeNull();
  });

  it("rejects non-zips, empty files and oversized zips", () => {
    expect(projectZipFileProblem({ name: "app.rar", size: 10 })).toContain("isn't a .zip");
    expect(projectZipFileProblem({ name: "app.zip", size: 0 })).toBe("is empty");
    expect(projectZipFileProblem({ name: "app.zip", size: 7 * 1024 * 1024 })).toContain("max 6 MB");
  });
});
