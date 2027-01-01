import { safeThinkingLabel } from "./ThinkingUtils.js";

/** Optional bounded diagnostic log; activity text and errors are never stored. */
export class ThinkingLogger {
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
      level: safeThinkingLabel(level, 20) || "info",
      event: safeThinkingLabel(event, 80) || "event",
      ...(metadata.kind ? { kind: safeThinkingLabel(metadata.kind, 40) } : {}),
      ...(metadata.code ? { code: safeThinkingLabel(metadata.code, 64) } : {}),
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
