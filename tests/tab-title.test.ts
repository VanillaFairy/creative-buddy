import { describe, it, expect } from "vitest";
import { TITLE_MAX, cleanTitle, titleExcerpt } from "../src/chat/tab-title";
import type { TranscriptItem } from "../src/chat/transcript";

describe("titleExcerpt", () => {
  it("has nothing to offer before anyone has spoken", () => {
    const items: TranscriptItem[] = [{ kind: "notice", tone: "info", text: "Bound to Noir game" }];
    expect(titleExcerpt(items)).toBeNull();
  });

  it("carries both sides of the conversation and nothing else", () => {
    const items: TranscriptItem[] = [
      { kind: "user", text: "Let's plan the heist chapter" },
      { kind: "tool", id: "t1", name: "Read", line: "Read Heist.md", done: true, at: 0, doneAt: 1 },
      { kind: "assistant", markdown: "Who is the inside man?", streaming: false },
    ];
    const excerpt = titleExcerpt(items)!;
    expect(excerpt).toContain("Let's plan the heist chapter");
    expect(excerpt).toContain("Who is the inside man?");
    expect(excerpt).not.toContain("Read Heist.md");
  });

  it("keeps a long conversation's opening and its latest turn", () => {
    const opening = "We are designing a noir detective game.";
    const latest = "Now the ending: does the detective walk away?";
    const items: TranscriptItem[] = [
      { kind: "user", text: opening },
      ...Array.from({ length: 200 }, (): TranscriptItem => ({ kind: "assistant", markdown: "filler ".repeat(50), streaming: false })),
      { kind: "user", text: latest },
    ];
    const whole = items.map((i) => ("text" in i ? i.text : "markdown" in i ? i.markdown : "")).join("\n").length;
    const excerpt = titleExcerpt(items)!;
    expect(excerpt.length).toBeLessThan(whole);
    expect(excerpt).toContain(opening);
    expect(excerpt).toContain(latest);
  });
});

describe("cleanTitle", () => {
  it("takes the title out of whatever the model wrapped it in", () => {
    expect(cleanTitle('Title: "Heist chapter planning."\n\nThis captures the topic.')).toBe("Heist chapter planning");
    expect(cleanTitle("## **Noir ending**")).toBe("Noir ending");
  });

  it("never returns more than the limit, cutting at a word", () => {
    const long = "The detective who never quite walks away from the city";
    const title = cleanTitle(long);
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(long.startsWith(title)).toBe(true);
    expect(long[title.length]).toBe(" ");
  });

  it("gives back nothing when the reply holds no title", () => {
    expect(cleanTitle('  ""\n')).toBe("");
  });
});
