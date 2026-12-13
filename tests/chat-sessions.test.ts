import { describe, it, expect } from "vitest";
import {
  SessionList,
  activate,
  activeSession,
  addSession,
  closeSession,
  emptySession,
  highestApprovalSeq,
  openOn,
  renameSession,
  openKeysOf,
  panelState,
  reopenSession,
  replaceSession,
  restorePanel,
  sessionLabel,
  sharedGraphs,
} from "../src/chat/sessions";
import { DEFAULT_EFFORT } from "../src/agent/effort";
import { TranscriptItem } from "../src/chat/transcript";

const MODEL = "sonnet";
const SEED = { model: MODEL, effort: "high" } as const;

function listOf(...graphDirs: Array<string | null>): SessionList {
  return {
    sessions: graphDirs.map((graphDir, i) => ({ ...emptySession(`t${i}`, SEED), graphDir })),
    active: 0,
  };
}

/** Keys as a panel mints them: never one already handed out. */
function minter(): () => string {
  let n = 0;
  return () => `k${n++}`;
}

/** An old save read with an empty history: everything it holds is migrated. */
function restoreOld(raw: unknown) {
  return restorePanel(raw, () => undefined, SEED, minter()).list;
}

describe("addSession", () => {
  it("appends a blank conversation and focuses it", () => {
    const list = addSession(listOf("A", "B"), "new", SEED);
    expect(list.sessions).toHaveLength(3);
    expect(list.active).toBe(2);
    expect(activeSession(list).graphDir).toBeNull();
  });

  it("opens the new conversation on a project when given one", () => {
    const list = addSession(listOf("A"), "new", SEED, "B");
    expect(activeSession(list).graphDir).toBe("B");
    expect(activeSession(list).items).toEqual([]);
  });

  /** A second conversation on the same project is legal — you asked for it twice. */
  it("will open a second conversation on a project that already has one", () => {
    const list = addSession(listOf("A"), "new", SEED, "A");
    expect(list.sessions.map((s) => s.graphDir)).toEqual(["A", "A"]);
    expect(list.active).toBe(1);
  });
});

describe("openOn", () => {
  it("goes back to the conversation already on that project instead of starting a second", () => {
    const list = openOn(activate(listOf("A", "B"), 1), "A", "new", SEED);
    expect(list.sessions).toHaveLength(2);
    expect(list.active).toBe(0);
  });

  it("does nothing at all when you are already in that project's conversation", () => {
    const before = activate(listOf("A", "B"), 1);
    expect(openOn(before, "B", "new", SEED)).toBe(before); // same object → nothing to save or redraw
  });

  /** Two tabs on one project predate this rule; landing on the one you are on beats jumping. */
  it("stays on the active tab when more than one is bound to the project", () => {
    const before = activate(listOf("A", "A"), 1);
    expect(openOn(before, "A", "new", SEED).active).toBe(1);
  });

  it("binds the blank conversation you are sitting on rather than adding beside it", () => {
    const list = openOn(listOf(null), "A", "new", SEED);
    expect(list.sessions).toHaveLength(1);
    expect(activeSession(list).graphDir).toBe("A");
  });

  it("adds a conversation on the project when the one you are on is in use", () => {
    const list = openOn(listOf("A"), "B", "new", SEED);
    expect(list.sessions).toHaveLength(2);
    expect(list.active).toBe(1);
    expect(activeSession(list).graphDir).toBe("B");
  });

  /** Rebinding a live conversation would drop its session and orphan its transcript. */
  it("never rebinds a conversation that is already in use", () => {
    const list = openOn(listOf("A"), "B", "new", SEED);
    expect(list.sessions[0]!.graphDir).toBe("A");
    expect(list.sessions[0]!.key).toBe("t0");
  });

  it("leaves the other conversations' transcripts alone", () => {
    const before = listOf("A", "B");
    const withTalk = replaceSession(before, "t1", {
      ...before.sessions[1]!,
      items: [{ kind: "user", text: "hello" } as TranscriptItem],
    });
    const list = openOn(withTalk, "C", "new", SEED);
    expect(list.sessions[1]!.items).toHaveLength(1);
  });

  it("treats a project at the vault root as a project like any other", () => {
    const list = openOn(activate(listOf("", "A"), 1), "", "new", SEED);
    expect(list.sessions).toHaveLength(2);
    expect(list.active).toBe(0);
  });
});

