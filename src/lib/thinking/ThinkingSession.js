import { createThinkingState, selectThinkingSnapshot, thinkingReducer } from "./ThinkingState.js";

/** One independent session clock and immutable snapshot source. */
export class ThinkingSession {
  #timer = null;
  #now;
  #onChange;
  #snapshot;

  constructor({ id, startedAt = null, tickMs = 1_000, now = Date.now, onChange } = {}) {
    this.id = id;
    this.tickMs = tickMs;
    this.#now = now;
    this.#onChange = typeof onChange === "function" ? onChange : () => {};
    this.state = createThinkingState({ sessionId: id, startedAt });
    this.#snapshot = selectThinkingSnapshot(this.state, this.#now());
  }

  start(details = {}) {
    if (this.#timer !== null) return;
    this.ingest({
      type: "start",
      startedAt: details.startedAt ?? this.#now(),
    });
    this.#timer = globalThis.setInterval(() => this.tick(), this.tickMs);
  }

  tick() {
    this.#snapshot = selectThinkingSnapshot(this.state, this.#now());
    this.#onChange(this.#snapshot);
  }

  ingest(event) {
    const next = thinkingReducer(this.state, { ...event, now: this.#now() });
    if (next === this.state) return this.#snapshot;
    this.state = next;
    this.#snapshot = selectThinkingSnapshot(this.state, this.#now());
    this.#onChange(this.#snapshot);
    return this.#snapshot;
  }

  respond() {
    return this.ingest({ type: "respond" });
  }

  complete(details = {}) {
    if (this.#timer !== null) {
      globalThis.clearInterval(this.#timer);
      this.#timer = null;
    }
    return this.ingest({ type: "complete", ...details });
  }

  fail(details = {}) {
    if (this.#timer !== null) {
      globalThis.clearInterval(this.#timer);
      this.#timer = null;
    }
    return this.ingest({ type: "error", ...details });
  }

  cancel() {
    if (this.#timer !== null) {
      globalThis.clearInterval(this.#timer);
      this.#timer = null;
    }
    return this.ingest({ type: "cancel" });
  }

  reset(startedAt = null) {
    if (this.#timer !== null) {
      globalThis.clearInterval(this.#timer);
      this.#timer = null;
    }
    return this.ingest({ type: "reset", startedAt });
  }

  getSnapshot() {
    return this.#snapshot;
  }

  dispose() {
    if (this.#timer !== null) globalThis.clearInterval(this.#timer);
    this.#timer = null;
    this.#onChange = () => {};
  }
}
