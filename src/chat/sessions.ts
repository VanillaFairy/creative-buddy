import { asLevel, EffortLevel } from "../agent/effort";
import { asFamily } from "../agent/models";
import { TranscriptItem } from "./transcript";
import { projectName } from "../view-title";

/**
 * A chat panel holds several conversations behind its own tab strip, the way
 * Claudian does — one Obsidian leaf, many sessions. This module owns the
 * bookkeeping: what a restored panel looks like, which tab a close lands you
 * on, and which graphs are bound in more than one place.
 */

/** One conversation. Exactly what survives a restart, kept in history.json. */
export interface ChatSession {
  /** Unique across every panel and the history, and stable across restarts. */
  key: string;
  graphDir: string | null;
  /** A name you gave the tab. Null shows the project's name instead. */
  title: string | null;
  model: string;
  /** Kept even on a model with no effort, so switching back restores it. */
  effort: EffortLevel;
  sessionId: string | null;
  items: TranscriptItem[];
}

/** What a new conversation starts as, before you have said anything to it. */
export interface SessionSeed {
  model: string;
  effort: EffortLevel;
}

export interface SessionList {
  sessions: ChatSession[];
  active: number;
}

export function emptySession(key: string, seed: SessionSeed, graphDir: string | null = null): ChatSession {
  return { key, graphDir, title: null, model: seed.model, effort: seed.effort, sessionId: null, items: [] };
}

function defaultLabel(session: ChatSession, vaultName: string): string {
  return projectName(session.graphDir, vaultName) ?? "New chat";
}

export function sessionLabel(session: ChatSession, vaultName: string): string {
  return session.title ?? defaultLabel(session, vaultName);
}

/**
 * A blank name, or the one the tab shows anyway, clears the title — so a "New
 * chat" tab accepted unchanged still takes its project's name once one is picked.
 */
export function renameSession(list: SessionList, key: string, name: string, vaultName: string): SessionList {
  const session = list.sessions.find((s) => s.key === key);
  if (session === undefined) return list;
  const trimmed = name.trim();
  const title = trimmed === "" || trimmed === defaultLabel(session, vaultName) ? null : trimmed;
  return replaceSession(list, key, { ...session, title });
}

/**
 * A new conversation always opens focused — you asked for it. It opens on a
 * project when the caller resolved one, and unbound (so the picker asks) when it
 * did not; a second conversation on a project that already has one is allowed,
 * because asking for a new conversation twice is a thing people do.
 */
export function addSession(list: SessionList, key: string, seed: SessionSeed, graphDir: string | null = null): SessionList {
  return { sessions: [...list.sessions, emptySession(key, seed, graphDir)], active: list.sessions.length };
}

/**
 * Closing lands you on the tab that slides into the closed one's place — its
 * right neighbour, or the new last tab when you closed the end of the strip.
 *
 * A panel always keeps one conversation, so closing the only tab does nothing
 * and the shell hides the control rather than offering a dead button.
 */
export function closeSession(list: SessionList, index: number): SessionList {
  if (list.sessions.length <= 1 || index < 0 || index >= list.sessions.length) return list;
  const sessions = list.sessions.filter((_, i) => i !== index);
  const active = index < list.active ? list.active - 1 : Math.min(list.active, sessions.length - 1);
  return { ...list, sessions, active };
}

export function activate(list: SessionList, index: number): SessionList {
  return index < 0 || index >= list.sessions.length ? list : { ...list, active: index };
}

/** Replaces one conversation in place, leaving the rest of the strip alone. */
export function replaceSession(list: SessionList, key: string, next: ChatSession): SessionList {
  return { ...list, sessions: list.sessions.map((s) => (s.key === key ? next : s)) };
}

/** A conversation nobody has used yet — another one beside it would be a copy. */
export function isPristine(session: ChatSession): boolean {
  return session.graphDir === null && session.items.length === 0;
}

