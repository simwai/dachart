import { onUnmounted } from 'vue'

// A stationary hold of about 500ms that fires once; meaningful
// movement turns the press back into a pan/zoom, and a press that
// starts on a button belongs to that button (pane controls keep
// their own tap behaviour).
export function useLongPress(handler: () => void): {
  onPointerDown: (event: PointerEvent) => void
  onPointerMove: (event: PointerEvent) => void
  onPointerUp: () => void
  onPointerCancel: () => void
} {
  let _timer: ReturnType<typeof setTimeout> | undefined
  let _start: { x: number; y: number } | undefined

  function cancel(): void {
    if (_timer) {
      clearTimeout(_timer)
      _timer = undefined
    }
    _start = undefined
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return
    }
    if ((event.target as HTMLElement).closest('button')) {
      return
    }
    _start = { x: event.clientX, y: event.clientY }
    _timer = setTimeout(() => {
      cancel()
      handler()
    }, 500)
  }

  function onPointerMove(event: PointerEvent): void {
    if (_start && Math.hypot(event.clientX - _start.x, event.clientY - _start.y) > 10) {
      cancel()
    }
  }

  function onPointerUp(): void {
    cancel()
  }

  function onPointerCancel(): void {
    cancel()
  }

  onUnmounted(cancel)

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }
}
