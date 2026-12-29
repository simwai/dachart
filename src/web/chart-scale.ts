import type { PaneScale } from "../shared/layout.js"
import { intlLocale } from "./i18n"

export type LastValueMode = "value-line" | "value" | "line" | "hidden"
export type HighLowMode = "hidden" | "line" | "value-line"
export type DateFormatId = "weekday-slash" | "text" | "iso" | "dot"
export type TimeFormatId = "24h" | "12h"

/** One pane's scale-and-lines settings with every default applied. */
export interface ResolvedScaleSettings {
  readonly mode: "regular" | "percentage" | "indexed" | "logarithmic"
  readonly auto: boolean
  readonly inverted: boolean
  readonly side: "right" | "left"
  readonly timeZone: "utc" | "local"
  readonly countdown: boolean
  readonly lastValue: LastValueMode
  readonly highLow: HighLowMode
  readonly weekday: boolean
  readonly dateFormat: DateFormatId
  readonly timeFormat: TimeFormatId
}

export function resolveScaleSettings(scale: PaneScale | undefined): ResolvedScaleSettings {
  return {
    mode: scale?.mode ?? "regular",
    auto: scale?.auto ?? true,
    inverted: scale?.inverted ?? false,
    side: scale?.side ?? "right",
    timeZone: scale?.timeZone ?? "utc",
    countdown: scale?.countdown ?? true,
    lastValue: scale?.lastValue ?? "value-line",
    highLow: scale?.highLow ?? "hidden",
    weekday: scale?.weekday ?? true,
    dateFormat: scale?.dateFormat ?? "weekday-slash",
    timeFormat: scale?.timeFormat ?? "24h",
  }
}

/** The candle series options a last-value mode stands for. */
export function lastValueVisibility(mode: LastValueMode): {
  lastValueVisible: boolean
  priceLineVisible: boolean
} {
  switch (mode) {
    case "value-line":
      return { lastValueVisible: true, priceLineVisible: true }
    case "value":
      return { lastValueVisible: true, priceLineVisible: false }
    case "line":
      return { lastValueVisible: false, priceLineVisible: true }
    case "hidden":
      return { lastValueVisible: false, priceLineVisible: false }
  }
}

function pad2(value: string): string {
  return value.padStart(2, "0")
}

interface DateParts {
  readonly weekday: string
  readonly day: string
  readonly month: string
  readonly monthShort: string
  readonly year: string
}

function dateParts(date: Date, timeZone: "utc" | "local"): DateParts {
  const zone = timeZone === "utc" ? "UTC" : undefined
  const parts = new Map<string, string>()
  const numeric = new Intl.DateTimeFormat(intlLocale(), {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "2-digit",
    year: "numeric",
  })
  for (const part of numeric.formatToParts(date)) {
    parts.set(part.type, part.value)
  }
  const monthShort = new Intl.DateTimeFormat(intlLocale(), {
    timeZone: zone,
    month: "short",
  }).format(date)
  return {
    weekday: parts.get("weekday") ?? "",
    day: parts.get("day") ?? "",
    month: parts.get("month") ?? "",
    monthShort,
    year: parts.get("year") ?? "",
  }
}

/**
 * A day tick label in the chosen date format. The weekday rides along
 * only when the pane asks for weekday labels, whatever the format.
 */
export function formatDayTick(
  date: Date,
  format: DateFormatId,
  weekday: boolean,
  timeZone: "utc" | "local",
): string {
  const parts = dateParts(date, timeZone)
  const prefix = weekday ? `${parts.weekday} ` : ""
  switch (format) {
    case "weekday-slash":
      return `${prefix}${pad2(parts.day)}/${parts.month}`
    case "text":
      return `${prefix}${parts.day} ${parts.monthShort}`
    case "iso":
      return `${prefix}${parts.month}-${pad2(parts.day)}`
    case "dot":
      return `${prefix}${pad2(parts.day)}.${parts.month}.`
  }
}

/** A full date in the chosen format, for the crosshair label. */
export function formatFullDate(
  date: Date,
  format: DateFormatId,
  weekday: boolean,
  timeZone: "utc" | "local",
): string {
  const parts = dateParts(date, timeZone)
  const prefix = weekday ? `${parts.weekday} ` : ""
  switch (format) {
    case "weekday-slash":
      return `${prefix}${pad2(parts.day)}/${parts.month}/${parts.year}`
    case "text":
      return `${prefix}${parts.day} ${parts.monthShort} ${parts.year}`
    case "iso":
      return `${prefix}${parts.year}-${parts.month}-${pad2(parts.day)}`
    case "dot":
      return `${prefix}${pad2(parts.day)}.${parts.month}.${parts.year}`
  }
}

export function formatTimeLabel(
  date: Date,
  format: TimeFormatId,
  withSeconds: boolean,
  timeZone: "utc" | "local",
): string {
  return new Intl.DateTimeFormat(intlLocale(), {
    timeZone: timeZone === "utc" ? "UTC" : undefined,
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hourCycle: format === "24h" ? "h23" : "h12",
  }).format(date)
}

/** "04:37" under an hour, "2:03:45" above it. */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}:${pad2(String(minutes))}:${pad2(String(seconds))}`
  }
  return `${pad2(String(minutes))}:${pad2(String(seconds))}`
}

export interface PriceExtremes {
  readonly high: number
  readonly low: number
}

/**
 * The high/low over the bars a logical range covers. A bar's slot is
 * centred on its index, so the range ends round to the nearest bar;
 * out-of-data indices clamp to the loaded bars.
 */
export function visibleExtremes(
  bars: readonly { readonly high: number; readonly low: number }[],
  from: number,
  to: number,
): PriceExtremes | undefined {
  if (bars.length === 0) {
    return undefined
  }
  const first = Math.max(0, Math.floor(from + 0.5))
  const last = Math.min(bars.length - 1, Math.floor(to + 0.5))
  if (last < first) {
    return undefined
  }
  let high = Number.NEGATIVE_INFINITY
  let low = Number.POSITIVE_INFINITY
  for (let index = first; index <= last; index += 1) {
    const bar = bars[index]
    if (!bar) {
      continue
    }
    high = Math.max(high, bar.high)
    low = Math.min(low, bar.low)
  }
  return { high, low }
}
