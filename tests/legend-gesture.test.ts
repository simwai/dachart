import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  LEGEND_DOUBLE_TAP_MS,
  LEGEND_LONG_PRESS_MS,
  LegendGestureTracker,
} from '../apps/web/src/utils/chart/legend-gesture.js'

describe('LegendGestureTracker', () => {
  let opened: string[]
  let tracker: LegendGestureTracker

  beforeEach(() => {
    vi.useFakeTimers()
    opened = []
    tracker = new LegendGestureTracker((id) => {
      opened.push(id)
    })
  })

  afterEach(() => {
    tracker.dispose()
    vi.useRealTimers()
  })

  function tap(id: string): void {
    tracker.pointerDown(id, 10, 10)
    tracker.pointerUp(id)
  }

  it('does not open on a short tap', () => {
    tap('study-a')
    vi.advanceTimersByTime(LEGEND_DOUBLE_TAP_MS + LEGEND_LONG_PRESS_MS)
    expect(opened).toEqual([])
  })

  it('opens on a double tap, exactly once', () => {
    tap('study-a')
    vi.advanceTimersByTime(120)
    tap('study-a')
    expect(opened).toEqual(['study-a'])
    // A third tap is a fresh first tap, not another opening.
    vi.advanceTimersByTime(120)
    tap('study-a')
    expect(opened).toEqual(['study-a'])
  })

  it('does not open when the two taps land past the double-tap window', () => {
    tap('study-a')
    vi.advanceTimersByTime(LEGEND_DOUBLE_TAP_MS + 50)
    tap('study-a')
    expect(opened).toEqual([])
  })

  it('does not pair taps on different legends into a double tap', () => {
    tap('study-a')
    vi.advanceTimersByTime(100)
    tap('study-b')
    expect(opened).toEqual([])
  })

  it('opens on a long press, exactly once, and the release adds nothing', () => {
    tracker.pointerDown('study-a', 10, 10)
    vi.advanceTimersByTime(LEGEND_LONG_PRESS_MS)
    expect(opened).toEqual(['study-a'])
    tracker.pointerUp('study-a')
    vi.advanceTimersByTime(LEGEND_DOUBLE_TAP_MS + 100)
    expect(opened).toEqual(['study-a'])
  })

  it('does not let a tap after a long press complete a double tap', () => {
    tracker.pointerDown('study-a', 10, 10)
    vi.advanceTimersByTime(LEGEND_LONG_PRESS_MS)
    tracker.pointerUp('study-a')
    vi.advanceTimersByTime(100)
    tap('study-a')
    expect(opened).toEqual(['study-a'])
  })

  it('cancels the long press when the pointer moves', () => {
    tracker.pointerDown('study-a', 10, 10)
    tracker.pointerMove(40, 10)
    vi.advanceTimersByTime(LEGEND_LONG_PRESS_MS + 100)
    tracker.pointerUp('study-a')
    expect(opened).toEqual([])
  })

  it('cancels the long press when the press is cancelled', () => {
    tracker.pointerDown('study-a', 10, 10)
    tracker.pointerCancel()
    vi.advanceTimersByTime(LEGEND_LONG_PRESS_MS + 100)
    expect(opened).toEqual([])
  })
})