/**
 * Open the panel on a project: the conversation you already have about it, or a
 * new one when there is none.
 *
 * Asking for a project you are already talking about has to be a way *back* to
 * that thread, not a second thread beside it — two conversations on one graph
 * both write to it and the last write wins. A conversation already in use is
 * never rebound either: its Claude session and transcript belong to the project
 * it was opened on, so a fresh tab is the only honest place to put another.
 */
export function openOn(list: SessionList, graphDir: string, key: string, seed: SessionSeed): SessionList {
  // Returned unchanged, so the caller has nothing to save and nothing to redraw.
  if (activeSession(list).graphDir === graphDir) return list;
  const existing = list.sessions.findIndex((s) => s.graphDir === graphDir);
  if (existing !== -1) return activate(list, existing);
  // The blank conversation you are sitting on is the one to use; anything in use
  // keeps its own project and gets a new tab beside it.
  if (!isPristine(activeSession(list))) return addSession(list, key, seed, graphDir);
  const target = activeSession(list);
  return replaceSession(list, target.key, { ...target, graphDir });
}

/**
 * Bring a conversation back from the history, under the key it has always had.
 * It takes the place of the tab you are on when nothing has been said there
 * yet, and opens beside it otherwise.
 */
export function reopenSession(list: SessionList, session: ChatSession): SessionList {
  const current = activeSession(list);
  if (current.items.length === 0) {
    const at = list.sessions.indexOf(current);
    return { sessions: list.sessions.map((s, i) => (i === at ? session : s)), active: at };
  }
  return { sessions: [...list.sessions, session], active: list.sessions.length };
}

export function activeSession(list: SessionList): ChatSession {
  // The list is never empty, but an index out of step with it would otherwise
  // crash the whole panel rather than one tab.
  return list.sessions[list.active] ?? list.sessions[0]!;
}

/** What a panel writes to workspace.json: which conversations it shows, not what they hold. */
export interface PanelState {
  open: string[];
  active: string;
}

export function panelState(list: SessionList): PanelState {
  return { open: list.sessions.map((s) => s.key), active: activeSession(list).key };
}

/**
 * Rebuilds a panel from workspace.json, its conversations looked up by key.
 * A key the history no longer holds is a tab nothing was kept for, and is
 * dropped.
 *
 * A panel saved before the history held every conversation carried them
 * inline (and before the tab strip, one at the top level). Those come back as
 * `migrated`, for the caller to record: a started one keyed by its Claude
 * session id, so migrating the same save twice records it once; the rest
 * under fresh keys, since the old per-panel ones repeat across panels.
 */
export function restorePanel(
  raw: unknown,
  lookup: (key: string) => ChatSession | undefined,
  seed: SessionSeed,
  mint: () => string,
): { list: SessionList; migrated: ChatSession[] } {
  const state = (raw ?? {}) as Record<string, unknown>;
  let sessions: ChatSession[];
  let migrated: ChatSession[] = [];
  let active = 0;
  if (Array.isArray(state["open"])) {
    sessions = state["open"].flatMap((key: unknown) => {
      const session = typeof key === "string" ? lookup(key) : undefined;
      return session === undefined ? [] : [session];
    });
    active = Math.max(0, sessions.findIndex((s) => s.key === state["active"]));
  } else {
    const stored = state["sessions"];
    const rows: unknown[] = Array.isArray(stored) ? stored : isLegacyPanel(state) ? [state] : [];
    migrated = rows.map((row) => {
      const session = restoreSession(row, seed, "");
      return { ...session, key: session.sessionId ?? mint() };
    });
    sessions = migrated;
    if (Number.isInteger(state["active"])) active = state["active"] as number;
  }
  if (sessions.length === 0) sessions = [emptySession(mint(), seed)];
  return { list: { sessions, active: Math.min(Math.max(active, 0), sessions.length - 1) }, migrated };
}

/**
 * The keys a saved panel shows, read without restoring it: a panel not yet
 * loaded still holds its tabs. An old save is read the way restorePanel will
 * migrate it, so a started conversation counts under its session id.
 */
