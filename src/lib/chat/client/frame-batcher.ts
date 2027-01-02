/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Collects streamed text and reveals it the way reading works — whole
 * lines first, then whole sentences — instead of dripping a few
 * characters per frame.
 *
 * The model can send dozens of pieces per second. Committing every
 * piece re-renders the list dozens of times a second (jank), and
 * revealing a fixed handful of characters per tick makes prose crawl
 * word by word and reads as sticky. So this queue holds partial lines
 * back until they complete, then releases them in one settle:
 * complete lines first, then complete sentences, and only for
 * unbroken runs (long code lines, URLs) a space-snapped character
 * slice. Commits stay near ~30fps worst-case, text visibly arrives a
 * line at a time, and the message list glides after each arrival
 * (see MessageList) instead of jumping with every character. When
 * the model gets far ahead, budgets grow so the reveal never falls
 * far behind.
 */
const TICK_MS = 33;
/** Never hold back more than this long without releasing something. */
const MAX_HOLD = 160;
/** Per-release character budgets on the normal / busy / flood paths. */
const NORMAL_MAX = 280;
const BUSY_MAX = 420;
const BUSY_AT = 320;
const FLOOD_MAX = 840;
const FLOOD_AT = 900;
/** Complete lines released per tick on the normal path before packing more. */
const NORMAL_LINES = 4;
/** Shortest sentence released one-at-a-time on the normal path. */
const MIN_SENTENCE = 40;

const SENTENCE_END = /[.!?]["')\]]*\s+/g;

/** End index (exclusive) of the first complete sentence at/after the minimum, or -1. */
function firstSentenceEnd(text: string, limit: number): number {
  for (const match of text.matchAll(SENTENCE_END)) {
    const end = match.index + match[0].length;
    if (end > limit) break;
    if (end >= MIN_SENTENCE) return end;
  }
  return -1;
}

/** End index of the last complete sentence within `limit`, or -1. */
function lastSentenceEnd(text: string, limit: number): number {
  let end = -1;
  for (const match of text.matchAll(SENTENCE_END)) {
    const at = match.index + match[0].length;
    if (at > limit) break;
    end = at;
  }
  return end;
}

/**
 * End of the next chunk of complete lines, or -1 when there is no
 * complete line worth taking. The first line is taken whole even past
 * the budget (a line should arrive as a line), unless it overruns by
 * more than MAX_HOLD — then sentences/characters handle it instead.
 */
function takeLines(pending: string, maxChars: number, pack: boolean): number {
  const maxLines = pack ? Number.POSITIVE_INFINITY : NORMAL_LINES;
  let end = -1;
  let lines = 0;
  let from = 0;
  while (lines < maxLines) {
    const nl = pending.indexOf("\n", from);
    if (nl === -1) break;
    const lineEnd = nl + 1;
    if (lines === 0 && lineEnd > maxChars + MAX_HOLD) return -1;
    if (lines > 0 && lineEnd > maxChars) break;
    end = lineEnd;
    lines += 1;
    from = end;
  }
  return end;
}

/**
 * The next piece to reveal, or "" when the buffer holds only a partial
 * line/sentence that is better held for the next piece. `pack`
 * (busy/flood/draining) releases as much valid text as the budget
 * allows; the normal path releases one sentence or up to NORMAL_LINES
 * complete lines.
 */
function takeChunk(pending: string, maxChars: number, pack: boolean, force = false): string {
  if (!pending) return "";

  // 1) Complete lines.
  const lineEnd = takeLines(pending, maxChars, pack);
  if (lineEnd > 0) return pending.slice(0, lineEnd);

  // 2) Complete sentences.
  const windowEnd = Math.min(pending.length, maxChars);
  const sentenceEnd = pack
    ? lastSentenceEnd(pending, windowEnd)
    : firstSentenceEnd(pending, windowEnd);
  if (sentenceEnd > 0) return pending.slice(0, sentenceEnd);

  // 3) Hold partial text until it is worth releasing (draining forces it out).
  if (!force && pending.length < MAX_HOLD) return "";

  // 4) Character slice, snapped back to a space so words don't split.
  const limit = Math.min(pending.length, maxChars);
  const space = pending.lastIndexOf(" ", limit - 1);
  const end = space >= limit * 0.5 ? space + 1 : limit;
  return pending.slice(0, end);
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
    // A held partial line re-arms on the next push() instead of spinning.
    if (this.emitNext()) this.arm();
  }

  private emitNext(draining = false): boolean {
    if (!this.pending) return false;
    const size = this.pending.length;
    const pack = draining || size >= BUSY_AT;
    const maxChars = draining
      ? Math.min(FLOOD_MAX, Math.max(72, Math.ceil(size / 4)))
      : size >= FLOOD_AT
        ? FLOOD_MAX
        : size >= BUSY_AT
          ? BUSY_MAX
          : NORMAL_MAX;
    const chunk =
      draining && size <= maxChars ? this.pending : takeChunk(this.pending, maxChars, pack, draining);
    if (!chunk) return false;
    this.pending = this.pending.slice(chunk.length);
    this.onFlush(chunk);
    return true;
  }

  /**
   * Reveal pending text (line/sentence by line/sentence, accelerating
   * for large bursts) before reporting completion, instead of dumping
   * the final burst in one jump.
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
