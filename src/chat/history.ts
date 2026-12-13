import { ChatSession, SessionSeed, restoreItem, restoreSession, sessionLabel } from "./sessions";
import { projectName } from "../view-title";

/**
 * Every conversation, newest first, keyed by the session's own key: the one
 * place a conversation is kept, open or not. Panels save only which keys they
 * show; the history list is what is here minus what is open anywhere. Shared
 * by every chat panel and kept in the plugin folder's history.json.
 */
export interface HistoryEntry {
  session: ChatSession;
  /** When the conversation last changed or was closed; the list's order. */
  usedAt: number;
}

/**
 * Started means something was said: the first message is what starts a Claude
 * session. A tab with nothing in it is kept only while it is open.
 */
function started(session: ChatSession): boolean {
  return session.items.length > 0;
}

/** Saves a conversation's current state, moving it to the top. */
export function record(history: HistoryEntry[], session: ChatSession, usedAt: number): HistoryEntry[] {
  return [{ session, usedAt }, ...history.filter((e) => e.session.key !== session.key)];
}

/**
 * A tab leaving its panel. One never started has nothing to come back to and
 * goes. One closed mid-turn is repaired the way a restart repairs it: the
 * stream it was waiting on dies with the tab.
 */
export function release(history: HistoryEntry[], session: ChatSession, usedAt: number): HistoryEntry[] {
  if (!started(session)) return forget(history, session.key);
  return record(history, { ...session, items: session.items.map(restoreItem) }, usedAt);
}

export function forget(history: HistoryEntry[], key: string): HistoryEntry[] {
  return history.filter((e) => e.session.key !== key);
}

/**
 * Drops conversations never started that no panel shows: a tab kept only so a
 * restart could bring back its name or project, whose panel is gone.
 */
export function dropUnstarted(history: HistoryEntry[], open: ReadonlySet<string>): HistoryEntry[] {
  const next = history.filter((e) => started(e.session) || open.has(e.session.key));
  return next.length === history.length ? history : next;
}

/**
 * Reads history.json back, newest first. The conversation inside each row goes
 * through the same repair as a restored tab; a row with no time cannot be
 * placed, so it is skipped, and a repeated key keeps its newest row.
 *
 * A file written when history held only closed conversations has rows of
 * `{ id, closedAt, session }`. Those are keyed by their Claude session id,
 * which is how a migrated open tab is keyed too, and by the old id otherwise.
 */
export function restoreHistory(raw: unknown, seed: SessionSeed): HistoryEntry[] {
  const rows = (raw as { entries?: unknown } | null | undefined)?.entries;
  if (!Array.isArray(rows)) return [];
  const entries = rows.flatMap((row: unknown): HistoryEntry[] => {
    const r = (row ?? {}) as Record<string, unknown>;
    const usedAt = r["usedAt"] ?? r["closedAt"];
    if (typeof usedAt !== "number") return [];
    const session = restoreSession(r["session"], seed, "");
    const key = "usedAt" in r ? session.key : (session.sessionId ?? (typeof r["id"] === "string" ? r["id"] : ""));
    return key === "" ? [] : [{ session: { ...session, key }, usedAt }];
  });
  entries.sort((a, b) => b.usedAt - a.usedAt);
  const seen = new Set<string>();
  return entries.filter((e) => !seen.has(e.session.key) && seen.add(e.session.key));
}

export interface HistoryRow {
  id: string;
  label: string;
  /** Null when the label already is the project's name. */
  project: string | null;
  usedAt: number;
}

/** The history list: started conversations that no panel has open. */
export function historyRows(history: HistoryEntry[], open: ReadonlySet<string>, vaultName: string): HistoryRow[] {
  return history
    .filter((e) => started(e.session) && !open.has(e.session.key))
    .map(({ session, usedAt }) => ({
      id: session.key,
      label: sessionLabel(session, vaultName),
      project: session.title === null ? null : projectName(session.graphDir, vaultName),
      usedAt,
    }));
}
