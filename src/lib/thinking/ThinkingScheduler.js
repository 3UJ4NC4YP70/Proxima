import { ThinkingQueue } from "./ThinkingQueue.js";

/** Coalesces a burst of work into one animation-frame or timeout callback. */
export class ThinkingScheduler {
  #pending = null;
  #queue = new ThinkingQueue({ limit: 1 });
  #usingTimeout = false;
  #onError;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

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
