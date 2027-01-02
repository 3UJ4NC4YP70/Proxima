/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32 } from "@/lib/chat/client/zip";
import { parseProjectZip, ProjectZipError } from "./parse";

type FixtureEntry = {
  path: string;
  content?: Uint8Array;
  method?: number;
  externalAttrs?: number;
};

/** Hand-built zip (local + central + EOCD) so tests control method/attrs. */
function buildZip(entries: FixtureEntry[]): Buffer {
  const encoder = new TextEncoder();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(encoder.encode(entry.path));
    const data = entry.content ?? new Uint8Array();
    const method = entry.method ?? 0;
    const dataBuffer = Buffer.from(data);
    const packed = method === 8 ? deflateRawSync(dataBuffer) : dataBuffer;
    const crc = crc32(dataBuffer);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(entry.externalAttrs ?? 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + packed.length;
  }

  const centralStart = offset;
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralStart, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

const text = (s: string) => new TextEncoder().encode(s);

describe("parseProjectZip", () => {
  it("keeps text files and strips a single wrapping folder", () => {
    const zip = buildZip([
      { path: "my-app/src/index.ts", content: text("export const x = 1;\n") },
      { path: "my-app/README.md", content: text("# Hi\n") },
      { path: "my-app/", content: new Uint8Array() },
    ]);
    const result = parseProjectZip(zip);
    expect(result.files.map((f) => f.path)).toEqual(["README.md", "src/index.ts"]);
    expect(result.files[1]?.content).toBe("export const x = 1;\n");
    expect(result.totalEntries).toBe(3);
  });

  it("inflates deflated entries", () => {
    const zip = buildZip([
      { path: "a.txt", content: text("hello deflate ".repeat(100)), method: 8 },
    ]);
    const result = parseProjectZip(zip);
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.content).toBe("hello deflate ".repeat(100));
  });

  it("does not strip the root when files live in different folders", () => {
    const zip = buildZip([
      { path: "one/a.txt", content: text("a") },
      { path: "two/b.txt", content: text("b") },
    ]);
    expect(parseProjectZip(zip).files.map((f) => f.path)).toEqual(["one/a.txt", "two/b.txt"]);
  });

  it("skips unsafe paths, symlinks, dependencies and binaries with reasons", () => {
    const zip = buildZip([
      { path: "../evil.txt", content: text("no") },
      { path: "/abs.txt", content: text("no") },
      { path: "link.txt", content: text("target"), externalAttrs: (0o120777 << 16) >>> 0 },
      { path: "node_modules/pkg/index.js", content: text("dep") },
      { path: ".git/config", content: text("[core]") },
      { path: "logo.png", content: new Uint8Array([137, 80, 78, 71, 0, 1, 2]) },
      { path: "src/ok.ts", content: text("ok") },
    ]);
    const result = parseProjectZip(zip);
    expect(result.files.map((f) => f.path)).toEqual(["src/ok.ts"]);
    const reasons = Object.fromEntries(result.skipped.map((s) => [s.path, s.reason]));
    expect(reasons["../evil.txt"]).toBe("unsafe path");
    expect(reasons["link.txt"]).toBe("symlink");
    expect(reasons["node_modules/pkg/index.js"]).toContain("node_modules");
    expect(reasons["logo.png"]).toBe("binary file");
  });

  it("skips files over the 1 MB per-file limit", () => {
    const zip = buildZip([
      { path: "big.txt", content: text("a".repeat(1024 * 1024 + 1)) },
      { path: "small.txt", content: text("fine") },
    ]);
    const result = parseProjectZip(zip);
    expect(result.files.map((f) => f.path)).toEqual(["small.txt"]);
    expect(result.skipped[0]).toMatchObject({ path: "big.txt", reason: "over 1 MB" });
  });

  it("keeps the last of duplicate paths", () => {
    const zip = buildZip([
      { path: "a.txt", content: text("first") },
      { path: "a.txt", content: text("second") },
    ]);
    expect(parseProjectZip(zip).files).toEqual([{ path: "a.txt", content: "second" }]);
  });

  it("rejects non-zip input", () => {
    expect(() => parseProjectZip(text("definitely not a zip"))).toThrow(ProjectZipError);
    expect(() => parseProjectZip(new Uint8Array())).toThrow(ProjectZipError);
  });

  it("reads archives written by Proxima's own zip builder", async () => {
    const { buildZipArchive } = await import("@/lib/chat/client/zip");
    const archive = buildZipArchive([
      { path: "src/app.ts", content: "built by proxima" },
      { path: "package.json", content: "{}" },
    ]);
    const result = parseProjectZip(archive);
    expect(result.files.map((f) => f.path)).toEqual(["package.json", "src/app.ts"]);
  });
});
