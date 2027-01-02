import { type GraphicsItem } from './graphics-item.type.js'

export interface GraphicsStore {
  items: readonly GraphicsItem[]
  /** Bar open times in epoch seconds, for the fill/band stroke pitch. */
  barTimesSec: readonly number[]
}
