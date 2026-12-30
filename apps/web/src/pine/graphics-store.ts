import { type GraphicsItem } from "./script-graphics.js"

export interface GraphicsStore {
  items: readonly GraphicsItem[]
  /** Bar open times in epoch seconds, for the fill/band stroke pitch. */
  barTimesSec: readonly number[]
}
