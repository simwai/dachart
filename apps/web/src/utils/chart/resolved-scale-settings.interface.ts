import { type LastValueMode } from './last-value-mode.type.js'
import { type HighLowMode } from './high-low-mode.type.js'
import { type DateFormatId } from './date-format-id.type.js'
import { type TimeFormatId } from './time-format-id.type.js'

/** One pane's scale-and-lines settings with every default applied. */
export interface ResolvedScaleSettings {
  readonly mode: 'regular' | 'percentage' | 'indexed' | 'logarithmic'
  readonly auto: boolean
  readonly inverted: boolean
  readonly side: 'right' | 'left'
  readonly timeZone: 'utc' | 'local'
  readonly countdown: boolean
  readonly lastValue: LastValueMode
  readonly highLow: HighLowMode
  readonly weekday: boolean
  readonly dateFormat: DateFormatId
  readonly timeFormat: TimeFormatId
}
