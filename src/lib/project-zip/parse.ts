/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { inflateRawSync } from "node:zlib";
import { PROJECT_ZIP_LIMITS } from "./limits";

/**
 * Minimal, safety-first ZIP reader for project uploads.
 *
 * Reads the central directory, inflates entries with zlib, and keeps only
 * readable TEXT files that fit the workspace limits. Everything else
 * (binaries, node_modules, .git, oversized files, unsafe paths, corrupt
 * entries) is skipped with a reason instead of failing the whole upload.
 * Paths are never trusted: absolute paths, `..` segments, backslashes and
 * symlink entries are refused, so a hostile zip cannot write outside the
 * workspace when the files are synced.
 */

export type ProjectZipFile = { path: string; content: string };
export type ProjectZipSkip = { path: string; reason: string };

export type ProjectZipParseResult = {
  files: ProjectZipFile[];
  skipped: ProjectZipSkip[];
  /** Entries seen in the archive (files + folders). */
  totalEntries: number;
};

export class ProjectZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectZipError";
  }
}

/** Folders that never belong in an agent workspace sync. */
const SKIPPED_SEGMENTS = new Set(["node_modules", ".git", "__MACOSX"]);
const SKIPPED_NAMES = new Set([".DS_Store", "Thumbs.db"]);

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const utf8Strict = new TextDecoder("utf-8", { fatal: true });
const utf8Loose = new TextDecoder("utf-8", { fatal: false });

function decodeName(bytes: Uint8Array, utf8Flag: boolean): string {
  if (utf8Flag) {
    try {
      return utf8Strict.decode(bytes);
    } catch {
      return utf8Loose.decode(bytes);
    }
  }
  // Legacy CP437 names: latin1 keeps ASCII paths exact, which covers
  // virtually every real project path.
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
}

/**
 * Returns a safe workspace-relative path, or null when the entry path is
 * unsafe/empty. Windows separators are treated as unsafe (the workspace is
 * POSIX and the sync layer rejects backslashes too).
 */
