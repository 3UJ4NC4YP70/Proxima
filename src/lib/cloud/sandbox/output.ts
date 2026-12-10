/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { MAX_COMMAND_OUTPUT_BYTES } from "./types";

export type BoundedOutput = {
  append(data: string | Uint8Array): void;
  text(): string;
  truncated(): boolean;
};

/** Retain only a bounded UTF-8 prefix while draining all provider output. */
export function createBoundedOutput(maxBytes = MAX_COMMAND_OUTPUT_BYTES): BoundedOutput {
  const chunks: Buffer[] = [];
  let retained = 0;
  let truncated = false;

  return {
    append(data) {
      const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
      const remaining = maxBytes - retained;
      if (remaining > 0) {
        const kept = bytes.subarray(0, remaining);
        chunks.push(Buffer.from(kept));
        retained += kept.length;
      }
      if (bytes.length > Math.max(0, remaining)) truncated = true;
    },
    text: () => Buffer.concat(chunks).toString("utf8"),
    truncated: () => truncated,
  };
}
