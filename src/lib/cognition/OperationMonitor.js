/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * OperationMonitor — watches the live operation stream and reports high-level
 * operation phases (understanding, preparing, searching, reading, processing,
 * writing, executing, generating, verifying, completing) as concise public
 * activities. It never inspects or forwards private reasoning.
 */
import {
  createCognitionActivityId,
  normalizeCognitionActivity,
} from "./SharedHelpers.js";

/** The public phase labels, in the order the viewport may show them. */
const PHASE_LABELS = {
  understand: ["request", "Understanding the request"],
  prepare: ["plan", "Preparing the task"],
  search: ["search", "Searching the web"],
  inspect: ["source", "Inspecting sources"],
  read: ["file", "Reading documents"],
  process: ["process", "Processing information"],
  write: ["code", "Writing code"],
  execute: ["tool", "Executing tools"],
  generate: ["image", "Generating images"],
  verify: ["verify", "Verifying results"],
  complete: ["summary", "Completing operations"],
};

/** Build a phase activity with a stable, opaque id. */
export function operationActivity(phase, status = "progress", context = {}) {
  const entry = PHASE_LABELS[phase];
  if (!entry) return null;
  return normalizeCognitionActivity({
    id: createCognitionActivityId("operation", phase, context.id ?? ""),
    kind: entry[0],
    label: entry[1],
    status,
  });
}

/**
 * Monitor class: records the current phase and emits a started activity when
 * the phase changes, plus a completed activity when an operation finishes.
 * Keeps a bounded history so a long run cannot grow memory unbounded.
 */
export class OperationMonitor {
  #current = null;
  #history = [];
  #maximum;

  constructor({ maximum = 40 } = {}) {
    this.#maximum = Math.max(1, maximum);
  }

  /** Enter a phase; returns a started activity when the phase changes. */
  enter(phase, context = {}) {
    if (!PHASE_LABELS[phase]) return null;
    if (this.#current === phase) return null;
    this.#current = phase;
    const activity = operationActivity(phase, "started", context);
    this.#record(activity);
    return activity;
  }

  /** Mark the current phase as still in progress. */
  progress(phase, context = {}) {
    if (!PHASE_LABELS[phase]) return null;
    const activity = operationActivity(phase, "progress", context);
    this.#record(activity);
    return activity;
  }

  /** Mark the current phase complete and clear it. */
  complete(phase, context = {}) {
    if (!PHASE_LABELS[phase]) return null;
    const activity = operationActivity(phase, "completed", context);
    this.#record(activity);
    if (this.#current === phase) this.#current = null;
    return activity;
  }

  #record(activity) {
    if (!activity) return;
    this.#history.push(activity);
    if (this.#history.length > this.#maximum) this.#history.shift();
  }

  get current() {
    return this.#current;
  }

  get history() {
    return [...this.#history];
  }

  reset() {
    this.#current = null;
    this.#history = [];
  }

  dispose() {
    this.reset();
  }
}
