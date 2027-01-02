import { type PineCandle } from './pine-candle.interface.js'
import { type PineHostData } from './pine-host-data-interface.interface.js'
import { type PineInputValue } from './pine-input-value.type.js'
import { type PineSymbolInfo } from './pine-symbol-info.interface.js'

export interface PineRunRequest {
  readonly protocolVersion: number
  readonly source: string
  readonly symbol: string
  /** Pine timeframe spelling ("60", "D", ...), already mapped. */
  readonly timeframe: string
  /**
   * The instrument facts the host knows (`syminfo.*`): mintick,
   * type, currencies. Absent fields fall back to the derivation in
   * `derivePineSymbolInfo`, and from there to the engine's defaults.
   */
  readonly symbolInfo?: PineSymbolInfo
  readonly candles: readonly PineCandle[]
  /**
   * Host-supplied data for the script's `request.*` calls, fetched by
   * a two-pass host after a first run reported what was missing.
   * Absent on first passes and on hosts that cannot fetch.
   */
  readonly hostData?: PineHostData
  /** Input overrides by engine input id; absent keys keep script defaults. */
  readonly inputs: Readonly<Record<string, PineInputValue>>
  /**
   * Strategy property overrides by engine property key; absent keys
   * keep the script's declared values (the same contract as inputs).
   */
  readonly properties?: Readonly<Record<string, PineInputValue>>
  /**
   * Library sources keyed by import path ("user/name/version"). There is
   * no library store yet, so the web client sends none and scripts that
   * import libraries fail compile with the engine's own message.
   */
  readonly libraries?: Readonly<Record<string, string>>
  /**
   * Lean projection for batch consumers (walk-forward): the result
   * carries trades, equity, summary, inputs, properties and errors
   * only — no series, fills, drawings, tables or logs cross the wire.
   * The engine computes identically; only the projection shrinks.
   */
  readonly lean?: boolean
  /**
   * The app timeframe the worker scores the finished run against:
   * when set, the worker attaches the run's strategy metrics to
   * the result (see PineRunResult.metrics), so the batch consumer
   * never recomputes them on the UI thread. Only the walk-forward
   * runner sets it; the chart's own runs leave it absent.
   */
  readonly metricsTimeframe?: string
}
