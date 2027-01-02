// The optimiser panel's two views: the control center (best result,
// jobs, parameters) and the parameter map. One choice serves the
// whole app, like the table density: the views are two readings of
// the same run state, so a per-panel choice would only desync them.
import { type OptimiserView } from './optimiser-view.type'

export const OPTIMISER_VIEWS: readonly OptimiserView[] = ['control', 'map']

export const DEFAULT_OPTIMISER_VIEW: OptimiserView = 'control'

export function isOptimiserView(value: unknown): value is OptimiserView {
  return value === 'control' || value === 'map'
}
