import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'

/** One axis bin of the parameter map: a label and the raw input
 * values it groups. */
export interface ParameterMapBin {
  readonly label: string
  readonly values: readonly PineInputValue[]
}
