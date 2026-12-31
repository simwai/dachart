/** An engine error anchored to a Pine source position (1-based line). */
export interface PineErrorView {
  readonly phase: "parse" | "transpile" | "runtime"
  readonly line?: number
  /** 0-based column, as the engine reports it. */
  readonly col?: number
  readonly message: string
  readonly severity: "error" | "warning"
  /** 0-based bar a runtime error was raised on, when known. */
  readonly bar?: number
}
