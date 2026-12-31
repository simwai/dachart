// A run is a discrete event, so the manager drops and recreates its series
// instead of diffing them.
//
// `plot(style=circles/cross)` renders as a thin line: Lightweight Charts
// has no per-point glyph plot. The values are exact; only the glyph differs.
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts"

import { type PineCandle } from "@dachart/shared/pine-candle.js"

import { type PineSeriesView } from "@dachart/shared/pine-series-view.js"
import { type ValuePoint } from "./value-point.js"

const FALLBACK_COLORS: readonly string[] = [
  "#9a8ac6",
  "#5ca89d",
  "#c58b93",
  "#8fa3c7",
  "#b5a642",
  "#7f9fb0",
]

export function seriesColor(view: PineSeriesView, index: number): string {
  const color = view.color
  if (color && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(color)) {
    return color
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? "#9a8ac6"
}

export function barTimeSec(candles: readonly PineCandle[], index: number): number | undefined {
  const candle = candles[index]
  if (candle) {
    return candle.time / 1000
  }
  const last = candles[candles.length - 1]
  const prev = candles[candles.length - 2]
  if (!last || !prev) {
    return undefined
  }
  const spacing = (last.time - prev.time) / 1000
  return last.time / 1000 + (index - (candles.length - 1)) * spacing
}

// Lightweight Charts joins the points of one series into a single polyline
// and interpolates across whitespace points instead of breaking the line,
// so a break-style plot (linebr / steplinebr) would draw one continuous line
// through flat periods and stretch the price scale to stale levels.
// Splitting the points into their contiguous valued runs and feeding each
// run as its own series keeps the line inside the bars that carry a value.
export function splitValueSegments<T extends { readonly value?: number }>(
  points: readonly T[],
): T[][] {
  const segments: T[][] = []
  let current: T[] = []
  for (const point of points) {
    if (point.value === undefined) {
      if (current.length > 0) {
        segments.push(current)
        current = []
      }
      continue
    }
    current.push(point)
  }
  if (current.length > 0) {
    segments.push(current)
  }
  return segments
}
