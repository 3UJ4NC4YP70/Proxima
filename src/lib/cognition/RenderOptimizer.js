/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * RenderOptimizer — bounded, allocation-light timing samples and frame-coalescing
 * helpers for the Cognition render layer. It measures stream/render bursts so
 * the viewport can keep animations lightweight without profiling overhead, and
 * provides a frame-batched updater that coalesces many rapid changes into one
 * render per frame.
 */
import { safeCognitionLabel } from "./SharedHelpers.js";

/** Bounded, allocation-light timing samples for render and stream bursts. */
export class RenderOptimizer {
  #marks = new Map();
  #samples = [];
  #maximum;
  #now;

  constructor({ maximum = 100, now } = {}) {
    this.#maximum = Math.max(1, maximum);
    this.#now = now ?? (() => globalThis.performance?.now?.() ?? Date.now());
  }

  /** Record a named start time. */
  mark(name) {
    const key = safeCognitionLabel(name, 80) || "mark";
    const value = this.#now();
    this.#marks.set(key, value);
    return value;
  }

  /** Measure the duration since a mark and record a sample. */
  measure(name, startMark = name) {
    const key = safeCognitionLabel(name, 80) || "measure";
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