describe("closeSession", () => {
  it("lands on the tab that slid into the closed one's place", () => {
    const list = closeSession(activate(listOf("A", "B", "C"), 1), 1);
    expect(list.sessions.map((s) => s.graphDir)).toEqual(["A", "C"]);
    expect(activeSession(list).graphDir).toBe("C");
  });

  it("falls back to the new last tab when the end of the strip closes", () => {
    const list = closeSession(activate(listOf("A", "B", "C"), 2), 2);
    expect(activeSession(list).graphDir).toBe("B");
  });

  it("keeps you on the same conversation when a tab to its left closes", () => {
    const list = closeSession(activate(listOf("A", "B", "C"), 2), 0);
    expect(activeSession(list).graphDir).toBe("C");
  });

  it("keeps you on the same conversation when a tab to its right closes", () => {
    const list = closeSession(activate(listOf("A", "B", "C"), 0), 2);
    expect(activeSession(list).graphDir).toBe("A");
  });

  it("refuses to empty the panel", () => {
    const one = listOf("A");
    expect(closeSession(one, 0)).toBe(one);
  });

  it("ignores an index that is not there", () => {
    const list = listOf("A", "B");
    expect(closeSession(list, 7)).toBe(list);
    expect(closeSession(list, -1)).toBe(list);
  });
});

describe("activate", () => {
  it("ignores an index that is not there rather than blanking the panel", () => {
    const list = listOf("A", "B");
    expect(activate(list, 5)).toBe(list);
    expect(activeSession(activate(list, 1)).graphDir).toBe("B");
  });
});

describe("replaceSession", () => {
  it("swaps one conversation and leaves the strip alone", () => {
    const list = listOf("A", "B");
    const next = { ...list.sessions[1]!, graphDir: "C" };
    const after = replaceSession(list, "t1", next);
    expect(after.sessions.map((s) => s.graphDir)).toEqual(["A", "C"]);
    expect(after.active).toBe(list.active);
  });

  it("is a no-op for a key that has already been closed", () => {
    const list = listOf("A");
    expect(replaceSession(list, "gone", emptySession("gone", SEED)).sessions).toEqual(list.sessions);
  });
});

describe("reopenSession", () => {
  const closed = { ...emptySession("old-key", SEED, "Old"), sessionId: "old", items: [{ kind: "user", text: "hi" }] as TranscriptItem[] };

  it("takes the place of the tab you are on when nothing was said in it, under its own key", () => {
    const list = activate(listOf("A", "B"), 1);
    const next = reopenSession(list, closed);
    expect(next.sessions.map((s) => s.graphDir)).toEqual(["A", "Old"]);
    expect(next.active).toBe(1);
    expect(next.sessions.map((s) => s.key)).toEqual(["t0", "old-key"]);
  });

  it("opens beside the tab you are on when that one is in use, and focuses it", () => {
    const list = listOf("A", "B");
    const inUse = replaceSession(list, "t0", { ...list.sessions[0]!, items: closed.items });
    const next = reopenSession(inUse, closed);
    expect(next.sessions.map((s) => s.graphDir)).toEqual(["A", "B", "Old"]);
    expect(activeSession(next)).toMatchObject({ sessionId: "old", key: "old-key" });
  });
});

