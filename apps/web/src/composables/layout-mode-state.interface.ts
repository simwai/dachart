import { type ComputedRef, type Ref } from 'vue'
import { type LayoutMode } from './layout-mode.type'

export interface LayoutModeState {
  readonly mode: Ref<LayoutMode>
  readonly isPhone: ComputedRef<boolean>
  readonly isCompact: ComputedRef<boolean>
  readonly isDesktop: ComputedRef<boolean>
}
