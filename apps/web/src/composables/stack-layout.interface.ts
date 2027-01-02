import { type PaneStudyInstance } from '@dachart/shared/layout.js'
import { type SubPaneStack } from '../pine/sub-pane-stack.interface.js'
import { type StackResizePair } from './stack-resize-pair.interface.js'
import { type Ref, type ComputedRef } from 'vue'

export interface StackLayout<TInstance extends { study: PaneStudyInstance }> {
  readonly sectionEl: Ref<HTMLElement | undefined>
  readonly chartHeight: ComputedRef<number>
  readonly stackKeys: ComputedRef<readonly string[]>
  readonly subStack: ComputedRef<SubPaneStack>
  readonly stackIndexOf: (key: string) => number
  readonly moveStackKey: (key: string, direction: -1 | 1) => void
  readonly renderedStackKeys: ComputedRef<readonly string[]>
  readonly admittedPanelInstances: ComputedRef<readonly TInstance[]>
  readonly mainLegendInstances: ComputedRef<readonly TInstance[]>
  readonly hasSubPane: ComputedRef<boolean>
  readonly mainStackOrder: ComputedRef<number>
  readonly mainStackIndex: ComputedRef<number>
  readonly fixedOrder: ComputedRef<{ header: number; notice: number }>
  readonly legendRight: ComputedRef<number>
  readonly workbenchStyle: ComputedRef<{ order: number; height?: string; flex?: string }>
  readonly resizePairs: ComputedRef<readonly StackResizePair[]>
  readonly dragUpper: Ref<string | undefined>
  readonly heightOf: (key: string) => number
  readonly pairShare: (pair: StackResizePair) => number
  readonly paneLabel: (key: string) => string
  readonly stackOrderOf: (key: string) => number
  readonly onResizePointerDown: (event: PointerEvent, pair: StackResizePair) => void
  readonly onResizePointerMove: (event: PointerEvent) => void
  readonly onResizePointerUp: (event: PointerEvent) => void
  readonly onResizePointerCancel: (event: PointerEvent) => void
  readonly onResizeKeydown: (event: KeyboardEvent, pair: StackResizePair) => void
  readonly onResizeDblClick: (pair: StackResizePair) => void
  readonly onMainMoveUp: () => void
  readonly onMainMoveDown: () => void
}
