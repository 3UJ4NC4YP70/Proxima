/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { randomUUID } from "node:crypto";

const IDLE_TIMEOUT_MS = 30 * 60_000;
const MAX_SESSIONS = 100;

type ExecutionSession = {
  id: string;
  key: string;
  controller: AbortController;
  expiresAt: number;
};

const sessions = new Map<string, ExecutionSession>();

function prune(): void {
  const now = Date.now();
  for (const [key, session] of sessions) {
    if (session.expiresAt <= now || session.controller.signal.aborted) sessions.delete(key);
  }
}

/** Start one cancellable command per owner/workspace. No client container id is trusted. */
export function startExecutionSession(
  key: string,
  parentSignal?: AbortSignal,
): { id: string; signal: AbortSignal; done: () => void } {
  prune();
  if (sessions.has(key)) throw new Error("A command is already running in this workspace.");
  if (sessions.size >= MAX_SESSIONS) throw new Error("Too many active execution sessions.");
  const controller = new AbortController();
  const id = randomUUID();
  const session: ExecutionSession = { id, key, controller, expiresAt: Date.now() + IDLE_TIMEOUT_MS };
  sessions.set(key, session);
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  if (parentSignal?.aborted) onParentAbort();
  return {
    id,
    signal: controller.signal,
    done: () => {
      parentSignal?.removeEventListener("abort", onParentAbort);
      if (sessions.get(key)?.id === id) sessions.delete(key);
    },
  };
}

export function cancelExecutionSession(key: string, executionId?: string): boolean {
  const session = sessions.get(key);
  if (!session || (executionId && session.id !== executionId)) return false;
  session.controller.abort(new Error("Command cancelled by the user."));
  sessions.delete(key);
  return true;
}

export function activeExecutionSessionCount(): number {
  prune();
  return sessions.size;
}
