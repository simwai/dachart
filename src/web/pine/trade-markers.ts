import type {
  PineCandle,
  PineDrawingView,
  PineRunResult,
  PineTradeView,
} from "../../shared/pine.js"
import { formatNumber, i18n } from "../i18n"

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
    return i18n.global.t(
      direction === "long" ? "results.markers.closeLong" : "results.markers.closeShort",
    )
  }
  const match = ENGINE_CLOSE_LABEL.exec(exitId.trim())
  const side = match?.[1]
  if (side === undefined) {
    return exitId
  }
  return i18n.global.t(
    side.toLowerCase() === "long" ? "results.markers.closeLong" : "results.markers.closeShort",
  )
}

function formatPnl(pnl: number): string {
  const magnitude = formatNumber(Math.abs(pnl), {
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

function entryMarker(trade: PineTradeView, showTag: boolean, anchors: AnchorLookup): TradeMarker {
  const long = trade.direction === "long"
  return {
    timeMs: trade.entryTimeMs,
    anchorPrice: anchors.at(trade.entryBarIndex, trade.entryTimeMs, trade.entryPrice),
    placement: long ? "below" : "above",
    shape: long ? "arrowUp" : "arrowDown",
    color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
    text: showTag ? (trade.entryId ?? i18n.global.t("results.markers.entry")) : "",
  }
}

// An exit shares its bar with the next entry on a reversing strategy,
// so it gets a shape entries never use, its own colour, and a label
// naming the close and the trade's result: that is what makes it read
// as an exit. Its side of the anchor is the opposite of its entry's:
// over the smoothed close for a long exit, under it for a short exit
// -- the Octopus template's placement. (Marker correction v2 coded
// the exits same-side as the entries, from a statement Simon has
// since retracted; his 2026-12-29 correction restores the opposite
// sides.) A same-bar neighbour on the exit's side -- the next entry
// of a reversal -- is the marker unit placer's problem: it stacks
// whole units outward, so a stacked entry and exit stay legible.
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
  /**
   * The run's own drawings. An entry the script already names with
   * its own label keeps the marker's arrow but not its tag, so the
   * entry carries one name, not two.
   */
  readonly drawings?: readonly PineDrawingView[]
}

/**
 * The markers for one applied run: entries and exits of every closed
 * trade, plus the open position's entry. Every glyph anchors to the
 * invisible smoothed close at its bar: entries sit on the trade's
 * side of it (an up arrow under it for a long entry, a down arrow
 * over it for a short entry) and exits on the opposite side (a circle
 * over it for the long exit, under it for the short exit) — the
 * marker style of Simon's Pine strategy template. Non-strategy runs
 * have no fills to mark. An entry the script names with its own label
 * keeps its arrow but not its tag: one entry, one name.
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
  const showLabels = options?.showLabels !== false
  const showExitLabels = options?.showExitLabels === true
  const anchors = anchorLookup(options?.candles)
  const labels = scriptLabels(options?.drawings)
  const entryBar = entryBarResolver(options?.candles)
  const markers: TradeMarker[] = []
  for (const trade of trades) {
    const named = namesEntry(
      labels,
      entryBar(trade.entryBarIndex, trade.entryTimeMs),
      trade.direction,
    )
    markers.push(entryMarker(trade, showLabels && !named, anchors))
    markers.push(exitMarker(trade, showExitLabels, anchors))
  }
  const open = openPosition
  if (open?.entryTimeMs !== undefined) {
    const long = open.size > 0
    const named = namesEntry(labels, entryBar(undefined, open.entryTimeMs), long ? "long" : "short")
    markers.push({
      timeMs: open.entryTimeMs,
      anchorPrice: anchors.at(undefined, open.entryTimeMs, open.entryPrice ?? open.avgPrice),
      placement: long ? "below" : "above",
      shape: long ? "arrowUp" : "arrowDown",
      color: long ? LONG_ENTRY_COLOR : SHORT_ENTRY_COLOR,
      text: showLabels && !named ? i18n.global.t("results.markers.open") : "",
    })
  }
  return markers
}
