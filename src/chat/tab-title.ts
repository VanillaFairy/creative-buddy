/**
 * What the rename editor's magic wand asks for, and how the answer is read back.
 * The model is told the limit, but a title is only ever shown after cleanTitle,
 * so a reply that ignores it still fits the tab.
 */

import { TranscriptItem } from "./transcript";

/** Characters a generated title may take; a typed name is not limited. */
export const TITLE_MAX = 32;

// Enough of a long conversation to name it: the opening says what it is about,
// the end says where it went.
const EXCERPT_HEAD = 3000;
const EXCERPT_TAIL = 3000;

export const TITLE_SYSTEM_PROMPT = [
  "You name conversations for a tab strip.",
  `Reply with one title of at most ${TITLE_MAX} characters that says what the conversation is about.`,
  "Plain words in sentence case: no quotes, no trailing period, no emoji, no preamble, nothing else.",
].join("\n");

/** The conversation as the namer reads it, or null while there is nothing to name. */
export function titleExcerpt(items: readonly TranscriptItem[]): string | null {
  const lines: string[] = [];
  for (const item of items) {
    if (item.kind === "user") lines.push(`User: ${item.text}`);
    else if (item.kind === "assistant") lines.push(`Assistant: ${item.markdown}`);
  }
  if (lines.length === 0) return null;
  const text = lines.join("\n\n");
  if (text.length <= EXCERPT_HEAD + EXCERPT_TAIL) return text;
  return `${text.slice(0, EXCERPT_HEAD)}\n\n[…]\n\n${text.slice(-EXCERPT_TAIL)}`;
}

/** The first line of the reply, unwrapped and cut to TITLE_MAX at a word. "" when nothing is left. */
export function cleanTitle(reply: string): string {
  const line = reply.split("\n").map((l) => l.trim()).find((l) => l !== "") ?? "";
  const title = line
    .replace(/^#+\s*/, "")
    .replace(/^title:\s*/i, "")
    .replace(/^[\s"'“”‘’*_`]+|[\s"'“”‘’*_`.]+$/g, "");
  if (title.length <= TITLE_MAX) return title;
  const cut = title.slice(0, TITLE_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : title.slice(0, TITLE_MAX)).trimEnd();
}
