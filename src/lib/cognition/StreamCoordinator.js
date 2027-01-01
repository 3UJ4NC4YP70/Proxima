/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * StreamCoordinator — adapts an async event iterable (the SSE stream) into
 * the Cognition event pipeline without taking ownership of the AI stream.
 *
 * It supports cancellation: cancelling closes the underlying iterator via
 * its return() hook so a aborted reply releases its network resources
 * promptly instead of waiting for the server to finish.
 */
export class StreamCoordinator {
  #onEvent;
  #onError;
  #cancelled = false;
  #cancelNotify = null;
  #iterator = null;
  #closedIterators = new WeakSet();

  constructor({ onEvent, onError }) {
    if (typeof onEvent !== "function") throw new TypeError("onEvent is required");
    this.#onEvent = onEvent;
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  /** Forward a single event to the pipeline. Returns false when cancelled. */
  ingest(event) {
    if (this.#cancelled || !event || typeof event !== "object") return false;
    try {
      this.#onEvent(event);
      return true;
    } catch (error) {
      this.#onError(error);
      return false;
    }
  }

  #close(iterator) {
    if (!iterator || this.#closedIterators.has(iterator)) return;
    this.#closedIterators.add(iterator);
    if (typeof iterator.return !== "function") return;
    try {
      const result = iterator.return();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // The underlying AI stream may already be closed.
    }
  }

  /** Consume an async iterable, invoking onEvent for each value. */
  async attach(iterable) {
    if (!iterable || typeof iterable[Symbol.asyncIterator] !== "function") {
      throw new TypeError("An async iterable is required");
    }
    if (this.#cancelled) return;

    const iterator = iterable[Symbol.asyncIterator]();
    this.#iterator = iterator;
    let notifyCancel;
    const cancelled = new Promise((resolve) => {
      notifyCancel = resolve;
    });
    this.#cancelNotify = notifyCancel;
    let completed = false;

    try {
      while (!this.#cancelled) {
        const next = iterator.next();
        const result = await Promise.race([
          next.then(
            (value) => ({ kind: "next", value }),
            (error) => ({ kind: "error", error }),
          ),
          cancelled.then(() => ({ kind: "cancelled" })),
        ]);
        if (result.kind === "cancelled" || this.#cancelled) return;
        if (result.kind === "error") throw result.error;
        if (result.value.done) {
          completed = true;
          return;
        }
        this.ingest(result.value.value);
      }
    } finally {
      this.#cancelNotify = null;
      this.#iterator = null;
      if (!completed) this.#close(iterator);
    }
  }

  /** Cancel consumption and release the underlying iterator. */
  cancel() {
    if (this.#cancelled) return;
    this.#cancelled = true;
    this.#cancelNotify?.();
    this.#close(this.#iterator);
  }

  get cancelled() {
    return this.#cancelled;
  }

  dispose() {
    this.cancel();
  }
}
