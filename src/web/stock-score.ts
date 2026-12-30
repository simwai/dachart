import { err, ok, type Result } from "super-result"

import type { StockScoreDimensionKey, StockScoreValueFormat } from "../shared/api-types.js"
import { type StockScoreCheckResult } from "../shared/stock-score-check-result.js"
import { type StockScoreDimensionResult } from "../shared/stock-score-dimension-result.js"
import { formatNumber } from "./i18n"

// Number formatting for the score block's printed checks. The engine
// ships raw values with a format tag; every string the panel prints
// next to a threshold comes from here, so a check reads the same in
// the aggregate tooltip as in its expanded line.
function percent(value: number, signed: boolean): string {
  const formatted = formatNumber(value, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  return signed && value > 0 ? `+${formatted}` : formatted
}

export function formatScoreValue(value: number, format: StockScoreValueFormat): string {
  switch (format) {
    case "percent":
      return percent(value, false)
    case "percentSigned":
      return percent(value, true)
    case "amount":
      return formatNumber(value, { notation: "compact", maximumFractionDigits: 2 })
    case "multiple":
    case "ratio":
    case "perShare":
      return formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
}

export interface FormattedCheckNumbers {
  readonly value: string
  readonly reference: string | undefined
}

export function formatCheckNumbers(check: StockScoreCheckResult): FormattedCheckNumbers {
  return {
    value: check.value === null ? "–" : formatScoreValue(check.value, check.format),
    reference:
      check.reference === null || check.referenceFormat === null
        ? undefined
        : formatScoreValue(check.reference, check.referenceFormat),
  }
}

/** The dimension's ratio bar fill, 0..1; undefined when nothing ran. */
export function dimensionFill(dimension: StockScoreDimensionResult): number | undefined {
  return dimension.run === 0 ? undefined : dimension.passed / dimension.run
}

export interface SnowflakePoint {
  readonly x: number
  readonly y: number
}

export interface SnowflakeAxis {
  readonly dimension: StockScoreDimensionResult
  readonly fill: number | undefined
  readonly outerPoint: SnowflakePoint
  readonly point: SnowflakePoint | undefined
  readonly labelPoint: SnowflakePoint
}

const SNOWFLAKE_CENTER: SnowflakePoint = { x: 120, y: 102 }
const SNOWFLAKE_RADIUS = 56
const SNOWFLAKE_AXIS_ORDER: readonly StockScoreDimensionKey[] = [
  "valuation",
  "growth",
  "profitability",
  "health",
  "dividend",
]
const SNOWFLAKE_LABEL_POINTS: Readonly<Record<StockScoreDimensionKey, SnowflakePoint>> = {
  valuation: { x: 120, y: 26 },
  growth: { x: 180, y: 76 },
  profitability: { x: 156, y: 174 },
  health: { x: 84, y: 174 },
  dividend: { x: 60, y: 76 },
}

function roundedPoint(x: number, y: number): SnowflakePoint {
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
}

function pointAt(index: number, fill: number): SnowflakePoint {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / SNOWFLAKE_AXIS_ORDER.length
  return roundedPoint(
    SNOWFLAKE_CENTER.x + Math.cos(angle) * SNOWFLAKE_RADIUS * fill,
    SNOWFLAKE_CENTER.y + Math.sin(angle) * SNOWFLAKE_RADIUS * fill,
  )
}

export function snowflakeGridPoints(fill: number): string {
  return SNOWFLAKE_AXIS_ORDER.map((_, index) => {
    const point = pointAt(index, fill)
    return `${point.x},${point.y}`
  }).join(" ")
}

export function snowflakeAxes(
  dimensions: readonly StockScoreDimensionResult[],
): Result<readonly SnowflakeAxis[], Error> {
  const byKey = new Map(dimensions.map((dimension) => [dimension.key, dimension]))
  const axes: SnowflakeAxis[] = []
  for (const [index, key] of SNOWFLAKE_AXIS_ORDER.entries()) {
    const dimension = byKey.get(key)
    if (dimension === undefined) {
      // The axis order is a constant of this module, so a dimension
      // missing from the engine's list is an incomplete score, and an
      // incomplete score has no honest snowflake to draw.
      return err(new Error(`stock score dimension missing: ${key}`))
    }
    const fill = dimension.state === "scored" ? dimensionFill(dimension) : undefined
    axes.push({
      dimension,
      fill,
      outerPoint: pointAt(index, 1),
      point: fill === undefined ? undefined : pointAt(index, fill),
      labelPoint: SNOWFLAKE_LABEL_POINTS[key],
    })
  }
  return ok(axes)
}

export function snowflakePolygonPoints(dimensions: readonly StockScoreDimensionResult[]): string {
  const axesResult = snowflakeAxes(dimensions)
  if (!axesResult.ok) {
    return ""
  }
  const axes = axesResult.value
  // Joining the neighbours of an unscored axis would draw a value the
  // engine never produced, so an incomplete score gets spokes instead
  // of a closed snowflake.
  if (axes.some((axis) => axis.point === undefined)) {
    return ""
  }
  return axes
    .map((axis) => axis.point)
    .filter((point) => point !== undefined)
    .map((point) => `${point.x},${point.y}`)
    .join(" ")
}

export { SNOWFLAKE_CENTER }
