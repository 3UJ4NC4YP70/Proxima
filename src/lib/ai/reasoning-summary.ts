/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * A provider-owned, public reasoning summary. This is deliberately separate
 * from `reasoning` / `reasoning_content`, which can contain private CoT.
 *
 * OpenRouter's Chat Completions API calls these entries
 * `reasoning_details: [{ type: "reasoning.summary", summary: "…" }]`.
 * Responses API summary deltas are accepted too when a provider exposes them.
 */
export type ReasoningSummaryEntry = {
  /** Stable within one response so repeated snapshots can be reconciled. */
  key: string;
  text: string;
};

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function entryKey(detail: Record<string, unknown>, position: number): string {
  if (typeof detail.index === "number" && Number.isFinite(detail.index)) return `index:${detail.index}`;
  if (typeof detail.id === "string" && detail.id) return `id:${detail.id}`;
  return `position:${position}`;
}

/**
 * Read only fields that explicitly identify a public summary. In particular,
 * never fall back to `reasoning`, `reasoning_content`, `reasoning.text`, or
 * `reasoning.encrypted`: those are private reasoning channels.
 */
export function readReasoningSummaryEntries(raw: unknown): ReasoningSummaryEntry[] {
  const event = objectValue(raw);
  if (!event) return [];

  // Responses API: response.reasoning_summary_text.delta. Ignore the `.done`
  // event because its full text would duplicate the deltas already received.
  if (event.type === "response.reasoning_summary_text.delta" && typeof event.delta === "string") {
    const item = typeof event.item_id === "string" ? event.item_id : "response";
    const summaryIndex = typeof event.summary_index === "number" ? event.summary_index : 0;
    return [{ key: `response:${item}:${summaryIndex}`, text: event.delta }];
  }

  const choices = event.choices;
  if (!Array.isArray(choices)) return [];
  const choice = objectValue(choices[0]);
  const delta = objectValue(choice?.delta);
  if (!delta || !Array.isArray(delta.reasoning_details)) return [];

  const entries: ReasoningSummaryEntry[] = [];
  delta.reasoning_details.forEach((value, position) => {
    const detail = objectValue(value);
    if (!detail || detail.type !== "reasoning.summary" || typeof detail.summary !== "string") return;
    // Empty strings are keep-alives, not summary content.
    if (!detail.summary) return;
    entries.push({ key: entryKey(detail, position), text: detail.summary });
  });
  return entries;
}

/**
 * Normalizes providers that send either summary fragments or repeated full
 * snapshots. A snapshot that extends the received text emits only its suffix;
 * an identical snapshot emits nothing. Fragment streams simply concatenate.
 */
export class ReasoningSummaryAccumulator {
  private readonly received = new Map<string, string>();

  push(entry: ReasoningSummaryEntry): string {
    const previous = this.received.get(entry.key) ?? "";
    if (!entry.text) return "";
    if (!previous) {
      this.received.set(entry.key, entry.text);
      return entry.text;
    }
    if (entry.text === previous) return "";
    if (entry.text.startsWith(previous)) {
      this.received.set(entry.key, entry.text);
      return entry.text.slice(previous.length);
    }
    this.received.set(entry.key, previous + entry.text);
    return entry.text;
  }
}
