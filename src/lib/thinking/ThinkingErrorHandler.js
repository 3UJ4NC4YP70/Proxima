import { safeThinkingLabel } from "./ThinkingUtils.js";

const PUBLIC_CODES = new Set(["aborted", "timeout", "unavailable", "bad_response"]);

/** Convert failures to a safe public code without retaining provider details. */
export function toPublicThinkingError(error) {
  const candidate = error && typeof error === "object" && "code" in error ? error.code : error?.code;
  const code = PUBLIC_CODES.has(candidate) ? candidate : "unavailable";
  return { code, message: "Thinking could not continue" };
}

export class ThinkingErrorHandler {
  #onError;
  #lastError = null;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  handle(error, context = {}) {
    const publicError = toPublicThinkingError(error);
    this.#lastError = publicError;
    this.#onError(publicError, { operation: safeThinkingLabel(context.operation, 80) });
    return publicError;
  }

  get lastError() {
    return this.#lastError;
  }

  clear() {
    this.#lastError = null;
  }
}
