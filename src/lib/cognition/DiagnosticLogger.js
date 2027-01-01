/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * DiagnosticLogger — an optional, bounded diagnostic log for the Cognition
 * pipeline. It records event types and metadata only; activity text, summaries
 * and errors are never stored, so it cannot leak user-facing content.
 */
import { safeCognitionLabel } from "./SharedHelpers.js";

/** Optional bounded diagnostic log; activity text and errors are never stored. */
export class DiagnosticLogger {
  #entries = [];
  #maximum;
  #enabled;
  #now;

  constructor({ maximum = 100, enabled = false, now = Date.now } = {}) {
    this.#maximum = Math.max(1, maximum);
    this.#enabled = enabled === true;
    this.#now = now;
  }

  log(level, event, metadata = {}) {
    if (!this.#enabled) return null;
    const entry = {
      at: this.#now(),
      level: safeCognitionLabel(level, 20) || "info",
      event: safeCognitionLabel(event, 80) || "event",
      ...(metadata.kind ? { kind: safeCognitionLabel(metadata.kind, 40) } : {}),
      ...(metadata.code ? { code: safeCognitionLabel(metadata.code, 64) } : {}),
    };
    this.#entries.push(entry);
    if (this.#entries.length > this.#maximum) this.#entries.shift();
    return entry;
  }

  debug(event, metadata) {
    return this.log("debug", event, metadata);
  }

  info(event, metadata) {
    return this.log("info", event, metadata);
  }

  warn(event, metadata) {
    return this.log("warn", event, metadata);
  }

  error(event, metadata) {
    return this.log("error", event, metadata);
  }

  snapshot() {
    return [...this.#entries];
  }

  clear() {
    this.#entries = [];
  }

  dispose() {
    this.clear();
  }
}
