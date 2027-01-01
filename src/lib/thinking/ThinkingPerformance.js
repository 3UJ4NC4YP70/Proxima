import { safeThinkingLabel } from "./ThinkingUtils.js";

/** Bounded, allocation-light timing samples for render and stream bursts. */
export class ThinkingPerformance {
  #marks = new Map();
  #samples = [];
  #maximum;
  #now;

  constructor({ maximum = 100, now } = {}) {
    this.#maximum = Math.max(1, maximum);
    this.#now = now ?? (() => globalThis.performance?.now?.() ?? Date.now());
  }

  mark(name) {
    const key = safeThinkingLabel(name, 80) || "mark";
    const value = this.#now();
    this.#marks.set(key, value);
    return value;
  }

  measure(name, startMark = name) {
    const key = safeThinkingLabel(name, 80) || "measure";
    const start = this.#marks.get(startMark);
    if (!Number.isFinite(start)) return null;
    const durationMs = Math.max(0, this.#now() - start);
    this.#samples.push({ name: key, durationMs });
    if (this.#samples.length > this.#maximum) this.#samples.shift();
    this.#marks.delete(startMark);
    return durationMs;
  }

  snapshot() {
    return {
      marks: Object.fromEntries(this.#marks),
      samples: [...this.#samples],
      sampleCount: this.#samples.length,
    };
  }

  reset() {
    this.#marks.clear();
    this.#samples = [];
  }

  dispose() {
    this.reset();
  }
}
