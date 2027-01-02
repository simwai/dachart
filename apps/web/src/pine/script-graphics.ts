// Anchors convert to pixels at draw time, never earlier: the price and
// time scales move under the drawings. buildGraphicsItems stays pure so
// it is testable without a chart.

import { z } from 'zod'

import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'

import { type PineDrawingView } from '@dachart/shared/pine-drawing-view.interface.js'

import { type PineFillView } from '@dachart/shared/pine-fill-view.interface.js'

import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'

import { readableTextOn } from './label-contrast.js'

import { type GraphicsBuild } from './graphics-build.interface.js'

const polylinePointsSchema = z.array(z.unknown())

const polylinePointSchema = z.record(z.string(), z.unknown())

export type GraphicsItem =
  | {
      readonly kind: 'line'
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
      readonly kind: 'label'
      readonly time: number
      readonly price: number
      readonly text: string
      readonly color: string
      readonly textColor: string
      readonly style: string
      readonly sizePx: number
    }
  | {
      readonly kind: 'box'
      readonly time1: number
      readonly price1: number
      readonly time2: number
      readonly price2: number
      readonly background: string
      readonly border: string
      readonly borderWidth: number
      readonly borderStyle: string
      readonly extendLeft: boolean
      readonly extendRight: boolean
      /** The box's text; empty draws the bare box. */
      readonly text: string
      readonly textColor: string
      /** Absent means Pine's `auto`: the primitive fits the box. */
      readonly textSizePx?: number
      readonly textHAlign: string
      readonly textVAlign: string
      readonly textWrap: boolean
    }
  | {
      // The surface between two lines (a `linefill`) or inside a
      // closed polyline: a polygon through the given anchors in
      // order. Zone fills are a script class of their own — S/R
      // Zones' zones are linefills and nothing else — so the polygon
      // is a first-class item, not a by-product of the line pass.
      readonly kind: 'zoneFill'
      readonly points: readonly { readonly time: number; readonly price: number }[]
      readonly color: string
      readonly extendRight: boolean
    }
  | { readonly kind: 'band'; readonly time: number; readonly color: string }
  | {
      readonly kind: 'fill'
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
      readonly kind: 'markerLabel'
      readonly time: number
      /** Anchor price; absent for the pane-edge placements. */
      readonly price?: number
      readonly placement: 'above' | 'below' | 'at' | 'top' | 'bottom'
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
      readonly kind: 'tradeGlyph'
      readonly time: number
      readonly price: number
      readonly placement: 'above' | 'below'
      readonly shape: 'arrowUp' | 'arrowDown' | 'circle'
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
      readonly kind: 'tradeMarker'
      readonly time: number
      /** The fill bar's extreme the glyph anchors to. */
      readonly price: number
      readonly placement: 'above' | 'below'
      readonly shape: 'arrowUp' | 'arrowDown' | 'circle'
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

const DEFAULT_COLOR = '#787b86'

const LABEL_SIZE_PX: Readonly<Record<string, number>> = {
  tiny: 8,
  small: 9,
  normal: 10,
  large: 12,
  huge: 14,
}

/** The px a Pine size name stands for, for labels and marker tags alike. */
export function pineTextSizePx(size: string | undefined): number {
  return LABEL_SIZE_PX[size ?? 'normal'] ?? 10
}

// Label text keeps a generous cap: the 48-char cut this replaces
// truncated multi-line dashboard labels mid-word with no sign of the
// cut. Past the cap the text is shortened with an ellipsis, so the
// cut stays visible on the label itself.
const LABEL_TEXT_MAX = 1000

function capLabelText(text: string): string {
  return text.length > LABEL_TEXT_MAX ? `${text.slice(0, LABEL_TEXT_MAX)}…` : text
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
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Resolve a drawing x coordinate (bar index or epoch ms) to epoch seconds. */
function xToSeconds(
  x: number,
  xloc: string | undefined,
  candles: readonly PineCandle[],
): number | undefined {
  if (xloc === 'bar_time') {
    return x / 1000
  }
  const candle = candles[x]
  return candle ? candle.time / 1000 : undefined
}

function seriesValueAt(series: PineSeriesView, index: number): number | undefined {
  const point = series.data[index]
  if (point && 'value' in point && typeof point.value === 'number') {
    return point.value
  }
  return undefined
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

  // Line geometry by drawing id, resolved before the main pass: a
  // linefill names its two lines by id, and the fill can only be
  // built once both lines' anchors are known.
  interface LineGeometry {
    readonly time1: number
    readonly price1: number
    readonly time2: number
    readonly price2: number
    readonly extendRight: boolean
  }
  const lineGeometryById = new Map<string, LineGeometry>()
  for (const drawing of drawings) {
    if (drawing.kind !== 'line') {
      continue
    }
    const props = drawing.props
    const xloc = asString(props['xloc'])
    const x1 = asNumber(props['x1'])
    const y1 = asNumber(props['y1'])
    const x2 = asNumber(props['x2'])
    const y2 = asNumber(props['y2'])
    const t1 = x1 !== undefined ? xToSeconds(x1, xloc, candles) : undefined
    const t2 = x2 !== undefined ? xToSeconds(x2, xloc, candles) : undefined
    if (t1 !== undefined && t2 !== undefined && y1 !== undefined && y2 !== undefined) {
      const extend = asString(props['extend']) ?? 'none'
      lineGeometryById.set(String(drawing.id), {
        time1: t1,
        price1: y1,
        time2: t2,
        price2: y2,
        extendRight: extend === 'right' || extend === 'both',
      })
    }
  }

  for (const drawing of drawings) {
    const props = drawing.props
    const xloc = asString(props['xloc'])
    if (drawing.kind === 'line') {
      const geometry = lineGeometryById.get(String(drawing.id))
      if (geometry) {
        const style = asString(props['style']) ?? 'solid'
        items.push({
          kind: 'line',
          ...geometry,
          color: asString(props['color']) ?? DEFAULT_COLOR,
          width: asNumber(props['width']) ?? 1,
          dashed: style.includes('dashed') || style.includes('dotted'),
        })
      }
    } else if (drawing.kind === 'linefill') {
      // The fill is the surface between its two lines: the polygon
      // walks the first line forward and the second line back. A
      // fill whose lines are not in this drawing set (they fell off
      // the cap, the fill survived) cannot be resolved and is
      // reported with the unrendered kinds instead of dropped.
      const first = lineGeometryById.get(String(props['line1']))
      const second = lineGeometryById.get(String(props['line2']))
      if (first && second) {
        items.push({
          kind: 'zoneFill',
          points: [
            { time: first.time1, price: first.price1 },
            { time: first.time2, price: first.price2 },
            { time: second.time2, price: second.price2 },
            { time: second.time1, price: second.price1 },
          ],
          color: asString(props['color']) ?? DEFAULT_COLOR,
          extendRight: first.extendRight || second.extendRight,
        })
      } else {
        unrendered.add('linefill')
      }
    } else if (drawing.kind === 'label') {
      const x = asNumber(props['x'])
      const y = asNumber(props['y'])
      let time = x !== undefined ? xToSeconds(x, xloc, candles) : undefined
      // Zone scripts park their labels a few bars past the last bar
      // (S/R Zones: last index + 15), where no candle time exists.
      // The label belongs to its price, not to that future bar, so
      // the anchor clamps to the edge bar — the same stand-in the
      // box branch uses for an extended side's anchor.
      if (time === undefined && x !== undefined && xloc !== 'bar_time' && candles.length > 0) {
        const edge = x < 0 ? candles[0] : candles[candles.length - 1]
        time = edge ? edge.time / 1000 : undefined
      }
      if (time !== undefined && y !== undefined) {
        const color = asString(props['color']) ?? DEFAULT_COLOR
        items.push({
          kind: 'label',
          time,
          price: y,
          text: capLabelText(asString(props['text']) ?? ''),
          color,
          textColor: asString(props['textcolor']) ?? readableTextOn(color),
          style: asString(props['style']) ?? 'label_down',
          sizePx: pineTextSizePx(asString(props['size'])),
        })
      }
    } else if (drawing.kind === 'box') {
      const x1 = asNumber(props['x1']) ?? asNumber(props['left'])
      const y1 = asNumber(props['y1']) ?? asNumber(props['top'])
      const x2 = asNumber(props['x2']) ?? asNumber(props['right'])
      const y2 = asNumber(props['y2']) ?? asNumber(props['bottom'])
      const extend = asString(props['extend']) ?? 'none'
      const extendLeft = extend === 'left' || extend === 'both'
      const extendRight = extend === 'right' || extend === 'both'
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
        const textSize = asString(props['text_size'])
        items.push({
          kind: 'box',
          time1: t1,
          price1: y1,
          time2: t2,
          price2: y2,
          background: asString(props['bgcolor']) ?? asString(props['color']) ?? DEFAULT_COLOR,
          border: asString(props['border_color']) ?? DEFAULT_COLOR,
          borderWidth: asNumber(props['border_width']) ?? 1,
          borderStyle: asString(props['border_style']) ?? 'solid',
          extendLeft,
          extendRight,
          text: asString(props['text']) ?? '',
          textColor: asString(props['text_color']) ?? '#ffffff',
          ...(textSize !== undefined && textSize !== 'auto'
            ? { textSizePx: pineTextSizePx(textSize) }
            : {}),
          textHAlign: asString(props['text_halign']) ?? 'center',
          textVAlign: asString(props['text_valign']) ?? 'center',
          textWrap: asString(props['text_wrap']) === 'enabled',
        })
      }
    } else if (drawing.kind === 'polyline') {
      // The engine emits chart.point objects ({index, time, price})
      // and names the style props line_color / line_width; the old
      // projection read x/y + color/width, matched nothing, and
      // every polyline rendered zero segments.
      const parsedPoints = polylinePointsSchema.safeParse(props['points'])
      const points = parsedPoints.success ? parsedPoints.data : []
      const color = asString(props['line_color']) ?? DEFAULT_COLOR
      const width = asNumber(props['line_width']) ?? 1
      const style = asString(props['line_style']) ?? 'solid'
      const dashed = style.includes('dashed') || style.includes('dotted')
      const resolved: { time: number; price: number }[] = []
      for (const raw of points) {
        const parsedPoint = polylinePointSchema.safeParse(raw)
        if (!parsedPoint.success) {
          continue
        }
        const point = parsedPoint.data
        const price = asNumber(point['price'])
        const index = asNumber(point['index'])
        const epochMs = asNumber(point['time'])
        // The point's own anchor wins: an index anchors through the
        // polyline's xloc, a bare time is epoch ms already.
        const time =
          index !== undefined
            ? xToSeconds(index, xloc, candles)
            : epochMs !== undefined
              ? epochMs / 1000
              : undefined
        if (time === undefined || price === undefined) {
          continue
        }
        resolved.push({ time, price })
      }
      const closed = props['closed'] === true
      const firstPoint = resolved[0]
      const segments =
        closed && firstPoint !== undefined && resolved.length > 2
          ? [...resolved, firstPoint]
          : resolved
      for (let i = 1; i < segments.length; i += 1) {
        const prev = segments[i - 1] as { time: number; price: number }
        const next = segments[i] as { time: number; price: number }
        items.push({
          kind: 'line',
          time1: prev.time,
          price1: prev.price,
          time2: next.time,
          price2: next.price,
          color,
          width,
          dashed,
          extendRight: false,
        })
      }
      const fillColor = asString(props['fill_color'])
      if (closed && fillColor !== undefined && resolved.length > 2) {
        items.push({ kind: 'zoneFill', points: resolved, color: fillColor, extendRight: false })
      }
    } else if (drawing.kind === 'table') {
      // Tables render through their own surface (pine-tables), not
      // this primitive; they are not an unrendered kind.
      continue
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
        items.push({ kind: 'fill', time: candle.time / 1000, price1, price2, color })
      }
    }
  }

  for (const entry of series) {
    if (entry.type !== 'bgcolor') {
      continue
    }
    for (let index = 0; index < entry.data.length; index += 1) {
      const point = entry.data[index]
      const candle = candles[index]
      if (point && 'color' in point && candle) {
        items.push({ kind: 'band', time: candle.time / 1000, color: point.color })
      }
    }
  }

  return { items, unrenderedKinds: [...unrendered] }
}
