/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Collects streamed text and hands it to React in small, steady pieces.
 *
 * The AI can send dozens of pieces per second, often in bursts. Re-rendering
 * for every piece wastes battery and drops frames; passing a whole burst
 * through at once makes the reply jump. This queue reveals at most a few
 * characters every ~33ms, and speeds up when a large burst arrives, so the
 * words flow steadily without ever falling far behind the model.
 */
/**
 * Steady ~30fps cadence (33ms tick). Committing at 60fps meant re-rendering
 * the list, re-parsing the live markdown block and re-measuring heights
 * sixty times a second — the main source of streaming jank on phones.
 * Thirty commits a second still reads as a smooth typewriter.
 */
const TICK_MS = 33;
/** Normal reveal rate: ~28 chars / 33ms (~850 chars/sec, same flow, half the work). */
const NORMAL_CHARS = 28;
/** Larger chunks glide smoothly over multiple frames instead of dumping all at once. */
const BUSY_CHARS = 32;
const FLOOD_CHARS = 72;
const BUSY_AT = 160;
const FLOOD_AT = 560;

export class FrameBatcher {
  private pending = "";
  private frame: number | null = null;

  constructor(
    private readonly onFlush: (text: string) => void,
    private readonly schedule: (cb: () => void) => number = (cb) =>
      setTimeout(cb, TICK_MS) as unknown as number,
    private readonly cancel: (id: number) => void = (id) => clearTimeout(id),
  ) {}

  get pendingLength(): number {
    return this.pending.length;
  }

  push(text: string) {
    if (!text) return;
    this.pending += text;
    this.arm();
  }

  /** Sends anything waiting right now (call before "done"/"error"). */
  flush() {
    if (this.frame !== null) {
      this.cancel(this.frame);
      this.frame = null;
    }
    if (!this.pending) return;
    const text = this.pending;
    this.pending = "";
    this.onFlush(text);
  }

  dispose() {
    if (this.frame !== null) this.cancel(this.frame);
    this.frame = null;
    this.pending = "";
  }

  private arm() {
    if (this.frame !== null || !this.pending) return;
    this.frame = this.schedule(() => this.tick());
  }

  private tick() {
    this.frame = null;
    this.emitNext();
    this.arm();
  }

  private emitNext(draining = false) {
    if (!this.pending) return;
    const size = this.pending.length;
    const regularLimit =
      size >= FLOOD_AT ? FLOOD_CHARS : size >= BUSY_AT ? BUSY_CHARS : NORMAL_CHARS;
    // A terminal event should not dump a large burst at once. Drain it over a
    // handful of frames, accelerating large bursts so completion stays snappy.
    const limit = draining
      ? Math.max(regularLimit, Math.ceil(size / 8))
      : regularLimit;
    const text = this.pending.slice(0, limit);
    this.pending = this.pending.slice(limit);
    this.onFlush(text);
  }

  /**
   * Reveal pending text in small updates before reporting completion. Unlike
   * flush(), this preserves the typewriter cadence instead of jumping to the
   * final reply when a provider sends the whole answer in one event.
   */
  async drain(): Promise<void> {
    if (this.frame !== null) {
      this.cancel(this.frame);
      this.frame = null;
    }
    while (this.pending) {
      await new Promise<void>((resolve) => {
        this.frame = this.schedule(() => {
          this.frame = null;
          this.emitNext(true);
          resolve();
        });
      });
    }
  }
}
