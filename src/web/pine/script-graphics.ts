// Anchors convert to pixels at draw time, never earlier: the price and
// time scales move under the drawings. buildGraphicsItems stays pure so
// it is testable without a chart.

import { z } from "zod"

import { type PineCandle } from "../../shared/pine-candle.js"
import { type PineDrawingView } from "../../shared/pine-drawing-view.js"
import { type PineFillView } from "../../shared/pine-fill-view.js"
import { type PineSeriesView } from "../../shared/pine-series-view.js"
import { readableTextOn } from "./label-contrast.js"

const polylinePointsSchema = z.array(z.unknown())
const polylinePointSchema = z.record(z.string(), z.unknown())

export type GraphicsItem =
  | {
      readonly kind: "line"
      readonly time1: number
      readonly price1: number
      readonly time2: number
      readonly price2: number
      readonly color: string
      readonly width: number
      readonly dashed: boolean
      readonly extendRight: boolean
    }
  | {
      readonly kind: "label"
      readonly time: number
      readonly price: number
      readonly text: string
      readonly color: string
      readonly textColor: string
      readonly style: string
      readonly sizePx: number
    }
  | {
      readonly kind: "box"
      readonly time1: number
      readonly price1: number
      readonly time2: number
      readonly price2: number
      readonly background: string
      readonly border: string
      readonly extendLeft: boolean
      readonly extendRight: boolean
    }
  | { readonly kind: "band"; readonly time: number; readonly color: string }
  | {
      readonly kind: "fill"
      readonly time: number
      readonly price1: number
      readonly price2: number
      readonly color: string
    }
  | {
      // A plotshape/trade marker's text, drawn as a small tag at its
      // bar instead of riding the chart library's marker layer: the
      // library sizes marker text from the layout font and gives it
      // no box, so a strategy's Buy/Sell/Open texts scattered across
      // the pane at full size. The tag is the Pine size the script
      // asked for, in the marker's own colours.
      readonly kind: "markerLabel"
      readonly time: number
      /** Anchor price; absent for the pane-edge placements. */
      readonly price?: number
      readonly placement: "above" | "below" | "at" | "top" | "bottom"
      /** Distance from the anchor to the tag's near edge; 4px when absent. */
      readonly gapPx?: number
      readonly text: string
      readonly color: string
      readonly textColor: string
      readonly sizePx: number
    }
  | {
      // A strategy fill's glyph, anchored to a price of its own (its
      // bar's extreme) rather than to the whole bar: the chart
      // library's marker layer can only sit above or below a whole
      // bar, so trade glyphs ride this primitive, where the anchor
      // is exact.
      readonly kind: "tradeGlyph"
      readonly time: number
      readonly price: number
      readonly placement: "above" | "below"
      readonly shape: "arrowUp" | "arrowDown" | "circle"
      readonly color: string
    }
  | {
      // A strategy fill drawn as one marker: the glyph (arrow or
      // circle) anchored to its own bar's extreme -- entries floating
      // outside the bar on the trade's side (below its low for a
      // long, above its high for a short), exits on the opposite
      // side -- with its text tag riding past the glyph on the same
      // side. The glyph is exempt from placement and sits exactly at
      // its anchor; only the tag is placed, stepping outward from
      // beside the glyph until it finds a free slot, so a fill never
      // loses its name to density; the tag's box never reaches into
      // the price axis: its left edge is clamped to the plot area.
      readonly kind: "tradeMarker"
      readonly time: number
      /** The fill bar's extreme the glyph anchors to. */
      readonly price: number
      readonly placement: "above" | "below"
      readonly shape: "arrowUp" | "arrowDown" | "circle"
      readonly color: string
      /** The tag text; empty draws the glyph alone. */
      readonly text: string
      readonly textColor: string
      readonly sizePx: number
      /**
       * The marker belongs to the trade the user last jumped to:
       * it places before the surrounding markers and paints after
       * them, so the jump's landing point always carries its tag.
       */
      readonly priority?: boolean
    }

const DEFAULT_COLOR = "#787b86"
const LABEL_SIZE_PX: Readonly<Record<string, number>> = {
  tiny: 8,
  small: 9,
  normal: 10,
  large: 12,
  huge: 14,
}

/** The px a Pine size name stands for, for labels and marker tags alike. */
export function pineTextSizePx(size: string | undefined): number {
  return LABEL_SIZE_PX[size ?? "normal"] ?? 10
}

