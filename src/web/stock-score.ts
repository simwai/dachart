import type {
  StockScoreCheckResult,
  StockScoreDimensionResult,
  StockScoreValueFormat,
} from "../shared/api-types.js"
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
