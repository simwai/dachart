import { computed, ref, type ComputedRef, type Ref } from "vue"

import {
  PANEL_MINIMIZE_SLOP_PX,
  clampPanelDragHeightPx,
  isMinimizedPanelHeight,
  resolvePanelSnap,
  type PanelSnap,
} from "../pine/bottom-panel-height.js"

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

const PANEL_KEY_STEP_PX = 8

/**
 * The bottom panel's resize machinery: dragging the handle on its
 * top edge resizes the panel on every layout. On the phone the
 * panel is a bottom sheet and the drag settles into a snap stop;
 * wider layouts keep the released height, the way the chart pane's
 * stack splits keep theirs. Both can be dragged all the way down
 * to the handle bar itself: that is the minimized state, a resize
 * outcome rather than a separate collapse mode, and dragging or
 * tapping the handle brings the panel back. The snap is a
 * max-height on the panel itself; the content scrolls inside it.
 */
export function usePanelResize(
  panelEl: Ref<HTMLElement | undefined>,
  handleEl: Ref<HTMLElement | undefined>,
  isPhone: Ref<boolean>,
): PanelResize {
  const snap = ref<PanelSnap>("compact")
  const customHeightPx = ref<number | undefined>(undefined)
  const minimized = ref(false)
  const dragging = ref(false)
  let drag:
    | {
        startY: number
        startHeight: number
        headerHeightPx: number
        lastHeightPx: number
        moved: boolean
      }
    | undefined
  let wasDragged = false

  const isMinimized = computed(() => (isPhone.value ? snap.value === "minimized" : minimized.value))

  // A user-dragged height on the wider layouts caps the panel
  // inline; the phone's cap comes from its snap classes instead.
  const panelStyle = computed(() =>
    !isPhone.value && !minimized.value && customHeightPx.value !== undefined
      ? { maxHeight: `${customHeightPx.value}px` }
      : undefined,
  )

  function headerHeightPx(): number {
    return handleEl.value?.offsetHeight ?? 16
  }

  function onHandlePointerDown(event: PointerEvent): void {
    const el = panelEl.value
    if (!el || drag !== undefined) {
      return
    }
    const height = el.getBoundingClientRect().height
    drag = {
      startY: event.clientY,
      startHeight: height,
      headerHeightPx: headerHeightPx(),
      lastHeightPx: height,
      moved: false,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    dragging.value = true
  }

  function onHandlePointerMove(event: PointerEvent): void {
    const el = panelEl.value
    if (!drag || !el) {
      return
    }
    const delta = drag.startY - event.clientY
    if (Math.abs(delta) > 6) {
      drag.moved = true
    }
    if (!drag.moved) {
      return
    }
    const next = clampPanelDragHeightPx(
      drag.startHeight + delta,
      window.innerHeight,
      drag.headerHeightPx,
    )
    drag.lastHeightPx = next
    el.style.maxHeight = `${Math.round(next)}px`
    // A minimized panel has no visible body to grow, so the drag
    // un-minimizes it live once it leaves the header's landing zone;
    // otherwise the gesture would move nothing on screen until the
    // pointer was released.
    if (isMinimized.value && !isMinimizedPanelHeight(next, drag.headerHeightPx)) {
      if (isPhone.value) {
        snap.value = "compact"
      } else {
        minimized.value = false
      }
    }
  }

  // Where a released drag leaves the panel: a snap stop on the
  // phone, the dragged height (or minimized, inside the header's
  // landing zone) on the wider layouts.
  function settleDrag(heightPx: number, headerPx: number): void {
    if (isPhone.value) {
      snap.value = resolvePanelSnap(heightPx, window.innerHeight, headerPx)
      return
    }
    if (isMinimizedPanelHeight(heightPx, headerPx)) {
      minimized.value = true
      customHeightPx.value = undefined
      return
    }
    minimized.value = false
    customHeightPx.value = Math.round(heightPx)
  }

  function onHandlePointerUp(): void {
    const el = panelEl.value
    const finished = drag
    drag = undefined
    dragging.value = false
    if (!finished || !el) {
      return
    }
    wasDragged = finished.moved
    if (!finished.moved) {
      return
    }
    el.style.maxHeight = ""
    settleDrag(finished.lastHeightPx, finished.headerHeightPx)
    // When the settled height equals the one already bound, Vue
    // sees no style change and would leave the cleared inline
    // value gone; write the settled cap back so the panel keeps it.
    if (!isPhone.value && !minimized.value && customHeightPx.value !== undefined) {
      el.style.maxHeight = `${customHeightPx.value}px`
    }
  }

  function onHandleClick(): void {
    // A drag ends in a click as well; only a clean tap toggles.
    if (wasDragged) {
      wasDragged = false
      return
    }
    if (isPhone.value) {
      snap.value = snap.value === "compact" ? "expanded" : "compact"
      return
    }
    minimized.value = !minimized.value
  }

  function onHandleKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      onHandleClick()
      return
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return
    }
    event.preventDefault()
    if (isPhone.value) {
      const stops: readonly PanelSnap[] = ["minimized", "compact", "expanded"]
      const at = stops.indexOf(snap.value)
      const next =
        event.key === "ArrowUp" ? Math.min(stops.length - 1, at + 1) : Math.max(0, at - 1)
      snap.value = stops[next] ?? snap.value
      return
    }
    const el = panelEl.value
    if (!el) {
      return
    }
    const headerPx = headerHeightPx()
    // Stepping out of minimized starts above the landing zone: from
    // the header itself one step would land back inside it and the
    // panel could never grow by keyboard.
    const current = minimized.value
      ? headerPx + PANEL_MINIMIZE_SLOP_PX
      : el.getBoundingClientRect().height
    const delta = event.key === "ArrowUp" ? PANEL_KEY_STEP_PX : -PANEL_KEY_STEP_PX
    settleDrag(clampPanelDragHeightPx(current + delta, window.innerHeight, headerPx), headerPx)
  }

  function onHandleDblClick(): void {
    // Double-click resets the wider layouts to the natural height,
    // the chart pane handles' reset gesture.
    if (isPhone.value) {
      return
    }
    minimized.value = false
    customHeightPx.value = undefined
  }

  return {
    snap,
    customHeightPx,
    minimized,
    dragging,
    isMinimized,
    panelStyle,
    onHandlePointerDown,
    onHandlePointerMove,
    onHandlePointerUp,
    onHandleClick,
    onHandleKeydown,
    onHandleDblClick,
  }
}
