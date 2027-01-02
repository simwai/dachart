import { type Candle } from '@dachart/shared/candle.interface.js'

/**
 * The Strategy Tester's own history loading. A tester run must not
 * depend on how much history the chart happens to have preloaded:
 * the same strategy over the same range produced different numbers
 * depending on how far the user had scrolled, because the run fed on
 * the chart's series. The tester therefore pages the candles
 * endpoint itself, from the newest bar backwards, until the
 * selected range is covered, the source runs out of bars, or the
 * series cap stops the walk -- and reports which of the three ended
 * it, so a shortfall is a stated fact, never a silent one.
 */
/** One page of the candles endpoint: the newest page (no end), or
 * the page of bars ending at endMs (the endpoint's `end` anchor). */
export type FetchHistoryPage = (endMs: number | undefined) => Promise<readonly Candle[]>
