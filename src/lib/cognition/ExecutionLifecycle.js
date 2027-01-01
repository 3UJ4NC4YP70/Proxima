/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ExecutionLifecycle — owns cancellation and cleanup for one Cognition
 * session. It wraps an AbortController and a set of cleanup callbacks so a
 * cancelled or disposed session reliably releases timers, subscriptions and
 * abort listeners, even when an external AbortSignal is supplied.
 */
export class ExecutionLifecycle {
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

  /** The AbortSignal consumers should listen to. */
  get signal() {
    return this.#controller.signal;
  }

  get cancelled() {
    return this.#controller.signal.aborted;
  }

  /** Register a cleanup callback. Runs immediately if already cancelled. */
  onCleanup(callback) {
    if (typeof callback !== "function") return () => {};
    if (this.cancelled) {
      callback();
      return () => {};
    }
    this.#cleanups.add(callback);
    return () => this.#cleanups.delete(callback);
  }

  /** Abort the session and run every registered cleanup. */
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
