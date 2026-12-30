// The picker marks each entry with the kind its own declaration
// states, so a reader can tell an indicator from a strategy before
// opening it. The declaration is the only authority: a name that
// merely mentions "strategy" says nothing, and a source without a
// declaration (or a library, which is neither) gets no mark rather
// than a guessed one.

export type ScriptKind = "strategy" | "indicator"

const DECLARATION = /^\s*(strategy|indicator|study|library)\s*\(/

export function scriptKindOf(source: string): ScriptKind | undefined {
  for (const line of source.split("\n")) {
    // A commented-out declaration is not a declaration.
    if (line.trimStart().startsWith("//")) {
      continue
    }
    const match = DECLARATION.exec(line)
    if (match === null) {
      continue
    }
    if (match[1] === "strategy") {
      return "strategy"
    }
    if (match[1] === "indicator" || match[1] === "study") {
      return "indicator"
    }
    return undefined
  }
  return undefined
}
