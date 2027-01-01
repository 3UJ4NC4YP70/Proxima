/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ActivityRegistry — normalises, deduplicates and publishes public activity
 * events onto the SignalDispatcher. It is the trust boundary for activity
 * data: only whitelisted labels survive, and a bounded set of recently-seen
 * keys prevents duplicate rows from flooding the viewport.
 */
import { SignalDispatcher } from "./SignalDispatcher.js";
import { normalizeCognitionActivity, normalizeCognitionSummaryChunk } from "./SharedHelpers.js";

/** Normalizes, deduplicates, and publishes public activity events. */
export class ActivityRegistry {
  #bus;
  #seen = new Set();
  #maxSeen;

  constructor({ bus = new SignalDispatcher(), maxSeen = 500 } = {}) {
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

  /** Publish an activity; returns false when it is a duplicate or invalid. */
  publish(input, { sessionId = null } = {}) {
    const activity = normalizeCognitionActivity(input);
    if (!activity) return false;
    const key = `${sessionId ?? ""}:${activity.id}:${activity.status}:${activity.label}`;
    if (!this.#remember(key)) return false;
    this.#bus.emit("activity", { sessionId, activity });
    return true;
  }

  /** Publish a public summary chunk. Returns false when the text is empty. */
  publishSummary(input, { sessionId = null } = {}) {
    const text = normalizeCognitionSummaryChunk(
      typeof input === "string" ? input : input?.text,
    );
    if (!text) return false;
    this.#bus.emit("summary", { sessionId, text });
    return true;
  }

  /** Publish a reasoning fallback chunk. Returns false when the text is empty. */
  publishReasoning(input, { sessionId = null } = {}) {
    const text = normalizeCognitionSummaryChunk(
      typeof input === "string" ? input : input?.text,
    );
    if (!text) return false;
    this.#bus.emit("reasoning", { sessionId, text });
    return true;
  }

  /** Subscribe to both activity and summary events. */
  subscribe(listener) {
    const unsubscribeActivity = this.#bus.on("activity", listener);
    const unsubscribeSummary = this.#bus.on("summary", listener);
    return () => {
      unsubscribeActivity();
      unsubscribeSummary();
    };
  }

  /** Drop the dedup memory for one session so its activities can re-fire. */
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

  dispose() {
    this.clear();
  }
}
