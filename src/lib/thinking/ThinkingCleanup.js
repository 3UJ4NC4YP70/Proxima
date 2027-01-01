/** Idempotent registry for timers, subscriptions, and abort listeners. */
export class ThinkingCleanup {
  #cleanups = new Set();

  add(callback) {
    if (typeof callback !== "function") return () => {};
    this.#cleanups.add(callback);
    return () => this.remove(callback);
  }

  remove(callback) {
    this.#cleanups.delete(callback);
  }

  run(callback) {
    if (!this.#cleanups.has(callback)) return;
    this.#cleanups.delete(callback);
    try {
      callback();
    } catch {
      // Continue disposing the remaining resources.
    }
  }

  disposeAll() {
    for (const callback of [...this.#cleanups]) this.run(callback);
  }

  get size() {
    return this.#cleanups.size;
  }
}

export function withCleanup(cleanup, callback) {
  cleanup.add(callback);
  return () => cleanup.run(callback);
}
