import { ChatSession, SessionSeed, restoreItem, restoreSession, sessionLabel } from "./sessions";
import { projectName } from "../view-title";

/**
 * Conversations you closed, newest first. A conversation lives in a tab or
 * here, never both: closing a tab archives it, reopening takes it back out.
 * Shared by every chat panel and kept in the plugin folder's history.json.
 */
export interface HistoryEntry {
  id: string;
  closedAt: number;
  session: ChatSession;
}

/**
 * A conversation nobody said anything in is not worth keeping. One closed
 * mid-turn is repaired the way a restart repairs it: the stream it was
 * waiting on dies with the tab.
 */
export function archive(history: HistoryEntry[], session: ChatSession, id: string, closedAt: number): HistoryEntry[] {
  if (session.items.length === 0) return history;
  return [{ id, closedAt, session: { ...session, items: session.items.map(restoreItem) } }, ...history];
}

export function forget(history: HistoryEntry[], id: string): HistoryEntry[] {
  return history.filter((entry) => entry.id !== id);
}

/**
 * Reads history.json back. The conversation inside each row goes through the
 * same repair as a restored tab; a row without an id or a closing time cannot
 * be reopened or forgotten, so it is skipped.
 */
export function restoreHistory(raw: unknown, seed: SessionSeed): HistoryEntry[] {
  const rows = (raw as { entries?: unknown } | null | undefined)?.entries;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown) => {
    const r = (row ?? {}) as Record<string, unknown>;
    const id = r["id"];
    const closedAt = r["closedAt"];
    if (typeof id !== "string" || typeof closedAt !== "number") return [];
    return [{ id, closedAt, session: restoreSession(r["session"], seed, id) }];
  });
}

export interface HistoryRow {
  id: string;
  label: string;
  /** Null when the label already is the project's name. */
  project: string | null;
  closedAt: number;
}

export function historyRow(entry: HistoryEntry, vaultName: string): HistoryRow {
  const { session } = entry;
  return {
    id: entry.id,
    label: sessionLabel(session, vaultName),
    project: session.title === null ? null : projectName(session.graphDir, vaultName),
    closedAt: entry.closedAt,
  };
}
