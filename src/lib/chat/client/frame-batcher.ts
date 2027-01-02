/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Collects streamed text and replays it at a slow, steady pace.
 *
 * Dumping whatever the model sent (or holding it back for whole
 * sentences) both feel wrong: bursts land as jumps, held sentences
 * arrive late. So this queue is a paced reader instead. It banks a
 * small character budget every tick (~600 chars/sec) and spends it
 * on whole lines first — a line lands intact once the budget covers
 * it (a slight overshoot is allowed so typical lines keep a calm
 * ~100ms cadence), while partial or overlong lines flow in small
 * word-snapped slices. When the model gets far ahead the pace
 * quickens; at stream end, drain() replays the remainder at that
 * quicker pace instead of dumping it. One onFlush per tick means
 * the list re-renders at most ~30 times a second, and the steady
 * drip gives the scroll-follow something smooth to track.
 */
const TICK_MS = 33;
/** Characters of reveal budget banked per tick (≈600 chars/sec). */
const RATE_TICK = 20;
/** Maximum banked budget on the normal path (prevents idle bursts). */
const RATE_CAP = 48;
/** Past this much pending text the reader quickens to catch up. */
const CATCHUP_AT = 1200;
const CATCH_RATE = 56;
const CATCH_CAP = 120;
/** Drain pace at stream end: brisk, but still stepped, never dumped. */
const DRAIN_RATE = 72;
const DRAIN_CAP = 160;
/** A line may overshoot the budget by this much and still land whole. */
const LINE_SLACK = 24;
/** Partial/overlong lines flow in slices no larger than this. */
const SLICE_MAX = 72;
/** …and never smaller than this, so text keeps visibly moving. */
const MIN_SLICE = 14;

type Piece = { chunk: string; partial: boolean };

/**
 * The next piece to reveal. A complete line that the budget (plus
 * slack) covers lands whole; a complete line the budget will cover
 * soon is held for its turn; anything else (partial line, or a line
 * longer than this pace can ever bank) flows as a word-snapped slice.
 */
function takePaced(pending: string, budget: number, cap: number): Piece | null {
  const nl = pending.indexOf("\n");
  if (nl !== -1) {
    const lineLen = nl + 1;
    if (lineLen <= budget + LINE_SLACK) return { chunk: pending.slice(0, lineLen), partial: false };
    if (lineLen <= cap + LINE_SLACK) return null; // hold: its turn is coming
    // Longer than this pace banks: fall through and slice it.
  }
  const target = Math.min(SLICE_MAX, Math.max(MIN_SLICE, budget));
  if (pending.length <= target) return { chunk: pending, partial: true };
  const space = pending.lastIndexOf(" ", target - 1);
  const end = space >= target * 0.5 ? space + 1 : target;
  return { chunk: pending.slice(0, end), partial: true };
}

export class FrameBatcher {
  private pending = "";
  private budget = 0;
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
    this.budget = 0;
    if (!this.pending) return;
    const text = this.pending;
    this.pending = "";
    this.onFlush(text);
  }

  dispose() {
    if (this.frame !== null) this.cancel(this.frame);
    this.frame = null;
    this.pending = "";
    this.budget = 0;
  }

  private arm() {
    if (this.frame !== null || !this.pending) return;
    this.frame = this.schedule(() => this.tick());
  }

  private tick() {
    this.frame = null;
    this.step(false);
    // Keep pacing while text remains — including ticks spent holding
    // a line until the budget covers it.
    if (this.pending) this.arm();
  }

  /** Banks this tick's budget and spends it on the next piece(s). */
  private step(draining: boolean): boolean {
    const behind = this.pending.length > CATCHUP_AT;
    const rate = draining ? DRAIN_RATE : behind ? CATCH_RATE : RATE_TICK;
    const cap = draining ? DRAIN_CAP : behind ? CATCH_CAP : RATE_CAP;
    this.budget = Math.min(this.budget + rate, cap);

    let out = "";
    while (this.pending.length > out.length) {
      const piece = takePaced(this.pending.slice(out.length), this.budget, cap);
      if (!piece) break;
      out += piece.chunk;
      this.budget -= piece.chunk.length;
      if (piece.partial) break; // one slice per tick for flowing lines
    }
    if (!out) return false;
    this.pending = this.pending.slice(out.length);
    this.onFlush(out);
    return true;
  }

  /**
   * Replay pending text at the quicker drain pace before reporting
   * completion, instead of dumping the final burst in one jump.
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
          this.step(true);
          resolve();
        });
      });
    }
  }
}
