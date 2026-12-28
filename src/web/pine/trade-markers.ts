import type { PineCandle, PineRunResult, PineTradeView } from "../../shared/pine.js"

// The marker palette of Simon's Pine strategy template (Octopus):
// entries and exits float at a smoothed close instead of hugging the
// bar extremes, in these colours.
const LONG_ENTRY_COLOR = "#68df99" // mediumAquamarine
const SHORT_ENTRY_COLOR = "#ef922e" // carrotOrange
const LONG_EXIT_COLOR = "#abedc6" // magicMint
const SHORT_EXIT_COLOR = "#f2a654" // rajah

/**
 * Length of the smoothed close the markers anchor to. Simon's Octopus
 * anchors its shapes on a 100-period moving average of the close; the
 * DaChart reading is the plain SMA of the chart's own closes, because
 * the anchor only positions the glyphs and must exist for every bar a
 * fill can land on.
 */
export const SMOOTHED_CLOSE_LENGTH = 100

/** One chart marker for a strategy fill, in the main chart's terms. */
export interface TradeMarker {
  readonly timeMs: number
  /** The invisible smoothed close at the fill's bar: the glyph's anchor. */
  readonly anchorPrice: number
  /** Which side of the anchor the glyph sits on. */
  readonly placement: "above" | "below"
  readonly shape: "arrowUp" | "arrowDown" | "circle"
  readonly color: string
  readonly text: string
}

// The engine names an unnamed close "Close entry(s) order Long/Short",
// which is far too long to sit beside a glyph on a phone-width chart.
// The compact tag keeps the side and drops the filler; a script that
// names its own exit keeps its name untouched.
const ENGINE_CLOSE_LABEL = /^Close entry\(s\) order (Long|Short)\b.*$/i

export function compactExitLabel(exitId: string | undefined, direction: "long" | "short"): string {
  if (exitId === undefined) {
    return direction === "long" ? "Close Long" : "Close Short"
  }
  const match = ENGINE_CLOSE_LABEL.exec(exitId.trim())
  const side = match?.[1]
  if (side === undefined) {
    return exitId
  }
  const titled = side.charAt(0).toUpperCase() + side.slice(1).toLowerCase()
  return `Close ${titled}`
}

