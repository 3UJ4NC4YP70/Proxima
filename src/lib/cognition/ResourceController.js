/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ResourceController — an idempotent registry for timers, subscriptions and
 * abort listeners. Every resource the Cognition system acquires is registered
 * here so a single dispose() releases them all, preventing leaks when a
 * session is cancelled or a component unmounts.
 */
export class ResourceController {
  #cleanups = new Set();

  /** Register a cleanup callback. Returns a remover. */
  add(callback) {
    if (typeof callback !== "function") return () => {};
    this.#cleanups.add(callback);
    return () => this.remove(callback);
  }

  remove(callback) {
    this.#cleanups.delete(callback);
  }

  /** Run a specific cleanup once, if registered. */
  run(callback) {
    if (!this.#cleanups.has(callback)) return;
    this.#cleanups.delete(callback);
    try {
      callback();
    } catch {
      // Continue disposing the remaining resources.
    }
  }

  /** Run and clear every registered cleanup. */
  disposeAll() {
    for (const callback of [...this.#cleanups]) this.run(callback);
  }

  get size() {
    return this.#cleanups.size;
  }

  dispose() {
    this.disposeAll();
  }
}

/** Convenience helper: register a callback and return its remover. */
export function withResource(controller, callback) {
  controller.add(callback);
  return () => controller.run(callback);
}
