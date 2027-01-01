/** A small synchronous event bus with isolated listeners and easy cleanup. */
export class ThinkingEventBus {
  #listeners = new Map();
  #onError;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  on(event, listener) {
    if (typeof event !== "string" || typeof listener !== "function") {
      throw new TypeError("An event name and listener are required");
    }
    const listeners = this.#listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(event, listeners);
    return () => this.off(event, listener);
  }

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

  emit(event, payload) {
    const listeners = this.#listeners.get(event);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      try {
        listener(payload);
      } catch (error) {
        this.#onError(error, { event });
      }
    }
    const wildcard = this.#listeners.get("*");
    if (wildcard && event !== "*") {
      for (const listener of [...wildcard]) {
        try {
          listener({ event, payload });
        } catch (error) {
          this.#onError(error, { event: "*" });
        }
      }
    }
  }

  clear(event) {
    if (event === undefined) this.#listeners.clear();
    else this.#listeners.delete(event);
  }

  listenerCount(event) {
    return this.#listeners.get(event)?.size ?? 0;
  }
}
