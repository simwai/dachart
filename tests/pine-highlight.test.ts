// Tokenizer evidence: the overlay editor's alignment rests on the
// tokenizer being lossless, and the themes rest on the classification.

import { describe, expect, it } from "vitest";

import { tokenizePine, type TokenSegment } from "../src/web/pine/pine-highlight.js";

function kindsOf(source: string): [string, string][] {
  return tokenizePine(source).map((segment) => [segment.text, segment.kind]);
}

function kindAt(source: string, text: string): string | undefined {
  return tokenizePine(source).find((segment) => segment.text === text)?.kind;
}

const SAMPLE = `//@version=5
strategy("EMA Cross", overlay=true, initial_capital=10000)
fastLen = input.int(9, "Fast", minval=2)
fast = ta.ema(close, fastLen)
col = fast > slow ? color.green : #FF0000
if ta.crossover(fast, slow) and not na
    strategy.entry("Long", strategy.long)
// a comment with "quotes" and 123
label = "value 42"
`;

describe("tokenizePine", () => {
  it("is lossless: segment texts reproduce the source exactly", () => {
    const joined = tokenizePine(SAMPLE)
      .map((segment) => segment.text)
      .join("");
    expect(joined).toBe(SAMPLE);
  });

  it("classifies the token kinds the themes colour", () => {
    expect(kindAt(SAMPLE, "strategy")).toBe("keyword");
    expect(kindAt(SAMPLE, '"EMA Cross"')).toBe("string");
    expect(kindAt(SAMPLE, "10000")).toBe("number");
    expect(kindAt(SAMPLE, "ta")).toBe("builtin");
    expect(kindAt(SAMPLE, "ema")).toBe("function");
    expect(kindAt(SAMPLE, "input")).toBe("builtin");
    expect(kindAt(SAMPLE, "int")).toBe("function"); // input.int: member of a namespace call
    expect(kindAt(SAMPLE, "#FF0000")).toBe("constant");
    expect(kindAt(SAMPLE, "green")).toBe("constant"); // color.green
    expect(kindAt(SAMPLE, "na")).toBe("constant");
    expect(kindAt(SAMPLE, "and")).toBe("keyword");
    expect(kindAt(SAMPLE, "if")).toBe("keyword");
  });

  it("keeps comment text out of string classification", () => {
    const segments: TokenSegment[] = tokenizePine(SAMPLE);
    const comment = segments.find((segment) => segment.text.includes("a comment"));
    expect(comment?.kind).toBe("comment");
  });

  it("does not split a string containing comment markers", () => {
    const segments = tokenizePine('x = "a // b" // real comment\n');
    expect(segments.find((segment) => segment.text === '"a // b"')?.kind).toBe("string");
    expect(segments.find((segment) => segment.text === "// real comment")?.kind).toBe("comment");
    expect(kindsOf('x = "a // b"').map(([, kind]) => kind)).not.toContain("comment");
  });
});
