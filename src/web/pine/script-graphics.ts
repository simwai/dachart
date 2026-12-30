// Anchors convert to pixels at draw time, never earlier: the price and
// time scales move under the drawings. buildGraphicsItems stays pure so
// it is testable without a chart.
import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts"

import { z } from "zod"

import type {
  PineCandle,
  PineDrawingView,
  PineFillView,
  PineSeriesView,
} from "../../shared/pine.js"
import { FONT_FAMILY_BODY } from "../chart-theme"
import { readableTextOn } from "./label-contrast.js"
import { placeMarkerParts, placeTags, type MarkerParts, type TagBox } from "./tag-collision.js"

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
const GLYPH_GAP_PX = 3
const GLYPH_HEIGHT_PX = 9
const GLYPH_WIDTH_PX = 9
const GLYPH_CIRCLE_RADIUS_PX = 3.5
const TAG_GAP_PX = 2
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

interface PrimitiveOwner {
  readonly store: GraphicsStore
  chart: IChartApiBase<Time> | undefined
  series: ISeriesApi<"Candlestick"> | undefined
  requestUpdate: (() => void) | undefined
}

class GraphicsRenderer {
  private readonly _owner: PrimitiveOwner
  private readonly _layer: "bottom" | "top"

  constructor(owner: PrimitiveOwner, layer: "bottom" | "top") {
    this._owner = owner
    this._layer = layer
  }

