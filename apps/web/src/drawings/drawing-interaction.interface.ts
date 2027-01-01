import type { ManualDrawingsPrimitive } from './manual-drawings-primitive.js'

import { type ManualDrawingStore } from './manual-drawing-store.interface.js'

export interface DrawingInteraction {
  /** The render-item store the paint primitive reads. */
  readonly store: ManualDrawingStore
  readonly primitive: ManualDrawingsPrimitive
  refreshItems(): void
  applyInteractionLock(): void
  cursor(): string
  onPointerDown(event: PointerEvent): void
  onPointerMove(event: PointerEvent): void
  onPointerUp(event: PointerEvent): void
  onPointerCancel(): void
  onKeyDown(event: KeyboardEvent): void
  onDoubleClick(event: MouseEvent): void
  onToolChanged(): void
  /** The time at a plot x, for the host's pick mode. */
  timeAtX(x: number): number | undefined
  /** The bar nearest a time, for the host's pick mode. */
  snapTimeToCandle(timeMs: number): number
}
