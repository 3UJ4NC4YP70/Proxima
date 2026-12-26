import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

function token(userId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for the chat command bridge.");
  return createHmac("sha256", secret).update(`proxima:chat-command:${userId}`).digest("hex");
}

export function chatCommandToken(userId: string): string {
  return token(userId);
}

export function hasValidChatCommandToken(userId: string, provided: string | null): boolean {
  if (!provided) return false;
  let expected: string;
  try {
    expected = token(userId);
  } catch {
    return false;
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
