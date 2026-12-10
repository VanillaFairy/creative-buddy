/**
 * What the context ring under the message box says: how much of the window
 * the conversation has used, and when that is worth noticing.
 */
import type { ContextFill } from "../agent/agent-service";

export type FillTone = "calm" | "warm" | "hot";

/** Whole percent, 0–100. A window the CLI reports as empty-sized reads as unused. */
export function fillPercent(fill: ContextFill): number {
  if (fill.maxTokens <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((fill.usedTokens / fill.maxTokens) * 100)));
}

/** Warm once there is less room left than a long session spends; hot near auto-compaction. */
export function fillTone(fill: ContextFill): FillTone {
  const percent = fillPercent(fill);
  if (percent >= 85) return "hot";
  if (percent >= 60) return "warm";
  return "calm";
}

/** The tooltip: "42k of 200k tokens". */
export function fillTitle(fill: ContextFill): string {
  return `${thousands(fill.usedTokens)} of ${thousands(fill.maxTokens)} tokens in context`;
}

function thousands(tokens: number): string {
  return tokens < 1000 ? String(tokens) : `${Math.round(tokens / 1000)}k`;
}
