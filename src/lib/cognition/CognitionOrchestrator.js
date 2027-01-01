/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CognitionOrchestrator — the top-level entry point of the Cognition system.
 * It consumes raw SSE/AI events, normalises them, routes activity and summary
 * signals onto the ActivityRegistry, advances the SessionRegistry, tracks
 * concurrent tool execution through the ProcessingKernel, and attaches to an
 * async event iterable via the StreamCoordinator.
 *
 * It never creates or replaces an AI run: it only observes the existing
 * stream. Private reasoning is an explicit ignored event; only provider-owned
 * public summaries and whitelisted activities reach the viewport.
 */
import { SessionRegistry } from "./SessionRegistry.js";
import { SignalDispatcher } from "./SignalDispatcher.js";
import { ActivityRegistry } from "./ActivityRegistry.js";
import { StreamCoordinator } from "./StreamCoordinator.js";
import { ProcessingKernel } from "./ProcessingKernel.js";
import { normalizeCognitionEvent } from "./ActivityResolver.js";
import { FailureRecovery } from "./FailureRecovery.js";
import { DiagnosticLogger } from "./DiagnosticLogger.js";
import { ResourceController } from "./ResourceController.js";

/** Consumes existing AI/SSE events; it never creates or replaces an AI run. */
export class CognitionOrchestrator {
  #registry;
  #dispatcher;
  #activities;
  #kernels = new Map();
  #cleanup = new ResourceController();
  #errorHandler;
  #logger;
  #streams = new Map();
  #disposed = false;

  constructor({
    registry = new SessionRegistry(),
    dispatcher = new SignalDispatcher(),
    activityRegistry,
    errorHandler = new FailureRecovery(),
    logger = new DiagnosticLogger(),
  } = {}) {
    this.#registry = registry;
    this.#dispatcher = dispatcher;
    this.#activities = activityRegistry ?? new ActivityRegistry({ bus: dispatcher });
    this.#errorHandler = errorHandler;
    this.#logger = logger;

    // Route published activity/summary/reasoning signals into the matching session.
    this.#dispatcher.on("activity", ({ sessionId, activity }) => {
      if (sessionId == null) return;
      this.#routeActivity(sessionId, activity);
    });
    this.#dispatcher.on("summary", ({ sessionId, text }) => {
      if (sessionId == null) return;
      this.#routeSummary(sessionId, text);
    });
    this.#dispatcher.on("reasoning", ({ sessionId, text }) => {
      if (sessionId == null) return;
      this.#routeReasoning(sessionId, text);
    });
  }

  #ensureKernel(sessionId) {
    const id = sessionId ?? "default";
    let kernel = this.#kernels.get(id);
    if (!kernel) {
      kernel = new ProcessingKernel();
      this.#kernels.set(id, kernel);
    }
    return kernel;
  }

  #routeActivity(sessionId, activity) {
    const session = this.#registry.get(sessionId);
    if (!session || ["complete", "cancelled", "error"].includes(session.state.status)) return;
    this.#ensureKernel(sessionId).track(activity);
    // Re-publish through the session so the snapshot carries the activity.
    session.ingest({ type: "activity", activity });
  }

  #routeSummary(sessionId, text) {
    const session = this.#registry.get(sessionId);
    if (!session || ["complete", "cancelled", "error"].includes(session.state.status)) return;
    session.ingest({ type: "summary", text });
  }

  #routeReasoning(sessionId, text) {
    const session = this.#registry.get(sessionId);
    if (!session || ["complete", "cancelled", "error"].includes(session.state.status)) return;
    session.ingest({ type: "reasoning", text });
  }

  /** Begin a session and return its initial snapshot. */
  start(sessionId = "default", details = {}) {
    return this.#registry.start(sessionId, details);
  }

  /** Normalise and apply a single raw event. Returns the normalised event. */
  handleEvent(event, { sessionId = "default" } = {}) {
    if (this.#disposed) return null;
    const normalized = normalizeCognitionEvent(event);
    if (!normalized) return null;
    this.#logger.debug(normalized.type, { sessionId });
    const id = sessionId ?? "default";
    switch (normalized.type) {
      case "start":
        this.#registry.start(id, normalized);
        break;
      case "activity":
        this.#activities.publish(normalized.activity, { sessionId: id });
        break;
      case "summary":
        this.#activities.publishSummary(normalized.text, { sessionId: id });
        break;
      case "reasoning":
        this.#activities.publishReasoning(normalized.text, { sessionId: id });
        break;
      case "respond":
        this.#registry.ingest({ type: "respond" }, id);
        break;
      case "complete":
        this.#registry.ingest(normalized, id);
        break;
      case "error":
        this.#registry.ingest(normalized, id);
        break;
      case "cancel":
        this.#registry.ingest(normalized, id);
        break;
      case "status":
        if (normalized.state === "responding") this.#registry.ingest({ type: "respond" }, id);
        break;
      default:
        break;
    }
    return normalized;
  }

  /** Attach to an async event iterable, feeding every event into the pipeline. */
  async attach(iterable, { sessionId = "default", signal } = {}) {
    if (this.#disposed) throw new Error("CognitionOrchestrator is disposed");
    const id = sessionId ?? "default";
    this.#registry.start(id);
    const manager = new StreamCoordinator({
      onEvent: (event) => this.handleEvent(event, { sessionId: id }),
      onError: (error) => this.#errorHandler.handle(error, { operation: "stream" }),
    });
    this.#streams.set(id, manager);
    this.#cleanup.add(() => manager.cancel());

    let removeAbortCleanup = () => {};
    if (signal) {
      const abort = () => this.cancel(id);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
      removeAbortCleanup = this.#cleanup.add(() =>
        signal.removeEventListener("abort", abort),
      );
    }

    try {
      await manager.attach(iterable);
      return this.#registry.getSnapshot(id);
    } catch (error) {
      const publicError = this.#errorHandler.handle(error, { operation: "stream" });
      this.#registry.ingest({ type: "error", ...publicError }, id);
      return this.#registry.getSnapshot(id);
    } finally {
      this.#streams.delete(id);
      manager.cancel();
      removeAbortCleanup();
    }
  }

  /** Cancel an in-flight session and its stream. */
  cancel(sessionId = "default") {
    this.#streams.get(sessionId)?.cancel();
    return this.#registry.cancel(sessionId);
  }

  getSnapshot(sessionId = "default") {
    return this.#registry.getSnapshot(sessionId);
  }

  subscribe(sessionId, listener) {
    return this.#registry.subscribe(sessionId, listener);
  }

  /** Fully dispose the orchestrator and all of its resources. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const manager of this.#streams.values()) manager.cancel();
    this.#streams.clear();
    this.#cleanup.disposeAll();
    this.#registry.dispose();
    this.#activities.dispose();
    this.#dispatcher.dispose();
    this.#errorHandler.clear();
    this.#logger.dispose();
    for (const kernel of this.#kernels.values()) kernel.dispose();
    this.#kernels.clear();
  }

  get registry() {
    return this.#registry;
  }

  get activities() {
    return this.#activities;
  }
}
