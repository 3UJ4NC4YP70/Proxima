/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * Server-owned, safe milestones for the Thinking viewport.
 *
 * These labels describe activity observed by the chat runner; they are not
 * model reasoning and are never derived from provider text.
 */
export const THINKING_STEPS = [
  "Understanding the request",
  "Working through the approach",
  "Preparing the answer",
] as const;

export type ThinkingStep = {
  step: number;
  total: number;
  label: (typeof THINKING_STEPS)[number];
};

export function getThinkingStep(step: number): ThinkingStep | undefined {
  if (!Number.isInteger(step) || step < 1 || step > THINKING_STEPS.length) return undefined;
  return {
    step,
    total: THINKING_STEPS.length,
    label: THINKING_STEPS[step - 1]!,
  };
}

/**
 * Emits observed safe milestones once, in order. Reasoning deltas are used
 * only as activity signals; their text is deliberately never read or forwarded.
 */
export class ThinkingStepProgress {
  private current = 0;

  constructor(private readonly emit?: (step: ThinkingStep) => void) {}

  start(): void {
    this.advance(1);
  }

  noteReasoning(): void {
    if (this.current === 0) this.start();
    if (this.current === 1) this.advance(2);
  }

  noteAnswer(): void {
    // A text-only provider may not expose a reasoning delta. Do not invent a
    // middle milestone; the observed answer transition is enough.
    if (this.current === 0) this.start();
    if (this.current < 3) this.advance(3);
  }

  private advance(step: number): void {
    const next = getThinkingStep(step);
    if (!next || step <= this.current) return;
    this.current = step;
    this.emit?.(next);
  }
}
