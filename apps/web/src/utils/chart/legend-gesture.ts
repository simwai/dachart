/**
 * The legend gesture model, TradingView's: a study's settings open
 * on a double tap or a long press on its legend, never on a short
 * tap -- a short tap is how a user steadies the chart or reaches for
 * a button, and a settings sheet opening under it reads as the app
 * misfiring. The gear button stays the direct route; this tracker
 * only judges presses on the legend's name area.
 *
 * One tracker serves every legend row of a pane: presses name their
 * row, so a tap on one study can never pair with a tap on another
 * into a double tap. A press the long-press timer consumed is spent:
 * its release is not a tap, so the two open gestures can never both
 * fire out of one hold, and the tap that follows a long press starts
 * a fresh count instead of completing a phantom double tap.
 */

export const LEGEND_LONG_PRESS_MS = 500
export const LEGEND_DOUBLE_TAP_MS = 300
const MOVE_TOLERANCE_PX = 10

export class LegendGestureTracker {
  private readonly _onOpen: (id: string) => void
  private _timer: ReturnType<typeof setTimeout> | undefined
  private _press: { readonly id: string; readonly x: number; readonly y: number } | undefined
  private _pressConsumed = false
  private _lastTap: { readonly id: string; readonly at: number } | undefined

  constructor(onOpen: (id: string) => void) {
    this._onOpen = onOpen
  }

  pointerDown(id: string, x: number, y: number): void {
    this._cancelPress()
    this._press = { id, x, y }
    this._pressConsumed = false
    this._timer = setTimeout(() => {
      this._timer = undefined
      if (this._press?.id === id) {
        this._pressConsumed = true
        // A hold spends the tap memory too: the release that follows
        // and any earlier tap belong to this gesture, not to a
        // double tap still being counted.
        this._lastTap = undefined
        this._onOpen(id)
      }
    }, LEGEND_LONG_PRESS_MS)
  }

  pointerMove(x: number, y: number): void {
    const press = this._press
    if (press && Math.hypot(x - press.x, y - press.y) > MOVE_TOLERANCE_PX) {
      // Meaningful movement turns the press back into a pan/zoom:
      // neither the long press nor a tap may come out of it.
      this._cancelPress()
      this._pressConsumed = true
    }
  }

  pointerUp(id: string): void {
    const press = this._press
    this._cancelPress()
    if (!press || press.id !== id) {
      return
    }
    if (this._pressConsumed) {
      this._pressConsumed = false
      return
    }
    const now = Date.now()
    const last = this._lastTap
    if (last && last.id === id && now - last.at <= LEGEND_DOUBLE_TAP_MS) {
      this._lastTap = undefined
      this._onOpen(id)
      return
    }
    this._lastTap = { id, at: now }
  }

  pointerCancel(): void {
    this._cancelPress()
    this._pressConsumed = false
  }

  dispose(): void {
    this._cancelPress()
  }

  private _cancelPress(): void {
    if (this._timer) {
      clearTimeout(this._timer)
      this._timer = undefined
    }
    this._press = undefined
  }
}
