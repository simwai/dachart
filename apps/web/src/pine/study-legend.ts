import type { PinePoint } from "@dachart/shared/pine.js"
import { type PineRunResult } from "@dachart/shared/pine-run-result.js"
import { type PineSeriesView } from "@dachart/shared/pine-series-view.js"
import { formatNumber } from "../i18n"

/**
 * The first hard error a run reported, as the legend shows it. A run
 * that fails still applies — with empty series — so without this the
 * instance sits on the chart looking merely blank and every restore
 * fails the same silent way; the badge is the terminal state the
 * error lands in.
 */
export function firstStudyError(result: PineRunResult): string | undefined {
  return result.errors.find((error) => error.severity === "error")?.message
}

/** One plot value as a pane legend shows it: text in the plot's colour. */
export interface StudyLegendValue {
  readonly title: string
  readonly text: string
  readonly color?: string | undefined
}

function formatLegendValue(value: number): string {
  return formatNumber(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(value) < 10 ? 4 : 2,
  })
}

function pointValue(point: PinePoint): number | undefined {
  if (point === null) {
    return undefined
  }
  if ("value" in point) {
    return point.value
  }
  if ("close" in point) {
    return point.close
  }
  return undefined
}

function pointColor(point: PinePoint): string | undefined {
  return point !== null && "color" in point ? point.color : undefined
}

/**
 * The values a study's legend carries: the last plotted value of each
 * numeric plot, which is the same figure the price axis shows as the
 * series' last-value label. Marker, arrow and colour-only plots have
 * no number to lend the legend and are skipped.
 */
export function buildLegendValues(series: readonly PineSeriesView[]): readonly StudyLegendValue[] {
  const values: StudyLegendValue[] = []
  for (const entry of series) {
    if (entry.type !== "line" && entry.type !== "candle") {
      continue
    }
    for (let index = entry.data.length - 1; index >= 0; index -= 1) {
      const point = entry.data[index]
      if (point === undefined) {
        continue
      }
      const value = pointValue(point)
      if (value === undefined) {
        continue
      }
      values.push({
        title: entry.title,
        text: formatLegendValue(value),
        color: entry.color ?? pointColor(point),
      })
      break
    }
  }
  return values
}
