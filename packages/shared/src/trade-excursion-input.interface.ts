/**
 * The trade facts an excursion reading needs. A closed trade fills
 * every field straight from its PineTradeView; a still-open
 * position leaves the exit fields out, and its excursion runs to
 * the series' last bar instead of stopping at an exit that has
 * not happened yet.
 */
export interface TradeExcursionInput {
  readonly direction: 'long' | 'short'
  readonly entryPrice: number
  readonly qty: number
  readonly entryTimeMs: number
  readonly entryBarIndex?: number | undefined
  readonly exitTimeMs?: number | undefined
  readonly exitBarIndex?: number | undefined
}