function formatPnl(pnl: number): string {
  const magnitude = Math.abs(pnl).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${pnl < 0 ? "-" : "+"}${magnitude}`
}

/**
 * The smoothed close per bar, as prefix means over a window that is
 * partial at the start of the series: Pine's ta.sma is na for the
 * first length-1 bars, but a fill there still needs its anchor, and a
 * partial window keeps it close to the price it belongs to.
 */
function smoothedCloses(candles: readonly PineCandle[]): number[] {
  const anchors: number[] = []
  let windowSum = 0
  for (let index = 0; index < candles.length; index += 1) {
    windowSum += candles[index]?.close ?? 0
    if (index >= SMOOTHED_CLOSE_LENGTH) {
      windowSum -= candles[index - SMOOTHED_CLOSE_LENGTH]?.close ?? 0
    }
    const count = Math.min(index + 1, SMOOTHED_CLOSE_LENGTH)
    anchors.push(windowSum / count)
  }
  return anchors
}

interface AnchorLookup {
  /** The smoothed close at a bar, falling back to the fill's own price. */
  at(barIndex: number | undefined, timeMs: number, fallbackPrice: number): number
}

function anchorLookup(candles: readonly PineCandle[] | undefined): AnchorLookup {
  if (!candles || candles.length === 0) {
    return { at: (_index, _timeMs, fallbackPrice) => fallbackPrice }
  }
  const anchors = smoothedCloses(candles)
  const indexByTime = new Map<number, number>()
  candles.forEach((candle, index) => indexByTime.set(candle.time, index))
  return {
    at(barIndex, timeMs, fallbackPrice) {
      // The engine's bar index is trusted only when its bar is the one
      // the fill names; a replay-trimmed candle set can shift indices.
      const indexed =
        barIndex !== undefined && candles[barIndex]?.time === timeMs ? barIndex : undefined
      const index = indexed ?? indexByTime.get(timeMs)
      return index !== undefined ? (anchors[index] ?? fallbackPrice) : fallbackPrice
    },
  }
}

function entryMarker(
  trade: PineTradeView,
  showLabels: boolean,
  anchors: AnchorLookup,
): TradeMarker {
  const long = trade.direction === "long"
  return {
    timeMs: trade.entryTimeMs,
    anchorPrice: anchors.at(trade.entryBarIndex, trade.entryTimeMs, trade.entryPrice),
    placement: long ? "below" : "above",
    shape: long ? "arrowUp" : "arrowDown",
    color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
    text: showLabels ? (trade.entryId ?? "Entry") : "",
  }
}

// An exit shares its bar with the next entry on a reversing strategy.
// The exit therefore gets a shape entries never use, its own colour,
// and the opposite side of the anchor, and its label names the close
// and carries the trade's result, so it reads as an exit even where
// the two markers stack near the same smoothed close.
function exitMarker(
  trade: PineTradeView,
  showExitLabels: boolean,
  anchors: AnchorLookup,
): TradeMarker {
  const label = compactExitLabel(trade.exitId, trade.direction)
  const long = trade.direction === "long"
  return {
    timeMs: trade.exitTimeMs,
    anchorPrice: anchors.at(trade.exitBarIndex, trade.exitTimeMs, trade.exitPrice),
    placement: long ? "above" : "below",
    shape: "circle",
    color: long ? LONG_EXIT_COLOR : SHORT_EXIT_COLOR,
    text: showExitLabels ? `${label} (${formatPnl(trade.pnl)})` : "",
  }
}

/** Display choices for one instance's markers, from its settings. */
export interface TradeMarkerOptions {
  /**
   * Whether the markers carry their text tags. The chart splits each
   * marker into its glyph (drawn on the graphics primitive) and its
   * text (a tag beside the glyph) and drops the tag when the text is
   * empty, so blanking the text hides the tags while the arrows and
   * circles stay — TradingView's order-labels toggle.
   */
  readonly showLabels?: boolean
  /**
   * Whether the exit markers carry their tags. Exit tags are the
   * verbose ones, so unlike the entry tags they are opt-in: absent
   * means hidden, and the study's order-labels setting is what opts
   * in. The exit glyphs themselves always draw.
   */
  readonly showExitLabels?: boolean
  /** The bars the run executed on; their closes feed the anchor. */
  readonly candles?: readonly PineCandle[]
}

/**
 * The markers for one applied run: entries and exits of every closed
 * trade, plus the open position's entry. Every glyph anchors to the
 * invisible smoothed close at its bar — an up arrow under it for a
 * long entry, a circle above it for the exit — the marker style of
 * Simon's Pine strategy template. Non-strategy runs have no fills to
 * mark.
 */
export function buildTradeMarkers(
  result: PineRunResult,
  options?: TradeMarkerOptions,
): TradeMarker[] {
  if (result.meta?.kind !== "strategy") {
    return []
  }
  const showLabels = options?.showLabels !== false
  const showExitLabels = options?.showExitLabels === true
  const anchors = anchorLookup(options?.candles)
  const markers: TradeMarker[] = []
  for (const trade of result.trades) {
    markers.push(entryMarker(trade, showLabels, anchors))
    markers.push(exitMarker(trade, showExitLabels, anchors))
  }
  const open = result.openPosition
  if (open?.entryTimeMs !== undefined) {
    const long = open.size > 0
    markers.push({
      timeMs: open.entryTimeMs,
      anchorPrice: anchors.at(undefined, open.entryTimeMs, open.entryPrice ?? open.avgPrice),
      placement: long ? "below" : "above",
      shape: long ? "arrowUp" : "arrowDown",
      color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
      text: showLabels ? "Open" : "",
    })
  }
  return markers
}
