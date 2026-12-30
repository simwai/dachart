import { type PineCandle } from "../../shared/pine-candle.js"
import { type PineDrawingView } from "../../shared/pine-drawing-view.js"
import { type PineRunResult } from "../../shared/pine-run-result.js"
import { type PineTradeView } from "../../shared/pine-trade-view.js"
import { formatNumber, i18n } from "../i18n"

// The marker palette of Simon's Pine strategy template (Octopus),
// in these colours.
const LONG_ENTRY_COLOR = "#68df99" // mediumAquamarine
const SHORT_ENTRY_COLOR = "#ef922e" // carrotOrange
const LONG_EXIT_COLOR = "#abedc6" // magicMint
const SHORT_EXIT_COLOR = "#f2a654" // rajah

/** One chart marker for a strategy fill, in the main chart's terms. */
export interface TradeMarker {
  readonly timeMs: number
  /**
   * The fill bar's own extreme on the glyph's side: its low for a
   * glyph below the bar, its high for one above. The glyph floats a
   * fixed screen gap outside this price, so it stays tied to its bar
   * at any bar size.
   */
  readonly anchorPrice: number
  /** Which side of the bar the glyph sits on. */
  readonly placement: "above" | "below"
  readonly shape: "arrowUp" | "arrowDown" | "circle"
  readonly color: string
  readonly text: string
}

// The engine names its own closes with order-type prose, not with
// the script's words: a whole-position close is "Close position
// order" and an entry close is "Close entry(s) order <entry id>".
// Both are far too long to sit beside a glyph on a phone-width
// chart, so they compact to the trade's own side tag; a script that
// names its own exit ("Stop Loss", "TP1") keeps its name untouched.
const ENGINE_CLOSE_LABELS: readonly RegExp[] = [
  /^Close entry\(s\) order\b.*$/i,
  /^Close position order$/i,
]

export function compactExitLabel(exitId: string | undefined, direction: "long" | "short"): string {
  const sideTag = i18n.global.t(
    direction === "long" ? "results.markers.closeLong" : "results.markers.closeShort",
  )
  if (exitId === undefined) {
    return sideTag
  }
  return ENGINE_CLOSE_LABELS.some((pattern) => pattern.test(exitId.trim())) ? sideTag : exitId
}

