/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

export type RecentChatMessage = { role: "user" | "assistant"; content: string };

const REFERENTIAL = /\b(it|this|that|those|these|above|previous|earlier|example|sample)\b/i;

function cleanInline(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*`_~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstSentence(text: string, max = 180): string {
  const clean = cleanInline(text);
  const match = clean.match(/^[^.!?\n]+[.!?]?/);
  const sentence = (match?.[0] ?? clean).trim();
  return sentence.length > max ? `${sentence.slice(0, max - 1).trim()}…` : sentence;
}

/**
 * The subject a follow-up picture request is about, pulled from the last
 * few turns: the thing in "what is nuclear?", else the assistant's opening
 * sentence, else the last thing the person said.
 */
export function chatImageSubject(recent: readonly RecentChatMessage[]): string {
  for (let i = recent.length - 1; i >= 0; i--) {
    const msg = recent[i];
    if (msg.role !== "user") continue;
    const match = msg.content.match(/what\s+(?:is|are)\s+(?:an?\s+|the\s+)?([^?\n.!]+)/i);
    const subject = match?.[1]?.trim().replace(/\s+/g, " ");
    if (subject) return subject;
  }
  for (let i = recent.length - 1; i >= 0; i--) {
    if (recent[i].role === "assistant") return firstSentence(recent[i].content);
  }
  const lastUser = [...recent].reverse().find((m) => m.role === "user");
  return lastUser ? firstSentence(lastUser.content) : "";
}

/**
 * Ground a chat picture prompt in the conversation when the prompt itself
 * doesn't carry its subject. "make example picture" right after discussing
 * nuclear power used to generate an unrelated image because the image
 * engine only ever saw those three words. Detailed, self-contained
 * prompts ("a red sports car … sunset, cinematic photo") pass through
 * untouched, as do prompts with no conversation to draw on.
 */
export function expandChatImagePrompt(
  prompt: string,
  recent: readonly RecentChatMessage[],
): string {
  const cleanPrompt = prompt.replace(/\s+/g, " ").trim();
  if (!cleanPrompt || recent.length === 0) return prompt;

  const words = cleanPrompt.split(" ").filter(Boolean).length;
  const selfContained = !REFERENTIAL.test(cleanPrompt) && words > 6;
  if (selfContained) return prompt;

  const subject = chatImageSubject(recent);
  if (!subject) return prompt;

  const isShortPhrase = !/[.!?]/.test(subject) && subject.split(" ").filter(Boolean).length <= 8;
  if (isShortPhrase) return `Example picture of ${subject}. ${cleanPrompt}`;
  const sentence = /[.!?]$/.test(subject) ? subject : `${subject}.`;
  return `Example picture illustrating ${sentence} ${cleanPrompt}`;
}

/**
 * Polite/question framing is for the chatbot, not the image model:
 * "Can you convert that image into gibli?" → "Convert that image into gibli".
 * Applied to edit prompts in both the routed chat flow and the manual
 * composer flow (generation subjects are left untouched).
 */
export function cleanEditInstruction(text: string): string {
  let clean = text.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) {
    const stripped = clean.replace(/^(?:please|can you|could you|would you|hey|okay|ok|so|and)\b[\s,]*/i, "").trim();
    if (stripped === clean) break;
    clean = stripped;
  }
  clean = clean.replace(/[.?!]+\s*$/, "").trim();
  if (!clean) return text.replace(/\s+/g, " ").trim().replace(/[.?!]+\s*$/, "");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
