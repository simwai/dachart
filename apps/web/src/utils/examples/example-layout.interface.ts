import type { LayoutState } from '@dachart/shared/layout-state.interface'

export interface ExampleLayout {
  readonly id: string
  readonly name: string
  readonly note: string
  readonly state: LayoutState
}
