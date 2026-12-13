import { describe, it, expect } from "vitest";
import { HistoryEntry, dropUnstarted, forget, historyRows, record, release, restoreHistory } from "../src/chat/history";
import { ChatSession, emptySession } from "../src/chat/sessions";
import { TranscriptItem } from "../src/chat/transcript";

const SEED = { model: "sonnet", effort: "high" } as const;
const SAID: TranscriptItem[] = [{ kind: "user", text: "hello" }];
const NONE: ReadonlySet<string> = new Set();

function used(key: string, graphDir: string, title: string | null = null): ChatSession {
  return { ...emptySession(key, SEED, graphDir), title, sessionId: `s-${key}`, items: SAID };
}

const keys = (history: HistoryEntry[]) => history.map((e) => e.session.key);

describe("record", () => {
  it("keeps one row per conversation, the latest change on top", () => {
    let history = record([], used("a", "A"), 100);
    history = record(history, used("b", "B"), 200);
    history = record(history, { ...used("a", "A"), title: "Renamed" }, 300);
    expect(keys(history)).toEqual(["a", "b"]);
    expect(history[0]!.session.title).toBe("Renamed");
  });
});

describe("release", () => {
  it("keeps a started conversation, closed on top, and drops one never started", () => {
    let history = record(record([], used("a", "A"), 100), used("b", "B"), 200);
    history = release(history, used("a", "A"), 300);
    expect(keys(history)).toEqual(["a", "b"]);
    const draft = emptySession("c", SEED, "C");
    expect(keys(release(record(history, draft, 400), draft, 500))).toEqual(["a", "b"]);
  });

  it("keeps a reply cut off by the close as finished text, the way a restart does", () => {
    const cut: TranscriptItem[] = [...SAID, { kind: "assistant", markdown: "Well,", streaming: true }];
    const [entry] = release([], { ...used("a", "A"), items: cut }, 100);
    expect(entry!.session.items[1]).toMatchObject({ streaming: false });
  });
});

describe("forget", () => {
  it("throws away one conversation and keeps the rest", () => {
    const history = record(record([], used("a", "A"), 100), used("b", "B"), 200);
    expect(keys(forget(history, "b"))).toEqual(["a"]);
  });
});

describe("dropUnstarted", () => {
  it("drops a never-started conversation no panel shows, and keeps one a panel does", () => {
    const history = [emptySession("x", SEED, "X"), emptySession("y", SEED, "Y"), used("a", "A")].reduce(
      (h: HistoryEntry[], s, i) => record(h, s, i),
      [],
    );
    expect(keys(dropUnstarted(history, new Set(["y"])))).toEqual(["a", "y"]);
  });
});

describe("historyRows", () => {
  it("lists started conversations that are not open, newest first", () => {
    let history = record([], used("a", "A"), 100);
    history = record(history, emptySession("draft", SEED, "D"), 200);
    history = record(history, used("b", "B"), 300);
    history = record(history, used("c", "C"), 400);
    expect(historyRows(history, new Set(["c"]), "Vault").map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("names the project under a conversation you renamed, and not under one that already shows it", () => {
    expect(historyRows(record([], used("a", "Games/Noir game", "Plot holes"), 1), NONE, "Vault")[0]).toMatchObject({
      label: "Plot holes",
      project: "Noir game",
    });
    expect(historyRows(record([], used("a", "Games/Noir game"), 1), NONE, "Vault")[0]).toMatchObject({
      label: "Noir game",
      project: null,
    });
  });
});

describe("restoreHistory", () => {
  it("reads back what was written, title and transcript and all", () => {
    const history = record(record([], used("a", "Noir game", "Plot holes"), 100), emptySession("d", SEED, "D"), 200);
    expect(restoreHistory(JSON.parse(JSON.stringify({ entries: history })), SEED)).toEqual(history);
  });

  it("starts empty from no file, and skips a row it cannot place", () => {
    expect(restoreHistory(undefined, SEED)).toEqual([]);
    const good = record([], used("a", "A"), 100)[0]!;
    expect(keys(restoreHistory({ entries: [{ session: good.session }, good] }, SEED))).toEqual(["a"]);
  });

  it("reads a file of closed conversations, keyed by Claude session id, newest first", () => {
    const old = {
      entries: [
        { id: "h1", closedAt: 100, session: { ...used("t0", "A"), sessionId: "sess-1" } },
        { id: "h2", closedAt: 200, session: { ...used("t0", "B"), sessionId: null } },
      ],
    };
    const history = restoreHistory(old, SEED);
    expect(keys(history)).toEqual(["h2", "sess-1"]);
    expect(history.map((e) => e.usedAt)).toEqual([200, 100]);
  });
});
