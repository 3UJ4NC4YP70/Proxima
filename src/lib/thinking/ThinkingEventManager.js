import { ThinkingEventBus } from "./ThinkingEventBus.js";
import {
  normalizeThinkingActivity,
  normalizeThinkingSummaryChunk,
} from "./ThinkingUtils.js";

/** Normalizes, deduplicates, and publishes public activity events. */
export class ThinkingEventManager {
  #bus;
  #seen = new Set();
  #maxSeen;

  constructor({ bus = new ThinkingEventBus(), maxSeen = 500 } = {}) {
    this.#bus = bus;
    this.#maxSeen = Math.max(1, maxSeen);
  }

  #remember(key) {
    if (this.#seen.has(key)) return false;
    this.#seen.add(key);
    if (this.#seen.size > this.#maxSeen) {
      this.#seen.delete(this.#seen.values().next().value);
    }
    return true;
  }

  publish(input, { sessionId = null } = {}) {
    const activity = normalizeThinkingActivity(input);
    if (!activity) return false;
    const key = `${sessionId ?? ""}:${activity.id}:${activity.status}:${activity.label}`;
    if (!this.#remember(key)) return false;
    this.#bus.emit("activity", { sessionId, activity });
    return true;
  }

  publishSummary(input, { sessionId = null } = {}) {
    const text = normalizeThinkingSummaryChunk(
      typeof input === "string" ? input : input?.text,
    );
    if (!text) return false;
    this.#bus.emit("summary", { sessionId, text });
    return true;
  }

  subscribe(listener) {
    const unsubscribeActivity = this.#bus.on("activity", listener);
    const unsubscribeSummary = this.#bus.on("summary", listener);
    return () => {
      unsubscribeActivity();
      unsubscribeSummary();
    };
  }

  clearSession(sessionId) {
    const prefix = `${sessionId ?? ""}:`;
    for (const key of this.#seen) {
      if (key.startsWith(prefix)) this.#seen.delete(key);
    }
  }

  clear() {
    this.#seen.clear();
    this.#bus.clear();
  }

  get bus() {
    return this.#bus;
  }
}