/**
 * The top of a Pine drawing label's box, or null when the label must
 * not paint at all. A script label is locked to its anchor:
 * TradingView runs no de-collision pass over script labels, so the
 * box sits at the anchor's own position and overlapping labels paint
 * over each other in creation order. An anchor outside the visible
 * price range culls the label — the price scale extrapolates a
 * coordinate for it beyond the pane, and clamping that back inside
 * dragged off-range labels onto the pane's edge (the "Break Sup"
 * ghost under the legend). Only an anchor just inside the range
 * keeps the near-edge clamp, so a label whose box would spill a few
 * px past the edge still reads whole.
 */
export function labelTopAtAnchor(
  anchorY: number,
  offsetY: number,
  boxHeight: number,
  mediaHeight: number,
): number | null {
  if (anchorY < 0 || anchorY > mediaHeight) {
    return null
  }
  return Math.min(
    Math.max(anchorY + offsetY - boxHeight / 2, 0),
    Math.max(mediaHeight - boxHeight, 0),
  )
}

// Trade glyph geometry: the glyph floats this far off its anchor, and
// a tag on the same side starts past TRADE_GLYPH_CLEARANCE_PX so the
// two never paint over each other.
export const GLYPH_GAP_PX = 3
export const GLYPH_HEIGHT_PX = 9
export const GLYPH_WIDTH_PX = 9
export const GLYPH_CIRCLE_RADIUS_PX = 3.5
export const TAG_GAP_PX = 2
export const TRADE_GLYPH_CLEARANCE_PX = GLYPH_GAP_PX + GLYPH_HEIGHT_PX + 2

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

/** Resolve a drawing x coordinate (bar index or epoch ms) to epoch seconds. */
function xToSeconds(
  x: number,
  xloc: string | undefined,
  candles: readonly PineCandle[],
): number | undefined {
  if (xloc === "bar_time") {
    return x / 1000
  }
  const candle = candles[x]
  return candle ? candle.time / 1000 : undefined
}

function seriesValueAt(series: PineSeriesView, index: number): number | undefined {
  const point = series.data[index]
  if (point && "value" in point && typeof point.value === "number") {
    return point.value
  }
  return undefined
}

export interface GraphicsBuild {
  readonly items: readonly GraphicsItem[]
  /** Drawing kinds this renderer does not draw (tables, linefills). */
  readonly unrenderedKinds: readonly string[]
}

/**
 * Project engine output into render items. Fills resolve their two series
 * by title or id; bgcolor series become full-height bands.
 */
