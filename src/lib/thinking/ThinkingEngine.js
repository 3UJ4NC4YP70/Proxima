import { ThinkingController } from "./ThinkingController.js";
import { ThinkingCleanup } from "./ThinkingCleanup.js";
import { ThinkingErrorHandler } from "./ThinkingErrorHandler.js";
import { ThinkingLogger } from "./ThinkingLogger.js";
import { ThinkingPerformance } from "./ThinkingPerformance.js";
import { ThinkingStreamManager } from "./ThinkingStreamManager.js";
import { normalizeThinkingEvent } from "./ThinkingResponseBridge.js";

/** Consumes existing AI/SSE events; it never creates or replaces an AI run. */
export class ThinkingEngine {
  #controller;
  #cleanup = new ThinkingCleanup();
  #errorHandler;
  #logger;
  #performance;
  #streams = new Map();
  #disposed = false;

  constructor({
    controller = new ThinkingController(),
    errorHandler = new ThinkingErrorHandler(),
    logger = new ThinkingLogger(),
    performance = new ThinkingPerformance(),
  } = {}) {
    this.#controller = controller;
    this.#errorHandler = errorHandler;
    this.#logger = logger;
    this.#performance = performance;
  }

  start(sessionId = "default", details = {}) {
    return this.#controller.startSession(sessionId, details);
  }

  handleEvent(event, { sessionId = "default" } = {}) {
    if (this.#disposed) return null;
    const normalized = normalizeThinkingEvent(event);
    if (!normalized) return null;
    this.#logger.debug(normalized.type, { sessionId });
    switch (normalized.type) {
      case "start":
        this.#controller.startSession(sessionId, normalized);
        break;
      case "activity":
      case "summary":
      case "respond":
      case "complete":
      case "error":
      case "cancel":
        this.#controller.ingest(normalized, sessionId);
        break;
      case "status":
        if (normalized.state === "responding") this.#controller.ingest({ type: "respond" }, sessionId);
        break;
      default:
        break;
    }
    return normalized;
  }

  async attach(iterable, { sessionId = "default", signal } = {}) {
    if (this.#disposed) throw new Error("ThinkingEngine is disposed");
    const id = sessionId ?? "default";
    this.#controller.startSession(id);
    const manager = new ThinkingStreamManager({
      onEvent: (event) => this.handleEvent(event, { sessionId: id }),
      onError: (error) => this.#errorHandler.handle(error, { operation: "stream" }),
    });
    this.#streams.set(id, manager);
    const removeManagerCleanup = this.#cleanup.add(() => manager.cancel());
    let removeAbortCleanup = () => {};
    if (signal) {
      const abort = () => this.cancel(id);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
      removeAbortCleanup = this.#cleanup.add(() =>
        signal.removeEventListener("abort", abort),
      );
    }
    this.#performance.mark(`stream:${id}`);
    try {
      await manager.attach(iterable);
      this.#performance.measure(`stream:${id}`);
      return this.#controller.getSnapshot(id);
    } catch (error) {
      const publicError = this.#errorHandler.handle(error, { operation: "stream" });
      this.#controller.ingest({ type: "error", ...publicError }, id);
      return this.#controller.getSnapshot(id);
    } finally {
      this.#streams.delete(id);
      manager.cancel();
      removeManagerCleanup();
      removeAbortCleanup();
    }
  }

  cancel(sessionId = "default") {
    this.#streams.get(sessionId)?.cancel();
    return this.#controller.cancelSession(sessionId);
  }

  getSnapshot(sessionId = "default") {
    return this.#controller.getSnapshot(sessionId);
  }

  subscribe(sessionId, listener) {
    return this.#controller.subscribe(sessionId, listener);
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const manager of this.#streams.values()) manager.cancel();
    this.#streams.clear();
    this.#cleanup.disposeAll();
    this.#controller.dispose();
    this.#errorHandler.clear();
    this.#logger.dispose();
    this.#performance.dispose();
  }

  get controller() {
    return this.#controller;
  }
}
