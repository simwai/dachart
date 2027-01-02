import { type LayoutState } from './layout-state.interface.js'

export interface LayoutView {
  readonly id: string
  readonly name: string
  readonly state: LayoutState
  readonly createdAt: string
  readonly updatedAt: string
}
