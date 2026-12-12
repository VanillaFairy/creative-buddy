import { describe, it, expect } from "vitest";
import { archive, forget, historyRow, restoreHistory } from "../src/chat/history";
import { emptySession } from "../src/chat/sessions";
import { TranscriptItem } from "../src/chat/transcript";

const SEED = { model: "sonnet", effort: "high" } as const;
const SAID: TranscriptItem[] = [{ kind: "user", text: "hello" }];

function used(key: string, graphDir: string, title: string | null = null) {
  return { ...emptySession(key, SEED, graphDir), title, sessionId: `s-${key}`, items: SAID };
}

describe("archive", () => {
  it("puts a closed conversation at the top, and drops one nobody said anything in", () => {
    let history = archive([], used("t0", "A"), "h1", 100);
    history = archive(history, used("t1", "B"), "h2", 200);
    history = archive(history, emptySession("t2", SEED, "C"), "h3", 300);
    expect(history.map((e) => e.id)).toEqual(["h2", "h1"]);
  });

  it("keeps a reply cut off by the close as finished text, the way a restart does", () => {
    const cut: TranscriptItem[] = [...SAID, { kind: "assistant", markdown: "Well,", streaming: true }];
    const [entry] = archive([], { ...used("t0", "A"), items: cut }, "h1", 100);
    expect(entry!.session.items[1]).toMatchObject({ streaming: false });
  });
});

describe("forget", () => {
  it("throws away one conversation and keeps the rest", () => {
    const history = archive(archive([], used("t0", "A"), "h1", 100), used("t1", "B"), "h2", 200);
    expect(forget(history, "h2").map((e) => e.id)).toEqual(["h1"]);
  });
});

describe("restoreHistory", () => {
  it("reads back what was written, transcript and all", () => {
    const history = archive([], used("t0", "Noir game", "Plot holes"), "h1", 100);
    expect(restoreHistory(JSON.parse(JSON.stringify({ entries: history })), SEED)).toEqual(history);
  });

  it("starts empty from no file, and skips a row it cannot identify", () => {
    expect(restoreHistory(undefined, SEED)).toEqual([]);
    const good = archive([], used("t0", "A"), "h1", 100)[0]!;
    const rows = [{ closedAt: 5, session: good.session }, { id: "h0", session: good.session }, good];
    expect(restoreHistory({ entries: rows }, SEED).map((e) => e.id)).toEqual(["h1"]);
  });
});

describe("historyRow", () => {
  it("names the project under a conversation you renamed, and not under one that already shows it", () => {
    expect(historyRow(archive([], used("t0", "Games/Noir game", "Plot holes"), "h1", 1)[0]!, "Vault")).toMatchObject({
      label: "Plot holes",
      project: "Noir game",
    });
    expect(historyRow(archive([], used("t0", "Games/Noir game"), "h1", 1)[0]!, "Vault")).toMatchObject({
      label: "Noir game",
      project: null,
    });
  });
});
