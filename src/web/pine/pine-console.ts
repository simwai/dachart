import { type PineRunResult } from "../../shared/pine-run-result.js"

export type PineConsoleKind = "compile" | "runtime" | "log"

export type PineConsoleLevel = "error" | "warning" | "info"

export interface PineConsoleEntry {
  readonly kind: PineConsoleKind
  readonly level: PineConsoleLevel
  readonly message: string
  /** 1-based source line, for diagnostics that carry one. */
  readonly line?: number
  /** 0-based source column, as the engine reports it. */
  readonly col?: number
  /** 0-based bar the entry belongs to, for runtime errors and logs. */
  readonly bar?: number
  /** Bar open time (epoch ms), for log entries. */
  readonly timeMs?: number
}

/**
 * Entries the console renders at most. The runner already caps a
 * run's log lines below this, so the cap here only bites on a result
 * heavy with diagnostics; diagnostics sort first precisely so a cut
 * can never hide an error behind log noise.
 */
export const MAX_CONSOLE_ENTRIES = 1000

export interface PineConsoleModel {
  readonly entries: readonly PineConsoleEntry[]
  /** Entries the display cap dropped, 0 when it did not bite. */
  readonly truncated: number
  readonly errorCount: number
  readonly warningCount: number
}

export function buildConsoleModel(result: PineRunResult): PineConsoleModel {
  const compile: PineConsoleEntry[] = []
  const runLevel: PineConsoleEntry[] = []
  for (const error of result.errors) {
    const entry: PineConsoleEntry = {
      kind: error.phase === "runtime" ? "runtime" : "compile",
      level: error.severity,
      message: error.message,
      ...(error.line !== undefined ? { line: error.line } : {}),
      ...(error.col !== undefined ? { col: error.col } : {}),
      ...(error.bar !== undefined ? { bar: error.bar } : {}),
    }
    if (entry.kind === "compile") {
      compile.push(entry)
    } else {
      runLevel.push(entry)
    }
  }
  for (const entry of result.logs) {
    runLevel.push({
      kind: "log",
      level: entry.level,
      message: entry.message,
      bar: entry.bar,
      timeMs: entry.timeMs,
    })
  }
  // Logs arrive in bar order and a runtime error belongs on its bar,
  // so the two merge by bar; an entry without a bar keeps its place
  // after the barred ones (stable sort, bar-less counts as last).
  runLevel.sort((a, b) => (a.bar ?? Number.POSITIVE_INFINITY) - (b.bar ?? Number.POSITIVE_INFINITY))
  // The result's warning strings are notes the engine produced while
  // running (unsupported arguments it ignored, data it had to derive),
  // not compiler output, so they sit with the run's entries, ahead of
  // the bar-ordered ones: they describe the run as a whole.
  const hostWarnings: PineConsoleEntry[] = result.warnings.map((message) => ({
    kind: "runtime",
    level: "warning",
    message,
  }))
  const all = [...compile, ...hostWarnings, ...runLevel]
  const entries = all.slice(0, MAX_CONSOLE_ENTRIES)
  return {
    entries,
    truncated: all.length - entries.length,
    errorCount: entries.filter((entry) => entry.level === "error").length,
    warningCount: entries.filter((entry) => entry.level === "warning").length,
  }
}
