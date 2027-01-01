import { resolveThinkingConfig } from "./ThinkingConfig.js";
import { ThinkingEventBus } from "./ThinkingEventBus.js";
import { ThinkingEventManager } from "./ThinkingEventManager.js";
import { ThinkingExecutionTracker } from "./ThinkingExecutionTracker.js";
import { ThinkingLifecycle } from "./ThinkingLifecycle.js";
import { ThinkingMemoryManager } from "./ThinkingMemoryManager.js";
import { ThinkingProgressTracker } from "./ThinkingProgressTracker.js";
import { ThinkingSession } from "./ThinkingSession.js";

/** Coordinates independent sessions while keeping all UI events on one bus. */
export class ThinkingController {
  #config;
  #bus;
  #events;
  #sessions = new Map();
  #lifecycles = new Map();
  #listeners = new Map();
  #progress = new Map();
  #execution = new Map();
  #memory;
  #now;

  constructor({ config = {}, bus, eventManager, now = Date.now } = {}) {
    this.#config = resolveThinkingConfig(config);
    this.#bus = bus ?? eventManager?.bus ?? new ThinkingEventBus();
    this.#events = eventManager ?? new ThinkingEventManager({ bus: this.#bus });
    this.#memory = new ThinkingMemoryManager({
      maximum: this.#config.maxActivities,
      summaryCharacters: this.#config.maxSummaryCharacters,
    });
    this.#now = now;
    this.#bus.on("activity", ({ sessionId, activity }) => {
      if (sessionId !== null && sessionId !== undefined) this.#routeActivity(sessionId, activity);
    });
    this.#bus.on("summary", ({ sessionId, text }) => {
      if (sessionId !== null && sessionId !== undefined) this.#routeSummary(sessionId, text);
    });
  }

  #ensureSession(sessionId) {
    const id = sessionId ?? "default";
    let session = this.#sessions.get(id);
    if (!session) {
      const lifecycle = new ThinkingLifecycle();
      session = new ThinkingSession({
        id,
        tickMs: this.#config.tickMs,
        now: this.#now,
        onChange: () => this.#notify(id),
      });
      this.#sessions.set(id, session);
      this.#lifecycles.set(id, lifecycle);
    }
    if (!this.#progress.has(id)) {
      this.#progress.set(
        id,
        new ThinkingProgressTracker({ maximum: this.#config.maxActivities }),
      );
    }
    if (!this.#execution.has(id)) this.#execution.set(id, new ThinkingExecutionTracker());
    return session;
  }

  #notify(sessionId) {
    const listeners = this.#listeners.get(sessionId);
    if (!listeners) return;
    const snapshot = this.getSnapshot(sessionId);
    for (const listener of [...listeners]) {
      try {
        listener(snapshot);
      } catch {
        // A view unsubscribing must not interrupt event processing.
      }
    }
  }

  #routeActivity(sessionId, activity) {
    const session = this.#ensureSession(sessionId);
    if (["complete", "cancelled", "error"].includes(session.state.status)) return;
    this.#progress.get(sessionId).update(activity);
    this.#execution.get(sessionId).track(activity);
    session.ingest({ type: "activity", activity });
  }

  #routeSummary(sessionId, text) {
    const session = this.#ensureSession(sessionId);
    if (["complete", "cancelled", "error"].includes(session.state.status)) return;
    session.ingest({ type: "summary", text, maximum: this.#config.maxSummaryCharacters });
  }

  startSession(sessionId = "default", details = {}) {
    const id = sessionId ?? "default";
    const existing = this.#sessions.get(id);
    if (
      existing &&
      ["complete", "cancelled", "error"].includes(existing.state.status)
    ) {
      existing.dispose();
      this.#sessions.delete(id);
      this.#lifecycles.get(id)?.dispose();
      this.#lifecycles.delete(id);
      this.#progress.get(id)?.dispose();
      this.#execution.get(id)?.dispose();
      this.#progress.delete(id);
      this.#execution.delete(id);
      this.#events.clearSession(id);
    }
    const session = this.#ensureSession(id);
    if (session.state.status === "idle") session.start(details);
    return this.getSnapshot(id);
  }

  ingest(event, sessionId = "default") {
    if (!event || typeof event.type !== "string") return this.getSnapshot(sessionId);
    const id = sessionId ?? "default";
    if (event.type === "activity") {
      this.#events.publish(event.activity, { sessionId: id });
      return this.getSnapshot(id);
    }
    if (event.type === "summary") {
      this.#events.publishSummary(event.text, { sessionId: id });
      return this.getSnapshot(id);
    }
    if (event.type === "start") return this.startSession(id);
    const session = this.#ensureSession(id);
    if (event.type === "complete") session.complete(event);
    else if (event.type === "error") session.fail(event);
    else if (event.type === "cancel") session.cancel();
    else session.ingest(event);
    if (event.type === "cancel") this.#lifecycles.get(id)?.cancel();
    return this.getSnapshot(id);
  }

  getSession(sessionId = "default") {
    return this.#sessions.get(sessionId) ?? null;
  }

  getSnapshot(sessionId = "default") {
    const id = sessionId ?? "default";
    const session = this.#sessions.get(id);
    const progress = this.#progress.get(id)?.snapshot() ?? {
      activities: [],
      current: null,
      counts: {},
      total: 0,
    };
    const execution = this.#execution.get(id)?.snapshot() ?? {
      activeToolIds: [],
      activeCount: 0,
      calls: [],
    };
    if (!session) {
      return {
        sessionId: id,
        status: "idle",
        activities: [],
        summary: "",
        startedAt: null,
        endedAt: null,
        elapsedMs: 0,
        error: null,
        revision: 0,
        activeToolIds: [],
        progress,
        execution,
      };
    }
    return this.#memory.compact({
      ...session.getSnapshot(),
      progress,
      execution,
    });
  }

  subscribe(sessionId, listener) {
    const id = sessionId ?? "default";
    if (typeof listener !== "function") return () => {};
    const listeners = this.#listeners.get(id) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(id, listeners);
    listener(this.getSnapshot(id));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(id);
    };
  }

  cancelSession(sessionId = "default") {
    const id = sessionId ?? "default";
    const session = this.#sessions.get(id);
    if (!session) return this.getSnapshot(id);
    session.cancel();
    this.#lifecycles.get(id)?.cancel();
    return this.getSnapshot(id);
  }

  removeSession(sessionId = "default") {
    const id = sessionId ?? "default";
    this.#sessions.get(id)?.dispose();
    this.#lifecycles.get(id)?.dispose();
    this.#progress.get(id)?.dispose();
    this.#execution.get(id)?.dispose();
    this.#sessions.delete(id);
    this.#lifecycles.delete(id);
    this.#progress.delete(id);
    this.#execution.delete(id);
    this.#listeners.delete(id);
    this.#events.clearSession(id);
  }

  dispose() {
    for (const session of this.#sessions.values()) session.dispose();
    for (const lifecycle of this.#lifecycles.values()) lifecycle.dispose();
    for (const tracker of this.#progress.values()) tracker.dispose();
    for (const tracker of this.#execution.values()) tracker.dispose();
    this.#sessions.clear();
    this.#lifecycles.clear();
    this.#listeners.clear();
    this.#progress.clear();
    this.#execution.clear();
    this.#bus.clear();
    this.#events.clear();
    this.#memory.dispose();
  }

  get bus() {
    return this.#bus;
  }
}
