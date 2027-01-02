import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'

// Pure model for the parameter map: no DOM, no Vue, so the
// aggregation rules (best per cell, never an average; untested
// pairs stay empty) are unit-testable on their own.
export type ParameterMapBin = {
  readonly label: string
  readonly values: readonly PineInputValue[]
}
