/** Bounded FIFO used to coalesce bursts without retaining an unbounded stream. */
export class ThinkingQueue {
  #items = [];
  #limit;

  constructor({ limit = 100 } = {}) {
    this.#limit = Math.max(1, Math.floor(limit));
  }

  push(item) {
    this.#items.push(item);
    if (this.#items.length > this.#limit) this.#items.splice(0, this.#items.length - this.#limit);
    return item;
  }

  shift() {
    return this.#items.shift();
  }

  peek() {
    return this.#items[0];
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
}