export function buildGraphicsItems(
  drawings: readonly PineDrawingView[],
  fills: readonly PineFillView[],
  series: readonly PineSeriesView[],
  candles: readonly PineCandle[],
): GraphicsBuild {
  const items: GraphicsItem[] = []
  const unrendered = new Set<string>()

  for (const drawing of drawings) {
    const props = drawing.props
    const xloc = asString(props["xloc"])
    if (drawing.kind === "line") {
      const x1 = asNumber(props["x1"])
      const y1 = asNumber(props["y1"])
      const x2 = asNumber(props["x2"])
      const y2 = asNumber(props["y2"])
      const t1 = x1 !== undefined ? xToSeconds(x1, xloc, candles) : undefined
      const t2 = x2 !== undefined ? xToSeconds(x2, xloc, candles) : undefined
      if (t1 !== undefined && t2 !== undefined && y1 !== undefined && y2 !== undefined) {
        const style = asString(props["style"]) ?? "solid"
        const extend = asString(props["extend"]) ?? "none"
        items.push({
          kind: "line",
          time1: t1,
          price1: y1,
          time2: t2,
          price2: y2,
          color: asString(props["color"]) ?? DEFAULT_COLOR,
          width: asNumber(props["width"]) ?? 1,
          dashed: style.includes("dashed") || style.includes("dotted"),
          extendRight: extend === "right" || extend === "both",
        })
      }
    } else if (drawing.kind === "label") {
      const x = asNumber(props["x"])
      const y = asNumber(props["y"])
      const time = x !== undefined ? xToSeconds(x, xloc, candles) : undefined
      if (time !== undefined && y !== undefined) {
        const color = asString(props["color"]) ?? DEFAULT_COLOR
        items.push({
          kind: "label",
          time,
          price: y,
          text: (asString(props["text"]) ?? "").slice(0, 48),
          color,
          textColor: asString(props["textcolor"]) ?? readableTextOn(color),
          style: asString(props["style"]) ?? "label_down",
          sizePx: pineTextSizePx(asString(props["size"])),
        })
      }
    } else if (drawing.kind === "box") {
      const x1 = asNumber(props["x1"]) ?? asNumber(props["left"])
      const y1 = asNumber(props["y1"]) ?? asNumber(props["top"])
      const x2 = asNumber(props["x2"]) ?? asNumber(props["right"])
      const y2 = asNumber(props["y2"]) ?? asNumber(props["bottom"])
      const extend = asString(props["extend"]) ?? "none"
      const extendLeft = extend === "left" || extend === "both"
      const extendRight = extend === "right" || extend === "both"
      let t1 = x1 !== undefined ? xToSeconds(x1, xloc, candles) : undefined
      let t2 = x2 !== undefined ? xToSeconds(x2, xloc, candles) : undefined
      // An extended side's anchor may sit outside the loaded bars —
      // channel boxes anchor their right edge one bar past the last
      // bar — where no candle time exists. Clamp that side to the
      // edge bar; the renderer extends from there to the plot edge.
      if (t1 === undefined && extendLeft && candles.length > 0) {
        t1 = (candles[0] as PineCandle).time / 1000
      }
      if (t2 === undefined && extendRight && candles.length > 0) {
        t2 = (candles[candles.length - 1] as PineCandle).time / 1000
      }
      if (t1 !== undefined && t2 !== undefined && y1 !== undefined && y2 !== undefined) {
        items.push({
          kind: "box",
          time1: t1,
          price1: y1,
          time2: t2,
          price2: y2,
          background: asString(props["bgcolor"]) ?? asString(props["color"]) ?? DEFAULT_COLOR,
          border: asString(props["border_color"]) ?? DEFAULT_COLOR,
          extendLeft,
          extendRight,
        })
      }
    } else if (drawing.kind === "polyline") {
      const parsedPoints = polylinePointsSchema.safeParse(props["points"])
      const points = parsedPoints.success ? parsedPoints.data : []
      const color = asString(props["color"]) ?? DEFAULT_COLOR
      const width = asNumber(props["width"]) ?? 1
      let prev: { time: number; price: number } | undefined
      for (const raw of points) {
        const parsedPoint = polylinePointSchema.safeParse(raw)
        if (!parsedPoint.success) {
          continue
        }
        const point = parsedPoint.data
        const x = asNumber(point["x"])
        const y = asNumber(point["y"])
        const time =
          x !== undefined ? xToSeconds(x, asString(point["xloc"]) ?? xloc, candles) : undefined
        if (time === undefined || y === undefined) {
          continue
        }
        if (prev) {
          items.push({
            kind: "line",
            time1: prev.time,
            price1: prev.price,
            time2: time,
            price2: y,
            color,
            width,
            dashed: false,
            extendRight: false,
          })
        }
        prev = { time, price: y }
      }
    } else {
      unrendered.add(drawing.kind)
    }
  }

  const byKey = new Map<string, PineSeriesView>()
  for (const entry of series) {
    byKey.set(entry.id, entry)
    byKey.set(entry.title, entry)
  }
  for (const fill of fills) {
    const first = byKey.get(fill.plotId1)
    const second = byKey.get(fill.plotId2)
    if (!first || !second) {
      continue
    }
    const count = Math.min(first.data.length, second.data.length, candles.length)
    for (let index = 0; index < count; index += 1) {
      const price1 = seriesValueAt(first, index)
      const price2 = seriesValueAt(second, index)
      const candle = candles[index]
      if (price1 === undefined || price2 === undefined || !candle) {
        continue
      }
      const color = fill.colors?.[index] ?? fill.color
      if (color) {
        items.push({ kind: "fill", time: candle.time / 1000, price1, price2, color })
      }
    }
  }

  for (const entry of series) {
    if (entry.type !== "bgcolor") {
      continue
    }
    for (let index = 0; index < entry.data.length; index += 1) {
      const point = entry.data[index]
      const candle = candles[index]
      if (point && "color" in point && candle) {
        items.push({ kind: "band", time: candle.time / 1000, color: point.color })
      }
    }
  }

  return { items, unrenderedKinds: [...unrendered] }
}

export interface GraphicsStore {
  items: readonly GraphicsItem[]
  /** Bar open times in epoch seconds, for the fill/band stroke pitch. */
  barTimesSec: readonly number[]
}