describe("renameSession", () => {
  const VAULT = "Vault";
  const labelOf = (list: SessionList, i: number) => sessionLabel(list.sessions[i]!, VAULT);

  it("shows the name you gave a tab, without stray whitespace", () => {
    const list = renameSession(listOf("Games/Noir game", "B"), "t0", "  Plot holes ", VAULT);
    expect(labelOf(list, 0)).toBe("Plot holes");
    expect(labelOf(list, 1)).toBe("B");
    // Opening rename and clicking away keeps the name as it was.
    expect(labelOf(renameSession(list, "t0", "Plot holes", VAULT), 0)).toBe("Plot holes");
  });

  it("goes back to following the project when the name is blank or the one it shows anyway", () => {
    const named = renameSession(listOf("Noir game"), "t0", "Plot holes", VAULT);
    expect(labelOf(renameSession(named, "t0", "   ", VAULT), 0)).toBe("Noir game");

    // Accepting "New chat" unchanged must not pin it: the tab still takes the
    // project's name once one is picked.
    const accepted = renameSession(listOf(null), "t0", "New chat", VAULT);
    const bound = replaceSession(accepted, "t0", { ...accepted.sessions[0]!, graphDir: "Noir game" });
    expect(labelOf(bound, 0)).toBe("Noir game");
  });

  it("keeps the name of a tab migrated from an old save, and an older unnamed row unnamed", () => {
    const named = renameSession(listOf("Noir game"), "t0", "Plot holes", VAULT);
    expect(sessionLabel(restoreOld({ sessions: named.sessions }).sessions[0]!, VAULT)).toBe("Plot holes");
    const old = restoreOld({ sessions: [{ key: "t0", graphDir: "Noir game" }] });
    expect(sessionLabel(old.sessions[0]!, VAULT)).toBe("Noir game");
  });
});

