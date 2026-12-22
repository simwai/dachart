// Plot-series rendering: turns the engine's render model (PineSeriesView)
// into Lightweight Charts series on a chart the caller owns. Used by the
// main candle chart (overlay series) and the sub-pane chart (indicator
// series) alike. Rebuild-on-change: a run is a discrete event, so the
// manager drops and recreates its series instead of diffing them.
//
// Style notes: `plot(style=circles/cross)` renders as a thin line -- LWC
// has no per-point glyph plot; the VALUES are exact, only the glyph
// differs. `barcolor` is reported back as per-bar colour overrides for
// the host to merge into its candle data.

import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";

import type { PineCandle, PinePoint, PineSeriesView } from "../../shared/pine.js";

/** Fallback colours when a script sets none (muted, per the SPEC palette). */
const FALLBACK_COLORS: readonly string[] = [
  "#9a8ac6",
  "#5ca89d",
  "#c58b93",
  "#8fa3c7",
  "#b5a642",
  "#7f9fb0",
];

export function seriesColor(view: PineSeriesView, index: number): string {
  const color = view.color;
  if (color && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(color)) {
    return color;
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? "#9a8ac6";
}

function barTimeSec(candles: readonly PineCandle[], index: number): number | undefined {
  const candle = candles[index];
  if (candle) {
    return candle.time / 1000;
  }
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  if (!last || !prev) {
    return undefined;
  }
  const spacing = (last.time - prev.time) / 1000;
  return last.time / 1000 + (index - (candles.length - 1)) * spacing;
}

function lineStyleOf(view: PineSeriesView): LineStyle {
  if (view.style === "dashed") {
    return LineStyle.Dashed;
  }
  if (view.style === "dotted") {
    return LineStyle.Dotted;
  }
  return LineStyle.Solid;
}

function markerShape(style: string | undefined): SeriesMarker<Time>["shape"] {
  switch (style) {
    case "triangleup":
    case "arrowup":
      return "arrowUp";
    case "triangledown":
    case "arrowdown":
      return "arrowDown";
    case "square":
    case "diamond":
    case "label":
      return "square";
    default:
      return "circle";
  }
}

function markerPosition(location: string | undefined): "aboveBar" | "belowBar" | "inBar" {
  switch (location) {
    case "abovebar":
    case "top":
      return "aboveBar";
    case "belowbar":
    case "bottom":
      return "belowBar";
    default:
      return "inBar";
  }
}

interface ValuePoint {
  readonly time: UTCTimestamp;
  readonly value?: number;
  readonly color?: string;
  readonly ohlc?: { open: number; high: number; low: number; close: number };
}

function toValuePoints(view: PineSeriesView, candles: readonly PineCandle[]): ValuePoint[] {
  const points: ValuePoint[] = [];
  for (let index = 0; index < view.data.length; index += 1) {
    const time = barTimeSec(candles, index);
    if (time === undefined) {
      continue;
    }
    const point: PinePoint = view.data[index] ?? null;
    const stamp = time as UTCTimestamp;
    if (point === null) {
      points.push({ time: stamp });
    } else if ("value" in point) {
      points.push(
        point.color !== undefined
          ? { time: stamp, value: point.value, color: point.color }
          : { time: stamp, value: point.value },
      );
    } else if ("open" in point) {
      points.push({
        time: stamp,
        ohlc: { open: point.open, high: point.high, low: point.low, close: point.close },
        ...(point.color !== undefined ? { color: point.color } : {}),
      });
    }
    // Colour-only points belong to bgcolor/barcolor series, handled elsewhere.
  }
  return points;
}

export class PlotSeriesManager {
  private readonly _chart: IChartApi;
  private readonly _hostSeries: () => ISeriesApi<"Candlestick"> | undefined;
  private _series: ISeriesApi<"Line" | "Histogram" | "Candlestick">[] = [];
  private _markers: ISeriesMarkersPluginApi<Time> | undefined;
  private _anchorSeries: ISeriesApi<"Line"> | undefined;

  /**
   * @param hostSeries the pane's price series, for marker attachment;
   *   sub-pane charts pass undefined and markers anchor to an invisible
   *   line built from the marker values themselves.
   */
  constructor(chart: IChartApi, hostSeries: () => ISeriesApi<"Candlestick"> | undefined) {
    this._chart = chart;
    this._hostSeries = hostSeries;
  }

  /**
   * Replace all rendered series with the given views (one pane's worth).
   * Returns per-bar colour overrides from `barcolor` series, keyed by
   * bar time in epoch seconds.
   */
  setSeries(
    views: readonly PineSeriesView[],
    candles: readonly PineCandle[],
  ): ReadonlyMap<number, string> {
    this._clear();
    const barColors = new Map<number, string>();
    const markers: SeriesMarker<Time>[] = [];
    let fallbackIndex = 0;

    for (const view of views) {
      if (view.type === "bgcolor") {
        continue; // Bands are drawn by the graphics primitive.
      }
      if (view.type === "barcolor") {
        for (let index = 0; index < view.data.length; index += 1) {
          const point = view.data[index];
          const time = barTimeSec(candles, index);
          if (point && "color" in point && time !== undefined) {
            barColors.set(time, point.color);
          }
        }
        continue;
      }
      if (view.type === "marker" || view.type === "arrow") {
        for (let index = 0; index < view.data.length; index += 1) {
          const point = view.data[index];
          const time = barTimeSec(candles, index);
          if (!point || time === undefined) {
            continue;
          }
          if (view.type === "arrow") {
            if (!("value" in point) || point.value === 0) {
              continue;
            }
            markers.push({
              time: time as UTCTimestamp,
              position: point.value > 0 ? "belowBar" : "aboveBar",
              shape: point.value > 0 ? "arrowUp" : "arrowDown",
              color: ("color" in point && point.color) || seriesColor(view, fallbackIndex),
              ...(view.text !== undefined ? { text: view.text } : {}),
            });
          } else {
            markers.push({
              time: time as UTCTimestamp,
              position: markerPosition(view.location),
              shape: markerShape(view.style),
              color: ("color" in point && point.color) || seriesColor(view, fallbackIndex),
              ...(view.text !== undefined ? { text: view.text } : {}),
            });
          }
        }
        continue;
      }

      const color = seriesColor(view, fallbackIndex);
      fallbackIndex += 1;
      const points = toValuePoints(view, candles);
      if (view.type === "candle") {
        const api = this._chart.addSeries(CandlestickSeries, {
          upColor: color,
          downColor: color,
          wickUpColor: color,
          wickDownColor: color,
          borderVisible: false,
          priceLineVisible: false,
          lastValueVisible: true,
        });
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
        );
        this._series.push(api);
      } else if (view.style === "columns" || view.style === "histogram") {
        const api = this._chart.addSeries(HistogramSeries, {
          color,
          priceLineVisible: false,
          lastValueVisible: true,
        });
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
        );
        this._series.push(api);
      } else {
        const api = this._chart.addSeries(LineSeries, {
          color,
          lineWidth: Math.min(Math.max(view.linewidth ?? 1, 1), 4) as 1 | 2 | 3 | 4,
          lineStyle: lineStyleOf(view),
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
        });
        api.setData(
          points.map((point) =>
            point.value === undefined
              ? { time: point.time }
              : { time: point.time, value: point.value },
          ),
        );
        this._series.push(api);
      }
    }

    if (markers.length > 0) {
      markers.sort((a, b) => (a.time as number) - (b.time as number));
      const host = this._hostSeries();
      if (host) {
        this._markers = createSeriesMarkers(host, markers);
      } else {
        const anchor = this._chart.addSeries(LineSeries, {
          color: "transparent",
          lineVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        anchor.setData(markers.map((marker) => ({ time: marker.time as UTCTimestamp, value: 0 })));
        this._anchorSeries = anchor;
        this._markers = createSeriesMarkers(anchor, markers);
      }
    }
    return barColors;
  }

  /**
   * The first series this manager created (or its marker anchor), for
   * hosting primitives: its price scale is the pane's scale, which is
   * what drawing coordinates must convert through. Undefined when the
   * last setSeries call produced nothing drawable.
   */
  firstRenderSeries(): ISeriesApi<"Line" | "Histogram" | "Candlestick"> | undefined {
    return this._series[0] ?? this._anchorSeries;
  }

  dispose(): void {
    this._clear();
  }

  private _clear(): void {
    if (this._markers) {
      this._markers.detach();
      this._markers = undefined;
    }
    for (const api of this._series) {
      this._chart.removeSeries(api);
    }
    this._series = [];
    if (this._anchorSeries) {
      this._chart.removeSeries(this._anchorSeries);
      this._anchorSeries = undefined;
    }
  }
}
