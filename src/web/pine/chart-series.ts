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

import type { PinePoint } from "../../shared/pine.js"
import { type PineCandle } from "../../shared/pine-candle.js"
import { type PineSeriesView } from "../../shared/pine-series-view.js"
import type { AxisChipDatum } from "./axis-chips.js"
import { readableTextOn } from "./label-contrast.js"
import { pineTextSizePx, type GraphicsItem } from "./script-graphics.js"
import type { SeriesScaleAssignment } from "./series-scale.js"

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

function barTimeSec(candles: readonly PineCandle[], index: number): number | undefined {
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

function lineStyleOf(view: PineSeriesView): LineStyle {
  if (view.style === "dashed") {
    return LineStyle.Dashed
  }
  if (view.style === "dotted") {
    return LineStyle.Dotted
  }
  return LineStyle.Solid
}

function markerShape(style: string | undefined): SeriesMarker<Time>["shape"] {
  switch (style) {
    case "triangleup":
    case "arrowup":
      return "arrowUp"
    case "triangledown":
    case "arrowdown":
      return "arrowDown"
    case "square":
    case "diamond":
    case "label":
      return "square"
    default:
      return "circle"
  }
}

function markerPosition(location: string | undefined): "aboveBar" | "belowBar" | "inBar" {
  switch (location) {
    case "abovebar":
    case "top":
      return "aboveBar"
    case "belowbar":
    case "bottom":
      return "belowBar"
    default:
      return "inBar"
  }
}

/**
 * The tag item for one marker point: anchored the way the script
 * placed the shape -- above/below its bar at the bar's extreme, at
 * its own value for absolute placement, on the pane edge for
 * top/bottom.
 */
function markerLabelFor(
  view: PineSeriesView,
  point: NonNullable<PinePoint>,
  candle: PineCandle | undefined,
  time: number,
  color: string,
): GraphicsItem | undefined {
  const text = view.text
  if (text === undefined || text.length === 0) {
    return undefined
  }
  const base = {
    kind: "markerLabel",
    time,
    text,
    color,
    textColor: view.textColor ?? readableTextOn(color),
    sizePx: pineTextSizePx(view.size),
  } as const
  switch (view.location) {
    case "abovebar":
      return candle ? { ...base, price: candle.high, placement: "above" as const } : undefined
    case "belowbar":
      return candle ? { ...base, price: candle.low, placement: "below" as const } : undefined
    case "top":
      return { ...base, placement: "top" as const }
    case "bottom":
      return { ...base, placement: "bottom" as const }
    default:
      if ("value" in point) {
        return { ...base, price: point.value, placement: "at" as const }
      }
      return candle ? { ...base, price: candle.close, placement: "at" as const } : undefined
  }
}

interface ValuePoint {
  readonly time: UTCTimestamp
  readonly value?: number
  readonly color?: string
  readonly ohlc?: { open: number; high: number; low: number; close: number }
}

function toValuePoints(view: PineSeriesView, candles: readonly PineCandle[]): ValuePoint[] {
  const points: ValuePoint[] = []
  for (let index = 0; index < view.data.length; index += 1) {
    const time = barTimeSec(candles, index)
    if (time === undefined) {
      continue
    }
    const point: PinePoint = view.data[index] ?? null
    const stamp = time as UTCTimestamp
    if (point === null) {
      points.push({ time: stamp })
    } else if ("value" in point) {
      points.push(
        point.color !== undefined
          ? { time: stamp, value: point.value, color: point.color }
          : { time: stamp, value: point.value },
      )
    } else if ("open" in point) {
      points.push({
        time: stamp,
        ohlc: { open: point.open, high: point.high, low: point.low, close: point.close },
        ...(point.color !== undefined ? { color: point.color } : {}),
      })
    }
    // Colour-only points belong to bgcolor/barcolor series, handled elsewhere.
  }
  return points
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

/** What one setSeries pass produced, beyond the series themselves. */
export interface PlotSeriesResult {
  /** Per-bar colour overrides from `barcolor` series, keyed by bar time in epoch seconds. */
  readonly barColors: ReadonlyMap<number, string>
  /**
   * Marker texts as tag items for the graphics primitive. The chart
   * library's own marker text cannot be sized per script and carries
   * no box, so texts ride the primitive at the Pine size and colours
   * the script declared; the library keeps only the glyphs.
   */
  readonly markerLabels: readonly GraphicsItem[]
  /** The price scale ids the created series attach to. */
  readonly scaleIds: ReadonlySet<string>
  /**
   * Last values for the pane's custom axis chips, one per chip-
   * earning plot, in view order. Only a manager in customAxisChips
   * mode collects them; the native chips are off for its series, so
   * these data are the pane's only last-value labels.
   */
  readonly axisChips: readonly AxisChipDatum[]
}

const DEFAULT_ASSIGNMENT: SeriesScaleAssignment = {
  priceScaleId: "right",
  followsPaneSide: true,
  lastValueVisible: true,
  excludeFromAutoscale: false,
}

type SeriesApi = ISeriesApi<"Line" | "Histogram" | "Candlestick">

export class PlotSeriesManager {
  private readonly _chart: IChartApi
  private readonly _hostSeries: () => ISeriesApi<"Candlestick"> | undefined
  private readonly _customAxisChips: boolean
  private _series: SeriesApi[] = []
  private _assigned: { api: SeriesApi; assignment: SeriesScaleAssignment; scaleId: string }[] = []
  private _markers: ISeriesMarkersPluginApi<Time> | undefined
  private _anchorSeries: ISeriesApi<"Line"> | undefined

  /**
   * @param hostSeries the pane's price series, for marker attachment;
   *   sub-pane charts pass undefined and markers anchor to an invisible
   *   line built from the marker values themselves.
   * @param options.customAxisChips the sub-pane mode: the library's
   *   native last-value chips do no collision handling between
   *   series, so the pane's series are created without them and each
   *   chip-earning plot's last value is reported in the result for
   *   the de-collided custom chips (axis-chips.ts) instead.
   */
  constructor(
    chart: IChartApi,
    hostSeries: () => ISeriesApi<"Candlestick"> | undefined,
    options?: { readonly customAxisChips?: boolean },
  ) {
    this._chart = chart
    this._hostSeries = hostSeries
    this._customAxisChips = options?.customAxisChips === true
  }

  setSeries(
    views: readonly PineSeriesView[],
    candles: readonly PineCandle[],
    assignments?: ReadonlyMap<PineSeriesView, SeriesScaleAssignment>,
    candlesByView?: ReadonlyMap<PineSeriesView, readonly PineCandle[]>,
  ): PlotSeriesResult {
    this._clear()
    const barColors = new Map<number, string>()
    const markers: SeriesMarker<Time>[] = []
    const markerLabels: GraphicsItem[] = []
    const scaleIds = new Set<string>()
    const axisChips: AxisChipDatum[] = []
    let fallbackIndex = 0

    // Assignments key on the view object, not its id: series ids are
    // only unique inside one run, and a pane merges several studies'
    // runs into one series set.
    const assignmentOf = (view: PineSeriesView): SeriesScaleAssignment =>
      assignments?.get(view) ?? DEFAULT_ASSIGNMENT

    // Each view's points are bar indices into the candles its own run
    // computed on. Instances on one pane can hold different candle
    // arrays — one applied before a history backfill, one after — so
    // mapping every view through the first instance's array shifts
    // the later instances' plots and labels off their bars. The
    // caller passes each view's own array here; views without an
    // entry fall back to the shared array.
    const candlesOf = (view: PineSeriesView): readonly PineCandle[] =>
      candlesByView?.get(view) ?? candles

    const track = (api: SeriesApi, view: PineSeriesView): void => {
      const assignment = assignmentOf(view)
      this._series.push(api)
      this._assigned.push({ api, assignment, scaleId: assignment.priceScaleId })
      scaleIds.add(assignment.priceScaleId)
    }

    for (const view of views) {
      if (view.type === "bgcolor") {
        continue // Bands are drawn by the graphics primitive.
      }
      if (view.type === "barcolor") {
        const viewCandles = candlesOf(view)
        for (let index = 0; index < view.data.length; index += 1) {
          const point = view.data[index]
          const time = barTimeSec(viewCandles, index)
          if (point && "color" in point && time !== undefined) {
            barColors.set(time, point.color)
          }
        }
        continue
      }
      if (view.type === "marker" || view.type === "arrow") {
        const viewCandles = candlesOf(view)
        for (let index = 0; index < view.data.length; index += 1) {
          const point = view.data[index]
          const time = barTimeSec(viewCandles, index)
          if (!point || time === undefined) {
            continue
          }
          const color = ("color" in point && point.color) || seriesColor(view, fallbackIndex)
          if (view.type === "arrow") {
            if (!("value" in point) || point.value === 0) {
              continue
            }
            markers.push({
              time: time as UTCTimestamp,
              position: point.value > 0 ? "belowBar" : "aboveBar",
              shape: point.value > 0 ? "arrowUp" : "arrowDown",
              color,
            })
            if (view.text !== undefined && view.text.length > 0) {
              const candle = viewCandles[index]
              if (candle) {
                markerLabels.push({
                  kind: "markerLabel",
                  time,
                  price: point.value > 0 ? candle.low : candle.high,
                  placement: point.value > 0 ? "below" : "above",
                  text: view.text,
                  color,
                  textColor: view.textColor ?? readableTextOn(color),
                  sizePx: pineTextSizePx(view.size),
                })
              }
            }
          } else {
            // A label-style shape is the tag itself in TradingView:
            // the tag replaces the glyph, so no library marker is
            // created for it.
            const isLabelShape = (view.style ?? "").startsWith("label")
            if (!isLabelShape) {
              markers.push({
                time: time as UTCTimestamp,
                position: markerPosition(view.location),
                shape: markerShape(view.style),
                color,
              })
            }
            if (view.text !== undefined && view.text.length > 0) {
              const label = markerLabelFor(view, point, viewCandles[index], time, color)
              if (label) {
                markerLabels.push(label)
              }
            }
          }
        }
        continue
      }

      const color = seriesColor(view, fallbackIndex)
      fallbackIndex += 1
      const points = toValuePoints(view, candlesOf(view))
      const assignment = assignmentOf(view)
      // A series the assignment keeps out of the autoscale range
      // still draws at its true values; it only loses its say in
      // what the scale spans and its chip on the axis. In the
      // sub-pane's custom-chips mode the native chip is off even for
      // chip-earning plots: the de-collided custom chips in the
      // result are the pane's last-value labels instead.
      const scaleOptions = {
        priceScaleId: assignment.priceScaleId,
        lastValueVisible: assignment.lastValueVisible && !this._customAxisChips,
        ...(assignment.excludeFromAutoscale ? { autoscaleInfoProvider: () => null } : {}),
      }
      if (this._customAxisChips && assignment.lastValueVisible) {
        for (let index = points.length - 1; index >= 0; index -= 1) {
          const point = points[index]
          const lastValue = point?.value ?? point?.ohlc?.close
          if (lastValue !== undefined) {
            axisChips.push({ value: lastValue, color })
            break
          }
        }
      }
      if (view.type === "candle") {
        const api = this._chart.addSeries(CandlestickSeries, {
          upColor: color,
          downColor: color,
          wickUpColor: color,
          wickDownColor: color,
          borderVisible: false,
          priceLineVisible: false,
          ...scaleOptions,
        })
        api.setData(
          points
            .filter((point) => point.ohlc !== undefined)
            .map((point) => ({
              time: point.time,
              open: point.ohlc?.open ?? 0,
              high: point.ohlc?.high ?? 0,
              low: point.ohlc?.low ?? 0,
              close: point.ohlc?.close ?? 0,
              ...(point.color !== undefined ? { color: point.color } : {}),
            })),
        )
        track(api, view)
      } else if (view.style === "columns" || view.style === "histogram") {
        const api = this._chart.addSeries(HistogramSeries, {
          color,
          priceLineVisible: false,
          ...scaleOptions,
        })
        api.setData(
          points.map((point) =>
            point.value === undefined
              ? { time: point.time }
              : {
                  time: point.time,
                  value: point.value,
                  ...(point.color !== undefined ? { color: point.color } : {}),
                },
          ),
        )
        track(api, view)
      } else {
        const lineType =
          view.style === "stepline" || view.style === "steplinebr"
            ? LineType.WithSteps
            : LineType.Simple
        const breaksAtGaps =
          view.style === "linebr" || view.style === "steplinebr" || view.style === "areabr"
        const data = points.map((point) =>
          point.value === undefined
            ? { time: point.time }
            : { time: point.time, value: point.value },
        )
        const runs = breaksAtGaps ? splitValueSegments(data) : [data]
        for (const run of runs) {
          const api = this._chart.addSeries(LineSeries, {
            color,
            lineWidth: Math.min(Math.max(view.linewidth ?? 1, 1), 4) as 1 | 2 | 3 | 4,
            lineStyle: lineStyleOf(view),
            lineType,
            priceLineVisible: false,
            crosshairMarkerVisible: false,
            ...scaleOptions,
          })
          api.setData(run)
          track(api, view)
        }
      }
    }

    if (markers.length > 0) {
      markers.sort((a, b) => (a.time as number) - (b.time as number))
      const host = this._hostSeries()
      if (host) {
        this._markers = createSeriesMarkers(host, markers)
      } else {
        const anchor = this._chart.addSeries(LineSeries, {
          color: "transparent",
          lineVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        })
        anchor.setData(markers.map((marker) => ({ time: marker.time as UTCTimestamp, value: 0 })))
        this._anchorSeries = anchor
        this._markers = createSeriesMarkers(anchor, markers)
      }
    }
    return { barColors, markerLabels, scaleIds, axisChips }
  }

  /**
   * Move every series that belongs to the pane's price scale onto
   * the given side. Series on scales of their own (a sub-pane's
   * second cluster) stay where their assignment put them.
   */
  setPriceSide(side: "left" | "right"): void {
    for (const entry of this._assigned) {
      if (entry.assignment.followsPaneSide && entry.scaleId !== side) {
        entry.api.applyOptions({ priceScaleId: side })
        entry.scaleId = side
      }
    }
  }

  /**
   * The first series this manager created (or its marker anchor): its
   * price scale is the pane's scale, which is what drawing coordinates
   * must convert through, so primitives host on it.
   */
  firstRenderSeries(): ISeriesApi<"Line" | "Histogram" | "Candlestick"> | undefined {
    return this._series[0] ?? this._anchorSeries
  }

  dispose(): void {
    this._clear()
  }

  private _clear(): void {
    if (this._markers) {
      this._markers.detach()
      this._markers = undefined
    }
    for (const api of this._series) {
      this._chart.removeSeries(api)
    }
    this._series = []
    this._assigned = []
    if (this._anchorSeries) {
      this._chart.removeSeries(this._anchorSeries)
      this._anchorSeries = undefined
    }
  }
}