describe("restorePanel", () => {
  it("brings back the tabs it saved, looked up by key, on the tab that was active", () => {
    const list = activate(listOf("A", "B", "C"), 2);
    const byKey = new Map(list.sessions.map((s) => [s.key, s]));
    const saved = JSON.parse(JSON.stringify(panelState(list)));
    const { list: back, migrated } = restorePanel(saved, (k) => byKey.get(k), SEED, minter());
    expect(back).toEqual(list);
    expect(migrated).toEqual([]);
  });

  it("drops a tab the history no longer holds, keeping the active one", () => {
    const list = activate(listOf("A", "B", "C"), 2);
    const byKey = new Map(list.sessions.filter((s) => s.key !== "t0").map((s) => [s.key, s]));
    const { list: back } = restorePanel(panelState(list), (k) => byKey.get(k), SEED, minter());
    expect(back.sessions.map((s) => s.graphDir)).toEqual(["B", "C"]);
    expect(activeSession(back).graphDir).toBe("C");
  });

  it("hands back an old save's conversations to record: a started one under its session id", () => {
    const old = { sessions: [{ key: "t0", graphDir: "A", sessionId: "sess-1" }, { key: "t1", graphDir: "B" }] };
    const once = restorePanel(old, () => undefined, SEED, minter());
    expect(once.migrated.map((s) => s.key)).toEqual(["sess-1", "k0"]);
    expect(once.list.sessions).toEqual(once.migrated);
    // Twice from the same save: the started conversation keeps its key.
    expect(restorePanel(old, () => undefined, SEED, () => "other").migrated[0]!.key).toBe("sess-1");
  });

  it("names the keys a saved panel shows without restoring it, old saves under their migrated keys", () => {
    const list = listOf("A", "B");
    expect(openKeysOf(JSON.parse(JSON.stringify(panelState(list))))).toEqual(["t0", "t1"]);
    const old = { sessions: [{ key: "t0", sessionId: "sess-1" }, { key: "t1" }] };
    const migrated = restorePanel(old, () => undefined, SEED, minter()).migrated;
    expect(openKeysOf(old)).toEqual(migrated.filter((s) => s.sessionId !== null).map((s) => s.key));
  });

  it("opens one blank conversation for a panel that has never been used", () => {
    const list = restoreOld(undefined);
    expect(list.sessions).toHaveLength(1);
    expect(list.sessions[0]!.model).toBe(MODEL);
    expect(list.active).toBe(0);
  });

  it("carries a pre-tab-strip panel's one conversation across, transcript intact", () => {
    const legacy = {
      graphDir: "Noir game",
      model: "opus",
      sessionId: "abc123",
      items: [{ kind: "user", text: "hello" }] as TranscriptItem[],
    };
    const list = restoreOld(legacy);
    expect(list.sessions).toHaveLength(1);
    expect(list.sessions[0]).toMatchObject({ graphDir: "Noir game", model: "opus", sessionId: "abc123" });
    expect(list.sessions[0]!.items).toHaveLength(1);
  });

  it("treats a legacy panel that was never bound as legacy, not as never used", () => {
    const list = restoreOld({ graphDir: null, items: [], sessionId: null });
    expect(list.sessions).toHaveLength(1);
    expect(list.sessions[0]!.graphDir).toBeNull();
  });

  it("restores a tab strip and the tab that was open", () => {
    const list = restoreOld({ sessions: [{ key: "t0", graphDir: "A" }, { key: "t1", graphDir: "B" }], active: 1 });
    expect(list.sessions.map((s) => s.graphDir)).toEqual(["A", "B"]);
    expect(activeSession(list).graphDir).toBe("B");
  });

  it("clamps an active index that outlived its tab", () => {
    const list = restoreOld({ sessions: [{ key: "t0", graphDir: "A" }], active: 4 });
    expect(list.active).toBe(0);
  });

  it("settles a bubble caught mid-stream by the restart", () => {
    const list = restoreOld({ sessions: [{ items: [{ kind: "assistant", markdown: "half", streaming: true }] }] });
    expect(list.sessions[0]!.items[0]).toMatchObject({ streaming: false });
  });

  it("reads a result saved before turns knew how they had ended", () => {
    // Those items only carried `isError`, which conflated a stop with a
    // failure. A restored one can only be read the pessimistic way, but it must
    // at least come back in the shape the panel now draws.
    const list = restoreOld({ sessions: [{ items: [{ kind: "result", costUsd: 0.4, isError: true }, { kind: "result", costUsd: 0.1, isError: false }] }] });
    expect(list.sessions[0]!.items).toEqual([
      { kind: "result", costUsd: 0.4, outcome: "error" },
      { kind: "result", costUsd: 0.1, outcome: "done" },
    ]);
  });

  it("falls back to the default model for a session that has none", () => {
    const list = restoreOld({ sessions: [{ key: "t0" }] });
    expect(list.sessions[0]!.model).toBe(MODEL);
  });

  it("moves a conversation saved on a pinned version onto that version's family", () => {
    const list = restoreOld({ sessions: [{ key: "t0", model: "claude-opus-5" }] });
    expect(list.sessions[0]!.model).toBe("opus");
  });

  it("keeps the effort a conversation was left on", () => {
    const list = restoreOld({ sessions: [{ key: "t0", effort: "max" }] });
    expect(list.sessions[0]!.effort).toBe("max");
  });

  it("seeds the effort of a panel written before effort existed", () => {
    const list = restoreOld({ sessions: [{ key: "t0", graphDir: "A" }] });
    expect(list.sessions[0]!.effort).toBe(SEED.effort);
  });

  it("does not pass on a stored effort that is not a level", () => {
    // Straight to the CLI otherwise, which rejects the session outright.
    const list = restoreOld({ sessions: [{ key: "t0", effort: "ludicrous" }] });
    expect(list.sessions[0]!.effort).toBe(DEFAULT_EFFORT);
  });

  it("keeps an effort the session's own model cannot use", () => {
    // The preference outlives the model: move this tab back off Haiku and the
    // level you picked is still there.
    const list = restoreOld({ sessions: [{ key: "t0", model: "haiku", effort: "max" }] });
    expect(list.sessions[0]!.effort).toBe("max");
  });
});

describe("highestApprovalSeq", () => {
  it("is zero for a transcript with no cards", () => {
    expect(highestApprovalSeq([{ kind: "user", text: "hi" } as TranscriptItem])).toBe(0);
  });

  it("finds the highest ordinal, not the last one", () => {
    const items = [
      { kind: "approval", id: "a7" },
      { kind: "approval", id: "a3" },
    ] as TranscriptItem[];
    expect(highestApprovalSeq(items)).toBe(7);
  });
});

describe("sharedGraphs", () => {
  it("names a graph bound twice in one panel", () => {
    expect([...sharedGraphs([["A", "B", "A"]])]).toEqual(["A"]);
  });

  it("names a graph bound once in each of two panels", () => {
    expect([...sharedGraphs([["A"], ["A"]])]).toEqual(["A"]);
  });

  it("says nothing about a graph bound once, or about unbound tabs", () => {
    expect([...sharedGraphs([["A", null], [null, "B"]])]).toEqual([]);
  });
});
