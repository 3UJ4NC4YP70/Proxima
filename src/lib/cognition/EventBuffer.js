/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * EventBuffer — a bounded FIFO used to coalesce bursts of events without
 * retaining an unbounded stream. When the buffer overflows, the oldest
 * entries are dropped so memory stays flat during a long, chatty run.
 */
export class EventBuffer {
  #items = [];
  #limit;

  constructor({ limit = 100 } = {}) {
    this.#limit = Math.max(1, Math.floor(limit));
  }

  push(item) {
    this.#items.push(item);
    if (this.#items.length > this.#limit) {
      this.#items.splice(0, this.#items.length - this.#limit);
    }
    return item;
  }

  shift() {
    return this.#items.shift();
  }

  peek() {
    return this.#items[0];
  }

  /** Remove and return every buffered item, oldest first. */
  drain() {
    const items = this.#items;
    this.#items = [];
    return items;
  }

  clear() {
    this.#items = [];
  }

  toArray() {
    return [...this.#items];
  }

  get size() {
    return this.#items.length;
  }

  get isEmpty() {
    return this.#items.length === 0;
  }

  get isFull() {
    return this.#items.length >= this.#limit;
  }
}
