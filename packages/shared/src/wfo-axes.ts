import { type WfoPreset, type WfoSearch, type WfoValidation } from './wfo.js'

export interface WfoAxes {
  readonly validation: WfoValidation
  readonly search: WfoSearch
  readonly budget: number
  readonly seed: number
  readonly preset: WfoPreset
}
