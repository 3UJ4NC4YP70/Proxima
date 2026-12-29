export type PublicSummaryChunk = {
  key: string;
  text: string;
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/**
 * Read only fields explicitly labelled as public summaries. In particular,
 * never fall back to reasoning_content, reasoning.text, or encrypted reasoning.
 */
export function readPublicSummary(raw: unknown): PublicSummaryChunk[] {
  const event = asObject(raw);
  if (!event) return [];

  if (
    event.type === "response.reasoning_summary_text.delta" &&
    typeof event.delta === "string" &&
    event.delta
  ) {
    const item = typeof event.item_id === "string" ? event.item_id : "response";
    const index = typeof event.summary_index === "number" ? event.summary_index : 0;
    return [{ key: `response:${item}:${index}`, text: event.delta }];
  }

  const choices = event.choices;
  if (!Array.isArray(choices)) return [];
  const choice = asObject(choices[0]);
  const delta = asObject(choice?.delta);
  if (!delta || !Array.isArray(delta.reasoning_details)) return [];

  const chunks: PublicSummaryChunk[] = [];
  delta.reasoning_details.forEach((value, position) => {
    const detail = asObject(value);
    if (
      !detail ||
      detail.type !== "reasoning.summary" ||
      typeof detail.summary !== "string" ||
      !detail.summary
    ) {
      return;
    }
    const key =
      typeof detail.index === "number" && Number.isFinite(detail.index)
        ? `index:${detail.index}`
        : typeof detail.id === "string" && detail.id
          ? `id:${detail.id}`
          : `position:${position}`;
    chunks.push({ key, text: detail.summary });
  });
  return chunks;
}

/** Reconcile summary fragments and repeated full snapshots without duplicates. */
export class PublicSummaryAccumulator {
  private readonly received = new Map<string, string>();

  push(chunk: PublicSummaryChunk): string {
    const previous = this.received.get(chunk.key) ?? "";
    if (!chunk.text) return "";
    if (!previous) {
      this.received.set(chunk.key, chunk.text);
      return chunk.text;
    }
    if (chunk.text === previous) return "";
    if (chunk.text.startsWith(previous)) {
      this.received.set(chunk.key, chunk.text);
      return chunk.text.slice(previous.length);
    }
    this.received.set(chunk.key, previous + chunk.text);
    return chunk.text;
  }
}
