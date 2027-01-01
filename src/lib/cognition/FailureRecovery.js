/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * FailureRecovery — converts failures into a safe public code without
 * retaining provider details, prompts or responses. The viewport only ever
 * sees a bounded, user-safe message.
 */
import { safeCognitionLabel } from "./SharedHelpers.js";

const PUBLIC_CODES = new Set([
  "aborted",
  "timeout",
  "unavailable",
  "bad_response",
  "sandbox_failed",
  "sandbox_not_configured",
  "repository_failed",
]);

/** Convert a failure to a safe public code without retaining provider details. */
export function toPublicCognitionError(error) {
  const candidate =
    error && typeof error === "object" && "code" in error ? error.code : error?.code;
  const code = PUBLIC_CODES.has(candidate) ? candidate : "unavailable";
  return { code, message: "Thinking could not continue" };
}

/** Class wrapper that records the last error and notifies an optional hook. */
export class FailureRecovery {
  #onError;
  #lastError = null;

  constructor({ onError } = {}) {
    this.#onError = typeof onError === "function" ? onError : () => {};
  }

  handle(error, context = {}) {
    const publicError = toPublicCognitionError(error);
    this.#lastError = publicError;
    this.#onError(publicError, {
      operation: safeCognitionLabel(context.operation, 80),
    });
    return publicError;
  }

  get lastError() {
    return this.#lastError;
  }

  clear() {
    this.#lastError = null;
  }

  dispose() {
    this.clear();
  }
}
