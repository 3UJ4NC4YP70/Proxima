/** Owns cancellation and cleanup for one Thinking session. */
export class ThinkingLifecycle {
  #controller = new AbortController();
  #cleanups = new Set();
  #externalSignal;
  #externalAbort;

  constructor({ signal } = {}) {
    this.#externalSignal = signal;
    if (signal) {
      this.#externalAbort = () => this.cancel();
      if (signal.aborted) this.cancel();
      else signal.addEventListener("abort", this.#externalAbort, { once: true });
    }
  }

  get signal() {
    return this.#controller.signal;
  }

  get cancelled() {
    return this.#controller.signal.aborted;
  }

  onCleanup(callback) {
    if (typeof callback !== "function") return () => {};
    if (this.cancelled) {
      callback();
      return () => {};
    }
    this.#cleanups.add(callback);
    return () => this.#cleanups.delete(callback);
  }

  cancel() {
    if (this.cancelled) return;
    this.#controller.abort();
    for (const cleanup of [...this.#cleanups]) {
      try {
        cleanup();
      } catch {
        // Cleanup must continue even when one resource is already gone.
      }
    }
    this.#cleanups.clear();
  }

  dispose() {
    if (this.#externalSignal && this.#externalAbort) {
      this.#externalSignal.removeEventListener("abort", this.#externalAbort);
    }
    this.cancel();
  }
}
