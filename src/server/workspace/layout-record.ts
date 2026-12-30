import { type LayoutState } from "../../shared/layout.js"

export interface LayoutRecord {
  readonly id: number
  readonly name: string
  readonly state: LayoutState
  readonly createdAt: string
  readonly updatedAt: string
}
