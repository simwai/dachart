import { type PinePoint } from './pine-point.type.js'

export interface PineSeriesView {
  readonly id: string
  readonly title: string
  readonly type: 'line' | 'candle' | 'marker' | 'arrow' | 'bgcolor' | 'barcolor'
  readonly pane: 'main' | 'sub'
  readonly color?: string
  /** The script's plot style: "line" | "columns" | "circles" | "dashed" | a shape name | ... */
  readonly style?: string
  readonly linewidth?: number
  /** Marker placement: "abovebar" | "belowbar" | "top" | "bottom" | "absolute". */
  readonly location?: string
  readonly text?: string
  /** Marker text size name, when the script set one: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly size?: string
  /** Marker text colour, when the engine resolved one for the script. */
  readonly textColor?: string
  readonly data: readonly PinePoint[]
}