export function openKeysOf(raw: unknown): string[] {
  const state = (raw ?? {}) as Record<string, unknown>;
  if (Array.isArray(state["open"])) return state["open"].filter((k): k is string => typeof k === "string");
  const stored = state["sessions"];
  const rows: unknown[] = Array.isArray(stored) ? stored : isLegacyPanel(state) ? [state] : [];
  return rows.flatMap((row) => {
    const id = (row as Record<string, unknown> | null)?.["sessionId"];
    return typeof id === "string" ? [id] : [];
  });
}

/** A pre-tab-strip panel wrote its one conversation at the top level. */
function isLegacyPanel(state: Record<string, unknown>): boolean {
  return "graphDir" in state || "items" in state || "sessionId" in state;
}

export function restoreSession(raw: unknown, seed: SessionSeed, fallbackKey: string): ChatSession {
  const row = (raw ?? {}) as Record<string, unknown>;
  const items = Array.isArray(row["items"]) ? (row["items"] as TranscriptItem[]) : [];
  return {
    key: typeof row["key"] === "string" && row["key"] !== "" ? row["key"] : fallbackKey,
    graphDir: typeof row["graphDir"] === "string" ? row["graphDir"] : null,
    title: typeof row["title"] === "string" && row["title"].trim() !== "" ? row["title"] : null,
    model: typeof row["model"] === "string" ? asFamily(row["model"]) : seed.model,
    // A save written before effort existed has none, and the save is a
    // file anyone can edit, so the stored value is read rather than trusted.
    effort: asLevel(row["effort"], seed.effort),
    sessionId: typeof row["sessionId"] === "string" ? row["sessionId"] : null,
    items: items.map(restoreItem),
  };
}

/**
 * Repairs an item coming back from disk.
 *
 * A bubble caught mid-stream by a restart would stay "streaming" (plain text,
 * dimmed) forever — the stream it belonged to is gone. A tool item written
 * before the activity panels carries an `input` blob and no timestamps; the
 * destructuring drops the blob and the nulls make its panel report an unknown
 * duration rather than a nonsense one. A result written before turns knew how
 * they had ended carries only `isError`, which cannot tell a stop from a
 * failure — the old flag is all there is, so it is read as written.
 */
export function restoreItem(item: TranscriptItem): TranscriptItem {
  if (item.kind === "assistant" && item.streaming) return { ...item, streaming: false };
  if (item.kind === "tool") {
    const { id, name, line, done } = item;
    return { kind: "tool", id, name, line, done, at: item.at ?? null, doneAt: item.doneAt ?? null };
  }
  if (item.kind === "result" && item.outcome === undefined) {
    const legacy = (item as { isError?: boolean }).isError === true;
    return { kind: "result", costUsd: item.costUsd, outcome: legacy ? "error" : "done" };
  }
  return item;
}

/**
 * Highest approval ordinal already in a transcript. Restored cards keep their
 * "a<N>" ids, so a counter starting from zero would reissue one and resolving
 * a new card would flip the restored one too.
 */
export function highestApprovalSeq(items: TranscriptItem[]): number {
  let highest = 0;
  for (const item of items) {
    if (item.kind !== "approval") continue;
    const n = Number(/^a(\d+)$/.exec(item.id)?.[1] ?? 0);
    if (n > highest) highest = n;
  }
  return highest;
}

/**
 * Graphs bound by more than one conversation, across every panel's sessions.
 * Two conversations on one graph both write to it and the last write wins, so
 * both tabs need to say so — not just the one opened second.
 */
export function sharedGraphs(panels: ReadonlyArray<ReadonlyArray<string | null>>): Set<string> {
  const counts = new Map<string, number>();
  for (const panel of panels) {
    for (const graphDir of panel) {
      if (graphDir === null) continue;
      counts.set(graphDir, (counts.get(graphDir) ?? 0) + 1);
    }
  }
  return new Set([...counts].filter(([, n]) => n > 1).map(([dir]) => dir));
}
