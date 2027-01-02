import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import type { TesterProperties } from '@dachart/shared/tester-properties.js'
import { type TesterRangeSelection } from '@dachart/shared/tester-range.js'
import type { WfoConfig, WfoResultSummary } from '@dachart/shared/wfo.js'
import { type TesterCoverage } from '../pine/tester-coverage.interface.js'

export interface TesterPanelEntry {
  readonly kind: 'tester'
  readonly key: string
  readonly name: string
  /**
   * The strategy's eye state in its chart legend: an eye-hidden
   * strategy stays listed (so the panel knows it exists) but is no
   * tester candidate. Absent means visible.
   */
  readonly hidden?: boolean | undefined
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
  readonly timeframe: string
  /** Absent for panes whose source supplies no funding history. */
  readonly symbolId: string | undefined
  readonly source: CandleSource | undefined
  /**
   * The pane's candle source, ungated: `source` above only names
   * funding-served markets (it steers the funding fetch), while
   * the walk-forward panel's market mapping — the Community Best
   * key above all — needs the market the run actually traded,
   * funding or not.
   */
  readonly marketSource?: CandleSource | undefined
  /**
   * The tester window stored on the strategy's layout instance;
   * absent = the full range.
   */
  readonly testerRange?: TesterRangeSelection | undefined
  /**
   * The tester property overrides stored on the strategy's layout
   * instance; absent = the script's declared values.
   */
  readonly testerProperties?: TesterProperties | undefined
  /**
   * What the tester's full-history run actually covered; absent
   * while that run is still loading (the entry then shows the
   * chart's run).
   */
  readonly coverage?: TesterCoverage | undefined
  /**
   * A full-history load or the re-run it feeds is in flight for
   * this entry. The header states it, because the run on show is
   * the previous one until the new run lands: a range pick that
   * looks ignored for seconds reads as a dead product.
   */
  readonly loading?: boolean | undefined
  readonly standalone?: boolean
  /** The script source the walk-forward mode runs candidates from;
   * absent = the entry cannot offer WFO. */
  readonly scriptSource?: string | undefined
  /** The pane's symbol, the identity WFO candidates execute on. */
  readonly symbol?: string | undefined
  /** The walk-forward config stored on the strategy's layout
   * instance; absent = no WFO run configured yet. */
  readonly wfoConfig?: WfoConfig | undefined
  /** The headline summary of the instance's last WFO result. */
  readonly wfoResultSummary?: WfoResultSummary | undefined
  /**
   * The input overrides stored on the strategy's layout instance
   * — what the instance actually runs with, as opposed to a
   * result's input views, whose current values report the
   * declared defaults. The optimisation panel reads them for its
   * pre-run overwrite warning.
   */
  readonly instanceInputs?: Readonly<Record<string, PineInputValue>> | undefined
}
