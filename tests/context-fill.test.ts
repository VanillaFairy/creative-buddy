import { describe, it, expect } from "vitest";
import { fillPercent, fillTitle, fillTone } from "../src/chat/context-fill";

const fill = (usedTokens: number, maxTokens = 200_000) => ({ usedTokens, maxTokens });

describe("fillPercent", () => {
  it("rounds the share of the window to a whole percent", () => {
    expect(fillPercent(fill(21_000))).toBe(Math.round((21_000 / 200_000) * 100));
  });

  it("stays inside 0–100 when the CLI over-reports", () => {
    expect(fillPercent(fill(250_000))).toBe(100);
  });

  it("reads a window with no size as unused rather than dividing by zero", () => {
    expect(fillPercent(fill(5_000, 0))).toBe(0);
  });
});

describe("fillTone", () => {
  it("turns warm at 60% and hot at 85%", () => {
    expect(fillTone(fill(118_000))).toBe("calm");
    expect(fillTone(fill(120_000))).toBe("warm");
    expect(fillTone(fill(170_000))).toBe("hot");
  });
});

describe("fillTitle", () => {
  it("names both counts in thousands", () => {
    expect(fillTitle(fill(42_400))).toBe("42k of 200k tokens in context");
  });
});
