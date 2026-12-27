/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * Token-aware history fitting for the chat runtime.
 *
 * Mode configs already cap how many earlier turns are sent
 * (`historyLimit`), but turn count is not context size: twenty long
 * coding replies can be 100k+ characters and overflow a provider's
 * context window, surfacing as an opaque provider error. This module
 * adds the missing second guardrail — a token budget over the whole
 * history, keeping the most recent turns that fit.
 *
 * The estimate is a deliberate heuristic (~4 chars/token, rounded up).
 * It is not a tokenizer and never needs to be exact: budgets sit far
 * above typical histories, so in normal conversations nothing is
 * trimmed and behaviour is unchanged. Only pathological histories are
 * cut, oldest-first, and the newest turn is always kept whole — we
 * never truncate a single message silently here.
 */

import type { ChatMode } from "@/lib/ai/modes";
import type { AiHistoryMessage } from "@/lib/ai/types";

/** Rough token estimate: ceil(chars / 4). Empty text costs nothing. */
export function estimateTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 4);
}

/**
 * Per-mode history budgets in estimated tokens. Sized as overflow
 * guardrails, not targets: a normal 20-turn history is far below
 * these. Fast mode answers briefly, so its history stays small too.
 */
const HISTORY_BUDGET_TOKENS: Record<ChatMode, number> = {
  thinking: 28_000,
  analyze: 28_000,
  coding: 28_000,
  fast: 10_000,
};

export function historyBudgetForMode(mode: ChatMode): number {
  return HISTORY_BUDGET_TOKENS[mode];
}

/**
 * Returns the newest turns (oldest-first preserved) whose estimated
 * total fits `budgetTokens`. The single newest turn is always kept,
 * even if it alone exceeds the budget — dropping it would silently
 * discard the user's current context; the provider timeout/error
 * path handles genuinely impossible requests.
 */
export function fitHistoryToBudget<T extends Pick<AiHistoryMessage, "content">>(
  turnsOldestFirst: readonly T[],
  budgetTokens: number,
): T[] {
  if (turnsOldestFirst.length === 0 || budgetTokens <= 0) return [];
  const kept: T[] = [];
  let used = 0;
  for (let i = turnsOldestFirst.length - 1; i >= 0; i--) {
    const turn = turnsOldestFirst[i];
    const cost = estimateTokens(turn.content);
    if (kept.length > 0 && used + cost > budgetTokens) break;
    kept.push(turn);
    used += cost;
  }
  kept.reverse();
  return kept;
}

/** Minimal structural view of a prior turn for image-context selection. */
export type PriorTurnForImages = {
  id: string;
  role: string;
  attachments: unknown;
};

/** Minimal structural view of a browser-supplied history turn. */
export type BrowserTurnForImages = {
  role: string;
  images?: readonly { id: string }[] | null;
};

/**
 * Picks the image ids from the most recent earlier image-bearing user
 * turn, extracted from the chat route. Saved chats are read from the
 * database rows only (newest-first, skipping the turn being answered);
 * temporary chats use the browser history window. New attachments on
 * the current message always win, and guests never resolve images.
 */
export function selectContextImageIds(opts: {
  userId: string | null;
  hasNewImages: boolean;
  conversationId: string | null;
  temporary: boolean;
  priorMessages: readonly PriorTurnForImages[];
  userMessageId: string | null;
  history: readonly BrowserTurnForImages[] | null | undefined;
  historyLimit: number;
  perMessageLimit: number;
}): string[] {
  if (!opts.userId || opts.hasNewImages) return [];

  if (opts.conversationId && !opts.temporary) {
    for (const turn of opts.priorMessages) {
      if (turn.role !== "user" || turn.id === opts.userMessageId || !Array.isArray(turn.attachments)) {
        continue;
      }
      const ids = turn.attachments
        .flatMap((item) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) return [];
          return item.kind === "image" && typeof item.imageId === "string" ? [item.imageId] : [];
        })
        .slice(0, opts.perMessageLimit);
      if (ids.length) return ids;
    }
    return [];
  }

  if (opts.temporary) {
    const lastWithImages = opts.history
      ?.slice(-opts.historyLimit)
      .reverse()
      .find((turn) => turn.role === "user" && turn.images?.length);
    return lastWithImages?.images?.map((image) => image.id) ?? [];
  }

  return [];
}
