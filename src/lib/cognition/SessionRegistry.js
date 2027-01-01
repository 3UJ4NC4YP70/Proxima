/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * SessionRegistry — owns one Cognition session per id: its store state, its
 * ticking clock and its lifecycle handle. Sessions are fully independent, so
 * concurrent replies never share activity history, elapsed time or tool
 * tracking.
 *
 * The registry is the only place that schedules the per-session interval;
 * disposing a session clears its timer and detaches its listeners.
 */
import { createCognitionState, cognitionReducer, selectCognitionSnapshot } from "./CognitionStore.js";
import { ExecutionLifecycle } from "./ExecutionLifecycle.js";

/** One independent session: an immutable store, a ticking clock, a lifecycle. */
export class CognitionSession {
  #timer = null;
  #now;
  #onChange;
  #snapshot;

  constructor({ id, startedAt = null, tickMs = 1_000, now = Date.now, onChange } = {}) {
    this.id = id;
    this.tickMs = tickMs;
    this.#now = now;
    this.#onChange = typeof onChange === "function" ? onChange : () => {};
    this.state = createCognitionState({ sessionId: id, startedAt });
    this.#snapshot = selectCognitionSnapshot(this.state, this.#now());
  }

  /** Begin the session clock and mark the store as thinking. */
  start(details = {}) {
    if (this.#timer !== null) return;
    this.ingest({ type: "start", startedAt: details.startedAt ?? this.#now() });
    this.#timer = globalThis.setInterval(() => this.tick(), this.tickMs);
  }

  /** Recompute elapsed time and notify subscribers. */
  tick() {
    this.#snapshot = selectCognitionSnapshot(this.state, this.#now());
    this.#onChange(this.#snapshot);
  }

  /** Apply a normalised event and notify subscribers if the state changed. */
  ingest(event) {
    const next = cognitionReducer(this.state, { ...event, now: this.#now() });
    if (next === this.state) return this.#snapshot;
    this.state = next;
    this.#snapshot = selectCognitionSnapshot(this.state, this.#now());
    this.#onChange(this.#snapshot);
    return this.#snapshot;
  }

  respond() {
    return this.ingest({ type: "respond" });
  }

  complete(details = {}) {
    this.#stopTimer();
    return this.ingest({ type: "complete", ...details });
  }

  fail(details = {}) {
    this.#stopTimer();
    return this.ingest({ type: "error", ...details });
  }

  cancel() {
    this.#stopTimer();
    return this.ingest({ type: "cancel" });
  }

  reset(startedAt = null) {
    this.#stopTimer();
    return this.ingest({ type: "reset", startedAt });
  }

  #stopTimer() {
    if (this.#timer !== null) {
      globalThis.clearInterval(this.#timer);
      this.#timer = null;
    }
  }

  getSnapshot() {
    return this.#snapshot;
  }

  /**
   * Subscribe to this session's snapshots. The listener is called immediately
   * with the current snapshot and on every subsequent change. Returns an
   * unsubscribe function.
   */
  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    const previous = this.#onChange;
    let active = true;
    const wrapped = (snapshot) => {
      if (!active) return;
      listener(snapshot);
    };
    this.#onChange = (snapshot) => {
      previous(snapshot);
      wrapped(snapshot);
    };
    listener(this.#snapshot);
    return () => {
      active = false;
      this.#onChange = previous;
    };
  }

  dispose() {
    this.#stopTimer();
    this.#onChange = () => {};
  }
}

/** Creates, tracks and disposes Cognition sessions by id. */
export class SessionRegistry {
  #sessions = new Map();
  #lifecycles = new Map();
  #config;
  #now;

  constructor({ tickMs = 1_000, now = Date.now } = {}) {
    this.#config = { tickMs };
    this.#now = now;
  }

  #ensure(sessionId) {
    const id = sessionId ?? "default";
    let session = this.#sessions.get(id);
    if (!session) {
      const lifecycle = new ExecutionLifecycle();
      session = new CognitionSession({
        id,
        tickMs: this.#config.tickMs,
        now: this.#now,
        onChange: () => {},
      });
      this.#sessions.set(id, session);
      this.#lifecycles.set(id, lifecycle);
    }
    return session;
  }

  /** Start (or restart) a session and return its initial snapshot. */
  start(sessionId = "default", details = {}) {
    const id = sessionId ?? "default";
    const existing = this.#sessions.get(id);
    if (
      existing &&
      ["complete", "cancelled", "error"].includes(existing.state.status)
    ) {
      this.remove(id);
    }
    const session = this.#ensure(id);
    if (session.state.status === "idle") session.start(details);
    return session.getSnapshot();
  }

  /** Apply a normalised event to a session, returning the new snapshot. */
  ingest(event, sessionId = "default") {
    if (!event || typeof event.type !== "string") {
      return this.getSnapshot(sessionId);
    }
    const id = sessionId ?? "default";
    if (event.type === "start") return this.start(id);
    const session = this.#ensure(id);
    if (event.type === "complete") session.complete(event);
    else if (event.type === "error") session.fail(event);
    else if (event.type === "cancel") {
      session.cancel();
      this.#lifecycles.get(id)?.cancel();
    } else session.ingest(event);
    return session.getSnapshot();
  }

  get(sessionId = "default") {
    return this.#sessions.get(sessionId ?? "default") ?? null;
  }

  getSnapshot(sessionId = "default") {
    const session = this.#sessions.get(sessionId ?? "default");
    if (!session) {
      return {
        sessionId: sessionId ?? "default",
        status: "idle",
        activities: [],
        summary: "",
        startedAt: null,
        endedAt: null,
        elapsedMs: 0,
        error: null,
        revision: 0,
        activeToolIds: [],
      };
    }
    return session.getSnapshot();
  }

  /** Subscribe to a session's snapshots. Calls the listener immediately. */
  subscribe(sessionId, listener) {
    const id = sessionId ?? "default";
    if (typeof listener !== "function") return () => {};
    const session = this.#ensure(id);
    return session.subscribe(listener);
  }

  cancel(sessionId = "default") {
    const id = sessionId ?? "default";
    const session = this.#sessions.get(id);
    if (!session) return this.getSnapshot(id);
    session.cancel();
    this.#lifecycles.get(id)?.cancel();
    return session.getSnapshot();
  }

  /** Fully dispose a session and all of its resources. */
  remove(sessionId = "default") {
    const id = sessionId ?? "default";
    this.#sessions.get(id)?.dispose();
    this.#lifecycles.get(id)?.dispose();
    this.#sessions.delete(id);
    this.#lifecycles.delete(id);
  }

  dispose() {
    for (const session of this.#sessions.values()) session.dispose();
    for (const lifecycle of this.#lifecycles.values()) lifecycle.dispose();
    this.#sessions.clear();
    this.#lifecycles.clear();
  }
}
