/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Collects streamed text and reveals it one line at a time, promptly.
 *
 * The model can send dozens of pieces per second. Committing every
 * piece re-renders the list dozens of times a second (jank); holding
 * text back for whole sentences adds visible lag before anything
 * appears. So this queue releases at most one completed line per
 * tick (~33ms), and for partial lines it releases small
 * space-snapped slices as soon as a readable amount (28 chars) has
 * buffered — text starts flowing almost immediately, then advances
 * a steady line at a time, which the message list follows with a
 * tight glide. Overlong lines flow in ≤120-char slices; when the
 * model gets far ahead (or while draining at stream end), up to
 * three lines per tick keep the reveal from falling behind.
 */
const TICK_MS = 33;
/** Release buffered partial text once this many characters are waiting. */
const MIN_RELEASE = 28;
/** A first line longer than this flows in slices instead of landing whole. */
const LINE_MAX = 220;
/** Character slice size for partial lines on the normal path. */
const SLICE_MAX = 120;
/** Past this much pending text, release up to three lines per tick. */
const BEHIND_AT = 900;

/**
 * The next piece to reveal: one complete line (up to `maxLines` when
 * behind/draining), else a small word-snapped slice of the partial
 * line — or "" while only a tiny drip (< MIN_RELEASE) is buffered.
 */
function takeChunk(pending: string, maxLines: number, force = false): string {
  // 1) Complete line(s).
  let end = -1;
  let lines = 0;
  let from = 0;
  while (lines < maxLines) {
    const nl = pending.indexOf("\n", from);
    if (nl === -1) break;
    if (lines === 0 && nl + 1 > LINE_MAX) break; // overlong first line: slice below
    end = nl + 1;
    lines += 1;
    from = end;
  }
  if (end > 0) return pending.slice(0, end);

  // 2) Partial line: flow promptly in small word-snapped slices.
  if (!force && pending.length < MIN_RELEASE) return "";
  const limit = Math.min(pending.length, force ? SLICE_MAX : maxLines > 1 ? LINE_MAX : SLICE_MAX);
  if (pending.length <= limit) return pending; // fits: release whole, no snap needed
  const space = pending.lastIndexOf(" ", limit - 1);
  const snapped = space >= limit * 0.5 ? space + 1 : limit;
  return pending.slice(0, snapped);
}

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
    // A held tiny drip re-arms on the next push() instead of spinning.
    if (this.emitNext()) this.arm();
  }

  private emitNext(draining = false): boolean {
    if (!this.pending) return false;
    const maxLines = draining || this.pending.length > BEHIND_AT ? 3 : 1;
    const chunk = takeChunk(this.pending, maxLines, draining);
    if (!chunk) return false;
    this.pending = this.pending.slice(chunk.length);
    this.onFlush(chunk);
    return true;
  }

  /**
   * Reveal pending text (a line at a time, accelerating for large
   * bursts) before reporting completion, instead of dumping the
   * final burst in one jump.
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