function formatPnl(pnl: number): string {
  const magnitude = formatNumber(Math.abs(pnl), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${pnl < 0 ? "-" : "+"}${magnitude}`
}

interface BarLookup {
  /**
   * The fill bar's extreme on the glyph's side — its low for a glyph
   * below the bar, its high for one above — falling back to the
   * fill's own price when the bar is not in the supplied candles.
   */
  extremeAt(
    barIndex: number | undefined,
    timeMs: number,
    side: "above" | "below",
    fallbackPrice: number,
  ): number
}

// The glyphs used to anchor to an invisible SMA of the close, after
// Simon's Octopus template. He abandoned that anchor on 2026-12-30:
// a long smoothing length lags far behind a fast move, so the glyphs
// floated away from the bars their fills belonged to. The bar's own
// extreme cannot drift away from its bar.
function barLookup(candles: readonly PineCandle[] | undefined): BarLookup {
  const indexByTime = new Map<number, number>()
  candles?.forEach((candle, index) => indexByTime.set(candle.time, index))
  return {
    extremeAt(barIndex, timeMs, side, fallbackPrice) {
      // The engine's bar index is trusted only when its bar is the one
      // the fill names; a replay-trimmed candle set can shift indices.
      const indexed =
        barIndex !== undefined && candles?.[barIndex]?.time === timeMs ? barIndex : undefined
      const index = indexed ?? indexByTime.get(timeMs)
      const candle = index !== undefined ? candles?.[index] : undefined
      if (!candle) {
        return fallbackPrice
      }
      return side === "below" ? candle.low : candle.high
    },
  }
}

interface ScriptLabel {
  readonly bar: number
  readonly text: string
}

/**
 * The run's own label drawings, reduced to anchor bar and text. A
 * strategy that names its entries with its own labels (the house
 * visualiser ports draw "LONG ACE" beside the fill) would otherwise
 * carry two entry names at one bar: the script's label and the order
 * tag. The script's label is the author's own naming, so it wins and
 * the marker keeps only its arrow.
 */
function scriptLabels(drawings: readonly PineDrawingView[] | undefined): ScriptLabel[] {
  const labels: ScriptLabel[] = []
  for (const drawing of drawings ?? []) {
    if (drawing.kind !== "label") {
      continue
    }
    const rawText = drawing.props["text"]
    const text = typeof rawText === "string" ? rawText.trim().toLowerCase() : ""
    if (text === "") {
      continue
    }
    const x = drawing.props["x"]
    labels.push({ bar: typeof x === "number" ? x : drawing.bar, text })
  }
  return labels
}

/**
 * Whether a script label on the entry's bar names that entry: its
 * text carries the trade's side, the way the ports' entry labels do
 * ("LONG ACE", "SHORT HWMNBN"). A label that says something else
 * (a pattern name, an exit reason) is information of its own and
 * leaves the order tag in place.
 */
function namesEntry(
  labels: readonly ScriptLabel[],
  bar: number | undefined,
  direction: "long" | "short",
): boolean {
  if (bar === undefined) {
    return false
  }
  return labels.some((label) => label.bar === bar && label.text.includes(direction))
}

/**
 * The bar a fill belongs to, under the anchor lookup's trust rule:
 * the engine's index counts only when its bar is the named one,
 * because a replay-trimmed candle set can shift indices.
 */
function entryBarResolver(
  candles: readonly PineCandle[] | undefined,
): (barIndex: number | undefined, timeMs: number) => number | undefined {
  const indexByTime = new Map<number, number>()
  candles?.forEach((candle, index) => indexByTime.set(candle.time, index))
  return (barIndex, timeMs) => {
    if (barIndex !== undefined && candles?.[barIndex]?.time === timeMs) {
      return barIndex
    }
    return indexByTime.get(timeMs) ?? barIndex
  }
}

function entryMarker(trade: PineTradeView, named: boolean, bars: BarLookup): TradeMarker {
  const long = trade.direction === "long"
  const placement = long ? "below" : "above"
  return {
    timeMs: trade.entryTimeMs,
    anchorPrice: bars.extremeAt(
      trade.entryBarIndex,
      trade.entryTimeMs,
      placement,
      trade.entryPrice,
    ),
    placement,
    shape: long ? "arrowUp" : "arrowDown",
    color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
    text: named ? "" : (trade.entryId ?? i18n.global.t("results.markers.entry")),
  }
}

// An exit shares its bar with the next entry on a reversing strategy,
// so it gets a shape entries never use, its own colour, and a label
// naming the close and the trade's result: that is what makes it read
// as an exit. Its side of the bar is the opposite of its entry's:
// over the bar for a long exit, under it for a short exit. (Marker
// correction v2 coded the exits same-side as the entries, from a
// statement Simon has since retracted; his 2026-12-29 correction
// restores the opposite sides.) A same-bar neighbour on the exit's
// side -- the next entry of a reversal -- is the marker unit placer's
// problem: it stacks whole units outward, so a stacked entry and exit
// stay legible.
function exitMarker(trade: PineTradeView, bars: BarLookup): TradeMarker {
  const label = compactExitLabel(trade.exitId, trade.direction)
  const long = trade.direction === "long"
  const placement = long ? "above" : "below"
  return {
    timeMs: trade.exitTimeMs,
    anchorPrice: bars.extremeAt(trade.exitBarIndex, trade.exitTimeMs, placement, trade.exitPrice),
    placement,
    shape: "circle",
    color: long ? LONG_EXIT_COLOR : SHORT_EXIT_COLOR,
    text: `${label} (${formatPnl(trade.pnl)})`,
  }
}

/** Inputs for one instance's markers, beyond the run itself. */
export interface TradeMarkerOptions {
  /** The bars the run executed on; their extremes anchor the glyphs. */
  readonly candles?: readonly PineCandle[]
  /**
   * The run's own drawings. An entry the script already names with
   * its own label keeps the marker's arrow but not its tag, so the
   * entry carries one name, not two.
   */
  readonly drawings?: readonly PineDrawingView[]
}

/**
 * The markers for one applied run: entries and exits of every closed
 * trade, plus the open position's entry. Every glyph anchors to its
 * own bar's extreme: entries sit outside the bar on the trade's side
 * (an up arrow under the bar's low for a long entry, a down arrow
 * over its high for a short entry) and exits on the opposite side (a
 * circle over the bar's high for the long exit, under its low for
 * the short exit). Non-strategy runs have no fills to mark. Every
 * marker carries its text unconditionally: a tester jump lands on a
 * trade's bar, and that bar must never be nameless — the only way a
 * strategy's points lose their labels is the per-instance toggle
 * that removes the markers wholesale. An entry the script names
 * with its own label keeps its arrow but not its tag: one entry,
 * one name.
 */
export function buildTradeMarkers(
  result: PineRunResult,
  options?: TradeMarkerOptions,
): TradeMarker[] {
  return buildTradeMarkersFromParts(result.meta, result.trades, result.openPosition, {
    ...options,
    drawings: options?.drawings ?? result.drawings,
  })
}

/**
 * The same markers from a run's parts alone. A published share
 * snapshot carries exactly these parts (never the run's source), so
 * the shared view marks trades through this entry point.
 */
export function buildTradeMarkersFromParts(
  meta: PineRunResult["meta"],
  trades: PineRunResult["trades"],
  openPosition: PineRunResult["openPosition"],
  options?: TradeMarkerOptions,
): TradeMarker[] {
  if (meta?.kind !== "strategy") {
    return []
  }
  const bars = barLookup(options?.candles)
  const labels = scriptLabels(options?.drawings)
  const entryBar = entryBarResolver(options?.candles)
  const markers: TradeMarker[] = []
  for (const trade of trades) {
    const named = namesEntry(
      labels,
      entryBar(trade.entryBarIndex, trade.entryTimeMs),
      trade.direction,
    )
    markers.push(entryMarker(trade, named, bars))
    markers.push(exitMarker(trade, bars))
  }
  const open = openPosition
  if (open?.entryTimeMs !== undefined) {
    const long = open.size > 0
    const named = namesEntry(labels, entryBar(undefined, open.entryTimeMs), long ? "long" : "short")
    const placement = long ? "below" : "above"
    markers.push({
      timeMs: open.entryTimeMs,
      anchorPrice: bars.extremeAt(
        undefined,
        open.entryTimeMs,
        placement,
        open.entryPrice ?? open.avgPrice,
      ),
      placement,
      shape: long ? "arrowUp" : "arrowDown",
      color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
      text: named ? "" : i18n.global.t("results.markers.open"),
    })
  }
  return markers
}