  draw(target: {
    useMediaCoordinateSpace: (
      callback: (scope: {
        context: CanvasRenderingContext2D
        mediaSize: { width: number; height: number }
      }) => void,
    ) => void
  }): void {
    const { chart, series, store } = this._owner
    if (!chart || !series) {
      return
    }
    const timeScale = chart.timeScale()
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const toX = (time: number): number | null => timeScale.timeToCoordinate(time as Time)
      const toY = (price: number): number | null => series.priceToCoordinate(price)
      // The media space IS the plot area: the chart library sizes
      // each pane to the widget minus its price axes, so the pane's
      // own edges are the plot edges and the axis labels live on a
      // separate canvas past them. Subtracting an axis width here
      // shrinks the plot a second time, and the tag clamp then drags
      // a tag that far off its glyph whenever the glyph sits within
      // one axis width of the right edge -- the glyph paints at its
      // bar, the tag at the false edge (the 2026-12-30 phone
      // screenshot: both December "Short" tags clamped ~45px left of
      // their fills). Tag boxes clamp to the pane's edges instead.
      const plotLeft = 0
      const plotRight = mediaSize.width
      const clampTagLeft = (centerX: number, width: number): number =>
        Math.min(Math.max(centerX - width / 2, plotLeft), Math.max(plotRight - width, plotLeft))
      // Bar pitch (fill strokes and bands are one bar wide) from the
      // first two bar times; falls back to a thin stroke when unknown.
      let pitch = 3
      const [t0, t1] = store.barTimesSec
      if (t0 !== undefined && t1 !== undefined) {
        const x0 = toX(t0)
        const x1 = toX(t1)
        if (x0 !== null && x1 !== null && x1 > x0) {
          pitch = x1 - x0
        }
      }
      ctx.save()
      // Plotshape tags are collected during the pass and painted
      // after it, once placeTags has de-collided their boxes; Pine
      // drawing labels paint in place at their anchors instead, and
      // everything else paints in place too. Trade markers collect
      // the same way, but place under the locked-glyph rule: the
      // glyph is exempt from placement, only its tag is placed,
      // stepping outward until it finds a slot (placeMarkerParts).
      const tagJobs: { box: TagBox; paint: (top: number) => void }[] = []
      const markerJobs: {
        parts: MarkerParts
        paint: (glyphOffsetPx: number, tagOffsetPx: number, showTag: boolean) => void
      }[] = []
      for (const item of store.items) {
        if (this._layer === "bottom" && item.kind !== "band" && item.kind !== "fill") {
          continue
        }
        if (this._layer === "top" && (item.kind === "band" || item.kind === "fill")) {
          continue
        }
        if (item.kind === "band") {
          const x = toX(item.time)
          if (x === null || x < -50 || x > mediaSize.width + 50) {
            continue
          }
          ctx.fillStyle = item.color
          ctx.fillRect(x - pitch / 2, 0, Math.max(pitch, 1), mediaSize.height)
        } else if (item.kind === "fill") {
          const x = toX(item.time)
          const y1 = toY(item.price1)
          const y2 = toY(item.price2)
          if (x === null || y1 === null || y2 === null || x < -50 || x > mediaSize.width + 50) {
            continue
          }
          ctx.strokeStyle = item.color
          ctx.lineWidth = Math.max(pitch, 1)
          ctx.beginPath()
          ctx.moveTo(x, y1)
          ctx.lineTo(x, y2)
          ctx.stroke()
        } else if (item.kind === "line") {
          const x1 = toX(item.time1)
          const y1 = toY(item.price1)
          const x2 = toX(item.time2)
          const y2 = toY(item.price2)
          if (x1 === null || y1 === null || x2 === null || y2 === null) {
            continue
          }
          if (Math.max(x1, x2) < -50 || Math.min(x1, x2) > mediaSize.width + 50) {
            continue
          }
          ctx.strokeStyle = item.color
          ctx.lineWidth = item.width
          ctx.setLineDash(item.dashed ? [5, 4] : [])
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          if (item.extendRight && x2 !== x1) {
            const slope = (y2 - y1) / (x2 - x1)
            ctx.lineTo(mediaSize.width, y1 + slope * (mediaSize.width - x1))
          } else {
            ctx.lineTo(x2, y2)
          }
          ctx.stroke()
          ctx.setLineDash([])
        } else if (item.kind === "box") {
          const y1 = toY(item.price1)
          const y2 = toY(item.price2)
          if (y1 === null || y2 === null) {
            continue
          }
          const x1 = toX(item.time1)
          const x2 = toX(item.time2)
          // An extended box runs to the plot edge on that side. Its
          // anchor can sit outside the loaded range — a channel box
          // anchored on the last bar extends past it — where the time
          // scale has no coordinate; the edge stands in for it, and
          // for an anchor off-screen on the plain side too, since the
          // visible part of the box starts at the edge either way.
          const left = item.extendLeft
            ? plotLeft
            : x1 !== null && x2 !== null
              ? Math.min(x1, x2)
              : x1 === null && x2 !== null
                ? plotLeft
                : null
          const right = item.extendRight
            ? plotRight
            : x1 !== null && x2 !== null
              ? Math.max(x1, x2)
              : x2 === null && x1 !== null
                ? plotRight
                : null
          if (left === null || right === null) {
            continue
          }
          const top = Math.min(y1, y2)
          const height = Math.abs(y2 - y1)
          ctx.fillStyle = item.background
          ctx.fillRect(left, top, right - left, height)
          ctx.strokeStyle = item.border
          ctx.lineWidth = 1
          ctx.strokeRect(left, top, right - left, height)
        } else if (item.kind === "label") {
          if (item.text.length === 0) {
            continue
          }
          const x = toX(item.time)
          const y = toY(item.price)
          if (x === null || y === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
          const width = ctx.measureText(item.text).width + 8
          const height = item.sizePx + 6
          const offsetY = item.style.includes("up")
            ? height / 2 + 4
            : item.style.includes("down")
              ? -height / 2 - 4
              : 0
          // Locked to the anchor, painted in place like TradingView:
          // no de-collision step may fan clustered labels into a
          // detached column, and an anchor outside the visible price
          // range culls the label instead of clamping it into the
          // pane. Only the box's left edge slides into the plot area,
          // so the text never paints over the price axis.
          const top = labelTopAtAnchor(y, offsetY, height, mediaSize.height)
          if (top === null) {
            continue
          }
          const left = clampTagLeft(x, width)
          ctx.fillStyle = item.color
          ctx.beginPath()
          ctx.roundRect(left, top, width, height, 3)
          ctx.fill()
          ctx.fillStyle = item.textColor
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          ctx.fillText(item.text, left + width / 2, top + height / 2 + 0.5)
        } else if (item.kind === "markerLabel") {
          if (item.text.length === 0) {
            continue
          }
          const x = toX(item.time)
          if (x === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
          const width = ctx.measureText(item.text).width + 8
          const height = item.sizePx + 6
          let centerY: number
          if (item.placement === "top") {
            centerY = height / 2 + 2
          } else if (item.placement === "bottom") {
            centerY = mediaSize.height - height / 2 - 2
          } else {
            if (item.price === undefined) {
              continue
            }
            const y = toY(item.price)
            if (y === null) {
              continue
            }
            const gap = item.gapPx ?? 4
            centerY =
              item.placement === "above"
                ? y - height / 2 - gap
                : item.placement === "below"
                  ? y + height / 2 + gap
                  : y
          }
          const left = clampTagLeft(x, width)
          const top = Math.min(
            Math.max(centerY - height / 2, 0),
            Math.max(mediaSize.height - height, 0),
          )
          tagJobs.push({
            box: { left, top, width, height },
            paint: (placedTop: number) => {
              ctx.fillStyle = item.color
              ctx.beginPath()
              ctx.roundRect(left, placedTop, width, height, 3)
              ctx.fill()
              ctx.fillStyle = item.textColor
              ctx.textAlign = "center"
              ctx.textBaseline = "middle"
              ctx.fillText(item.text, left + width / 2, placedTop + height / 2 + 0.5)
            },
          })
        } else if (item.kind === "tradeGlyph") {
          const x = toX(item.time)
          const y = toY(item.price)
          if (x === null || y === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.fillStyle = item.color
          ctx.beginPath()
          if (item.shape === "circle") {
            const centerY =
              item.placement === "above"
                ? y - GLYPH_GAP_PX - GLYPH_CIRCLE_RADIUS_PX
                : y + GLYPH_GAP_PX + GLYPH_CIRCLE_RADIUS_PX
            ctx.arc(x, centerY, GLYPH_CIRCLE_RADIUS_PX, 0, Math.PI * 2)
          } else if (item.shape === "arrowUp") {
            // The tip points at the anchor, the body floats below it.
            const tipY = y + GLYPH_GAP_PX
            ctx.moveTo(x, tipY)
            ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
            ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
            ctx.closePath()
          } else {
            const tipY = y - GLYPH_GAP_PX
            ctx.moveTo(x, tipY)
            ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
            ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
            ctx.closePath()
          }
          ctx.fill()
        } else if (item.kind === "tradeMarker") {
          const x = toX(item.time)
          const anchorY = toY(item.price)
          if (x === null || anchorY === null || x < plotLeft - 40 || x > plotRight + 40) {
            continue
          }
          const below = item.placement === "below"
          // Glyph geometry, matching the tradeGlyph shapes: an
          // arrow's tip points at the anchor from its own side (an
          // up arrow floats below it, a down arrow above), a circle
          // floats just off the anchor on its placement side.
          let glyphTop: number
          let glyphHeight: number
          if (item.shape === "circle") {
            glyphHeight = GLYPH_CIRCLE_RADIUS_PX * 2
            glyphTop = below ? anchorY + GLYPH_GAP_PX : anchorY - GLYPH_GAP_PX - glyphHeight
          } else if (item.shape === "arrowUp") {
            glyphHeight = GLYPH_HEIGHT_PX
            glyphTop = anchorY + GLYPH_GAP_PX
          } else {
            glyphHeight = GLYPH_HEIGHT_PX
            glyphTop = anchorY - GLYPH_GAP_PX - glyphHeight
          }
          const glyphLeft = x - GLYPH_WIDTH_PX / 2
          // The tag rides past the glyph on the same side, centred on
          // the bar but clamped into the plot area.
          let tagLeft = 0
          let tagTop = 0
          let tagWidth = 0
          let tagHeight = 0
          const hasTag = item.text.length > 0
          if (hasTag) {
            ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
            tagWidth = ctx.measureText(item.text).width + 8
            tagHeight = item.sizePx + 6
            tagLeft = clampTagLeft(x, tagWidth)
            tagTop = below ? glyphTop + glyphHeight + TAG_GAP_PX : glyphTop - TAG_GAP_PX - tagHeight
          }
          // The marker as a whole (glyph plus tag) slides into the
          // pane when it would spill past the top or bottom edge, so
          // an edge bar's marker stays whole; placement then works
          // from the slid base boxes, glyph and tag separately.
          const rawTop = hasTag ? Math.min(glyphTop, tagTop) : glyphTop
          const rawBottom = hasTag
            ? Math.max(glyphTop + glyphHeight, tagTop + tagHeight)
            : glyphTop + glyphHeight
          const unitHeight = rawBottom - rawTop
          const unitTop = Math.min(Math.max(rawTop, 0), Math.max(mediaSize.height - unitHeight, 0))
          const clampShift = unitTop - rawTop
          const parts: MarkerParts = hasTag
            ? {
                glyph: {
                  left: glyphLeft,
                  top: glyphTop + clampShift,
                  width: GLYPH_WIDTH_PX,
                  height: glyphHeight,
                },
                tag: {
                  left: tagLeft,
                  top: tagTop + clampShift,
                  width: tagWidth,
                  height: tagHeight,
                },
                direction: below ? 1 : -1,
                ...(item.priority ? { priority: true } : {}),
              }
            : {
                glyph: {
                  left: glyphLeft,
                  top: glyphTop + clampShift,
                  width: GLYPH_WIDTH_PX,
                  height: glyphHeight,
                },
                direction: below ? 1 : -1,
                ...(item.priority ? { priority: true } : {}),
              }
          markerJobs.push({
            parts,
            paint: (glyphOffsetPx: number, tagOffsetPx: number, showTag: boolean) => {
              const dy = clampShift + glyphOffsetPx
              ctx.fillStyle = item.color
              ctx.beginPath()
              if (item.shape === "circle") {
                ctx.arc(
                  x,
                  glyphTop + dy + GLYPH_CIRCLE_RADIUS_PX,
                  GLYPH_CIRCLE_RADIUS_PX,
                  0,
                  Math.PI * 2,
                )
              } else if (item.shape === "arrowUp") {
                const tipY = glyphTop + dy
                ctx.moveTo(x, tipY)
                ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
                ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
                ctx.closePath()
              } else {
                const tipY = glyphTop + dy + GLYPH_HEIGHT_PX
                ctx.moveTo(x, tipY)
                ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
                ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
                ctx.closePath()
              }
              ctx.fill()
              if (showTag && hasTag) {
                const top = tagTop + clampShift + tagOffsetPx
                ctx.fillStyle = item.color
                ctx.beginPath()
                ctx.roundRect(tagLeft, top, tagWidth, tagHeight, 3)
                ctx.fill()
                ctx.fillStyle = item.textColor
                ctx.textAlign = "center"
                ctx.textBaseline = "middle"
                ctx.fillText(item.text, tagLeft + tagWidth / 2, top + tagHeight / 2 + 0.5)
              }
            },
          })
        }
      }
      // Trade markers place first among the collected jobs: their
      // placed glyph and tag boxes become obstacles for the tag pass.
      // Pine labels already painted in place during the pass, so a
      // marker at the same spot paints over the label, never under
      // it.
      let markerBoxes: TagBox[] = []
      if (markerJobs.length > 0) {
        const placements = placeMarkerParts(
          markerJobs.map((job) => job.parts),
          mediaSize.height,
        )
        markerBoxes = markerJobs.flatMap((job, index) => {
          const placement = placements[index]
          if (!placement) {
            return []
          }
          const boxes: TagBox[] = [
            { ...job.parts.glyph, top: job.parts.glyph.top + placement.glyphOffsetPx },
          ]
          if (job.parts.tag && placement.tagVisible) {
            boxes.push({ ...job.parts.tag, top: job.parts.tag.top + placement.tagOffsetPx })
          }
          return boxes
        })
        // Priority jobs (the jumped-to trade) paint last, so a
        // neighbour's glyph cannot paint over the tag the jump
        // landed on; every other job keeps its input order.
        const paintOrder = markerJobs
          .map((job, index) => ({ job, index }))
          .sort(
            (a, b) => Number(a.job.parts.priority === true) - Number(b.job.parts.priority === true),
          )
        paintOrder.forEach(({ job, index }) => {
          const placement = placements[index]
          if (placement) {
            job.paint(placement.glyphOffsetPx, placement.tagOffsetPx, placement.tagVisible)
          }
        })
      }
      if (tagJobs.length > 0) {
        const placed = placeTags(
          tagJobs.map((job) => job.box),
          mediaSize.height,
          markerBoxes,
        )
        tagJobs.forEach((job, index) => {
          const placement = placed[index]
          if (placement?.visible) {
            job.paint(placement.top)
          }
        })
      }
      ctx.restore()
    })
  }
}

class GraphicsPaneView {
  private readonly _renderer: GraphicsRenderer
  private readonly _layer: "bottom" | "top"

