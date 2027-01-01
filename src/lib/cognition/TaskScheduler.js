/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * TaskScheduler — coalesces a burst of work into a single animation-frame (or
 * timeout, when rAF is unavailable) callback. Used by the viewport to batch
 * scroll-follow and render updates so a fast event stream produces smooth,
 * frame-aligned updates instead of a render per event.
 */
import { EventBuffer } from "./EventBuffer.js";

/** Coalesces a burst of work into one animation-frame or timeout callback. */
export class TaskScheduler {
  #pending = null;
  #queue = new EventBuffer({ limit: 1 });
  #usingTimeout = false;
  #onError;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  /** Schedule a callback to run on the next frame, coalescing repeats. */
  schedule(callback) {
    if (typeof callback !== "function") throw new TypeError("A callback is required");
    this.#queue.push(callback);
    if (this.#pending !== null) return;
    const run = () => {
      this.#pending = null;
      const next = this.#queue.shift();
      if (!next) return;
      try {
        next();
      } catch (error) {
        this.#onError(error);
      }
    };
    if (typeof globalThis.requestAnimationFrame === "function") {
      this.#usingTimeout = false;
      this.#pending = globalThis.requestAnimationFrame(run);
    } else {
      this.#usingTimeout = true;
      this.#pending = globalThis.setTimeout(run, 0);
    }
  }

  /** Cancel any pending scheduled work. */
  cancel() {
    this.#queue.clear();
    if (this.#pending === null) return;
    if (this.#usingTimeout || typeof globalThis.cancelAnimationFrame !== "function") {
      globalThis.clearTimeout(this.#pending);
    } else {
      globalThis.cancelAnimationFrame(this.#pending);
    }
    this.#pending = null;
  }

  dispose() {
    this.cancel();
  }
}