function safeRelativePath(raw: string): string | null {
  if (!raw || raw.includes("\0") || raw.includes("\\") || /[\r\n]/.test(raw)) return null;
  if (raw.startsWith("/") || /^[A-Za-z]:/.test(raw)) return null;
  const parts = raw.split("/").filter((part) => part !== "" && part !== ".");
  if (parts.length === 0 || parts.some((part) => part === "..")) return null;
  return parts.join("/");
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const MIN_SIZE = 22;
  if (bytes.length < MIN_SIZE) throw new ProjectZipError("That file is not a valid zip archive.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = Math.max(0, bytes.length - (MIN_SIZE + 65_536));
  for (let i = bytes.length - MIN_SIZE; i >= start; i--) {
    if (view.getUint32(i, true) !== EOCD_SIGNATURE) continue;
    const commentLength = view.getUint16(i + 20, true);
    if (i + MIN_SIZE + commentLength === bytes.length) return i;
  }
  throw new ProjectZipError("That file is not a valid zip archive.");
}

export function parseProjectZip(input: Uint8Array): ProjectZipParseResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > PROJECT_ZIP_LIMITS.maxZipBytes) {
    throw new ProjectZipError(
      `That zip is ${(bytes.length / (1024 * 1024)).toFixed(1)} MB (max ${PROJECT_ZIP_LIMITS.maxZipBytes / (1024 * 1024)} MB).`,
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(bytes);
  const entryCount = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  if (entryCount === 0xffff || cursor === 0xffffffff) {
    throw new ProjectZipError("That zip uses ZIP64, which isn't supported yet. Re-zip it as a regular archive.");
  }
  if (cursor >= bytes.length) throw new ProjectZipError("That zip archive is corrupt.");

  const kept = new Map<string, ProjectZipFile>();
  const skipped: ProjectZipSkip[] = [];
  let totalEntries = 0;
  let totalKeptBytes = 0;

  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== CENTRAL_SIGNATURE) {
      throw new ProjectZipError("That zip archive is corrupt.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const externalAttrs = view.getUint32(cursor + 38, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    const rawName = decodeName(nameBytes, Boolean(flags & 0x0800));
    cursor += 46 + nameLength + extraLength + commentLength;
    totalEntries++;

    const isDirectory = rawName.endsWith("/");
    const path = safeRelativePath(rawName);
    if (isDirectory) continue; // folders are implicit in file paths
    if (!path) {
      skipped.push({ path: rawName.slice(0, 200) || "(unnamed)", reason: "unsafe path" });
      continue;
    }
    const segments = path.split("/");
    if (segments.some((segment) => SKIPPED_SEGMENTS.has(segment))) {
      skipped.push({ path, reason: "inside node_modules, .git or __MACOSX" });
      continue;
    }
    if (SKIPPED_NAMES.has(segments[segments.length - 1]!)) {
      skipped.push({ path, reason: "system file" });
      continue;
    }
    // Unix symlink entries carry their mode in the high external attributes.
    if (((externalAttrs >>> 16) & 0o170000) === 0o120000) {
      skipped.push({ path, reason: "symlink" });
      continue;
    }
    if (flags & 0x0001) {
      skipped.push({ path, reason: "encrypted" });
      continue;
    }
    if (method !== 0 && method !== 8) {
      skipped.push({ path, reason: "unsupported compression" });
      continue;
    }
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      skipped.push({ path, reason: "ZIP64 entry" });
      continue;
    }
    if (uncompressedSize > PROJECT_ZIP_LIMITS.maxFileBytes) {
      skipped.push({ path, reason: "over 1 MB" });
      continue;
    }
    if (kept.size >= PROJECT_ZIP_LIMITS.maxFiles) {
      skipped.push({ path, reason: "project file limit reached" });
      continue;
    }
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
      skipped.push({ path, reason: "corrupt entry" });
      continue;
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) {
      skipped.push({ path, reason: "corrupt entry" });
      continue;
    }

    let data: Buffer;
    try {
      const packed = Buffer.from(bytes.subarray(dataStart, dataEnd));
      data =
        method === 8
          ? inflateRawSync(packed, { maxOutputLength: PROJECT_ZIP_LIMITS.maxFileBytes + 1 })
          : packed;
    } catch {
      skipped.push({ path, reason: "couldn't be decompressed" });
      continue;
    }
    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc) {
      skipped.push({ path, reason: "corrupt entry" });
      continue;
    }
    if (data.length > PROJECT_ZIP_LIMITS.maxFileBytes) {
      skipped.push({ path, reason: "over 1 MB" });
      continue;
    }
    if (totalKeptBytes + data.length > PROJECT_ZIP_LIMITS.maxTotalBytes) {
      skipped.push({ path, reason: "project is too large in total" });
      continue;
    }
    // Text only: a NUL byte in the first chunk marks binary content.
    const head = data.subarray(0, 8192);
    if (head.includes(0)) {
      skipped.push({ path, reason: "binary file" });
      continue;
    }
    let content: string;
    try {
      content = utf8Strict.decode(data);
    } catch {
      skipped.push({ path, reason: "binary file" });
      continue;
    }

    const previous = kept.get(path);
    if (previous) totalKeptBytes -= Buffer.byteLength(previous.content, "utf8");
    kept.set(path, { path, content });
    totalKeptBytes += data.length;
  }

  const files = [...kept.values()];
  stripCommonRoot(files);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skipped, totalEntries };
}

/**
 * Zips made from a project folder wrap everything in one top folder
 * (`my-app/src/index.ts`). When every kept file shares that first segment,
 * drop it so files land at the workspace root where the agent expects them.
 */
function stripCommonRoot(files: ProjectZipFile[]): void {
  if (files.length < 2) return;
  const firstSegments = new Set(files.map((f) => f.path.split("/")[0]));
  if (firstSegments.size !== 1) return;
  const root = [...firstSegments][0]!;
  const prefix = `${root}/`;
  if (files.some((f) => !f.path.startsWith(prefix))) return;
  for (const file of files) file.path = file.path.slice(prefix.length);
}