  constructor(owner: PrimitiveOwner, layer: "bottom" | "top") {
    this._renderer = new GraphicsRenderer(owner, layer)
    this._layer = layer
  }

  zOrder(): "bottom" | "top" {
    return this._layer
  }

  renderer(): GraphicsRenderer {
    return this._renderer
  }
}

/**
 * One script-graphics primitive for one layer ("bottom": bands + fills,
 * under the candles; "top": lines, boxes, labels, over them).
 */
export class ScriptGraphicsPrimitive implements ISeriesPrimitive {
  private readonly _owner: PrimitiveOwner
  private readonly _layer: "bottom" | "top"
  private _paneView: GraphicsPaneView | undefined

  constructor(store: GraphicsStore, layer: "bottom" | "top") {
    this._owner = { store, chart: undefined, series: undefined, requestUpdate: undefined }
    this._layer = layer
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._owner.chart = param.chart
    this._owner.series = param.series as ISeriesApi<"Candlestick">
    this._owner.requestUpdate = param.requestUpdate
    this._paneView = new GraphicsPaneView(this._owner, this._layer)
  }

  detached(): void {
    this._owner.chart = undefined
    this._owner.series = undefined
    this._owner.requestUpdate = undefined
  }

  paneViews(): readonly GraphicsPaneView[] {
    return this._paneView ? [this._paneView] : []
  }

  updateAllViews(): void {
    // The renderer reads the store at draw time; nothing to precompute.
  }

  requestRedraw(): void {
    this._owner.requestUpdate?.()
  }
}
