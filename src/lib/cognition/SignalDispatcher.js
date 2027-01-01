/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * SignalDispatcher — a small synchronous event bus with isolated listeners,
 * once-listeners and a wildcard channel. It is the transport between the
 * event ingestion layer and the consumers (session routing, diagnostics).
 *
 * A failing listener never interrupts the others: errors are routed to an
 * optional onError hook so one bad consumer cannot stall the pipeline.
 */
export class SignalDispatcher {
  #listeners = new Map();
  #onError;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  /** Register a listener for an event. Returns an unsubscribe function. */
  on(event, listener) {
    if (typeof event !== "string" || typeof listener !== "function") {
      throw new TypeError("An event name and listener are required");
    }
    const listeners = this.#listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(event, listeners);
    return () => this.off(event, listener);
  }

  /** Register a listener that is removed after its first invocation. */
  once(event, listener) {
    const unsubscribe = this.on(event, (payload) => {
      unsubscribe();
      listener(payload);
    });
    return unsubscribe;
  }

  off(event, listener) {
    const listeners = this.#listeners.get(event);
    if (!listeners) return;
    listeners.delete(listener);
    if (listeners.size === 0) this.#listeners.delete(event);
  }

  /** Emit an event to its listeners and to the wildcard channel. */
  emit(event, payload) {
    const listeners = this.#listeners.get(event);
    if (listeners) {
      for (const listener of [...listeners]) {
        try {
          listener(payload);
        } catch (error) {
          this.#onError(error, { event });
        }
      }
    }
    if (event !== "*") {
      const wildcard = this.#listeners.get("*");
      if (wildcard) {
        for (const listener of [...wildcard]) {
          try {
            listener({ event, payload });
          } catch (error) {
            this.#onError(error, { event: "*" });
          }
        }
      }
    }
  }

  /** Remove all listeners for one event, or every event when omitted. */
  clear(event) {
    if (event === undefined) this.#listeners.clear();
    else this.#listeners.delete(event);
  }

  /** Number of listeners registered for an event. */
  listenerCount(event) {
    return this.#listeners.get(event)?.size ?? 0;
  }

  dispose() {
    this.#listeners.clear();
  }
}
