import { type LayoutState } from '@dachart/shared/layout-state.interface.js'

export interface LayoutRecord {
  readonly id: number
  readonly name: string
  readonly state: LayoutState
  readonly createdAt: string
  readonly updatedAt: string
}
