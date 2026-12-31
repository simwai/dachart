import { type ComputedRef, type Ref } from "vue"

import { type PanelSnap } from "../pine/bottom-panel-height.js"

export interface PanelResize {
  readonly snap: Ref<PanelSnap>
  readonly customHeightPx: Ref<number | undefined>
  readonly minimized: Ref<boolean>
  readonly dragging: Ref<boolean>
  readonly isMinimized: ComputedRef<boolean>
  readonly panelStyle: ComputedRef<{ maxHeight: string } | undefined>
  readonly onHandlePointerDown: (event: PointerEvent) => void
  readonly onHandlePointerMove: (event: PointerEvent) => void
  readonly onHandlePointerUp: () => void
  readonly onHandleClick: () => void
  readonly onHandleKeydown: (event: KeyboardEvent) => void
  readonly onHandleDblClick: () => void
}
