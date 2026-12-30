import {
  type LastValueMode,
  type HighLowMode,
  type DateFormatId,
  type TimeFormatId,
} from "./chart-scale.js"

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
