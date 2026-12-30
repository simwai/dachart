/** One `log.info` / `log.warning` / `log.error` line a script emitted. */
export interface PineLogView {
  readonly level: "info" | "warning" | "error"
  readonly message: string
  /** 0-based bar the line was emitted on. */
  readonly bar: number
  /** The bar's open time, epoch ms. */
  readonly timeMs: number
}
