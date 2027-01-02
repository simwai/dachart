import { describe, expect, it } from 'vitest'

import {
  clampVisibleTimeRange,
  isNearHistoryEdge,
  syncVisibleTimeRange,
  type readVisibleTimeRange,
} from '../apps/web/src/pine/pane-range.js'
import { SettledPaneRange } from '../apps/web/src/pine/settled-pane-range.js'
import { type VisibleTimeRange } from '../apps/web/src/pine/visible-time-range.interface.js'

type TimeScaleLike = Parameters<typeof readVisibleTimeRange>[0]

// A recording stand-in for a chart's time scale: it holds a visible
// window and remembers every window applied to it.
function fakeTimeScale(initial: VisibleTimeRange | null): {
  scale: TimeScaleLike
  applied: VisibleTimeRange[]
  visible: () => VisibleTimeRange | null
} {
  const applied: VisibleTimeRange[] = []
  let visible = initial
  const scale = {
    getVisibleRange: () => visible,
    setVisibleRange: (range: VisibleTimeRange) => {
      applied.push(range)
      visible = range
    },
  }
  return { scale: scale as unknown as TimeScaleLike, applied, visible: () => visible }
}

function barTimes(from: number, to: number): number[] {
  const times: number[] = []
  for (let time = from; time <= to; time += 1) {
    times.push(time)
  }
  return times
}

describe('syncVisibleTimeRange', () => {
  it("lands the main chart's window on the sub-pane after a backfill prepend and a deep pan", () => {
    // The defect: backfill prepended 50 older bars to the main
    // series (times -50..199) while the sub-pane's run snapshot kept
    // its own bars (0..199). The user panned deep into the prepended
    // history; the window must reach the sub-pane in TIME, so its
    // series — which spans the window — actually shows there.
    const mainBars = barTimes(-50, 199)
    const subBars = barTimes(0, 199)
    const mainWindow: VisibleTimeRange = { from: -40, to: 60 }
    const main = fakeTimeScale(mainWindow)
    const sub = fakeTimeScale({ from: 150, to: 199 })

    const synced = syncVisibleTimeRange(main.scale, sub.scale)

    expect(synced).toEqual(mainWindow)
    expect(sub.applied).toEqual([mainWindow])
    expect(sub.visible()).toEqual(mainWindow)
    // The sub-pane's series covers the window out to its right edge:
    // the line no longer ends mid-pane over empty space.
    const covered = subBars.filter((time) => time >= mainWindow.from && time <= mainWindow.to)
    expect(covered.length).toBeGreaterThan(0)
    expect(covered[covered.length - 1]).toBe(mainWindow.to)
    expect(mainBars).toHaveLength(250)
  })

  it('contrasts with the logical copy it replaces, which lands on different times', () => {
    // The old sync copied the main chart's logical range verbatim.
    // For the same window that range is indices 10..110 of the
    // prepended series; read as indices into the sub-pane's snapshot
    // it denotes times 10..110 — a different window entirely, and a
    // deeper pan pushes it past the snapshot's end.
    const mainBars = barTimes(-50, 199)
    const subBars = barTimes(0, 199)
    const mainWindow: VisibleTimeRange = { from: -40, to: 60 }
    const logical = {
      from: mainBars.indexOf(mainWindow.from),
      to: mainBars.indexOf(mainWindow.to),
    }
    expect(logical).toEqual({ from: 10, to: 110 })
    expect(subBars[logical.from]).not.toBe(mainWindow.from)
    expect(subBars[logical.to]).not.toBe(mainWindow.to)
  })

  it('applies nothing when the source has no visible window yet', () => {
    const main = fakeTimeScale(null)
    const sub = fakeTimeScale({ from: 10, to: 20 })
    expect(syncVisibleTimeRange(main.scale, sub.scale)).toBeNull()
    expect(sub.applied).toEqual([])
  })
})

describe('isNearHistoryEdge', () => {
  const hourly = [0, 3_600_000, 7_200_000, 10_800_000].map((timeMs) => ({ timeMs }))

  it('fires within the edge band of the first loaded bar', () => {
    expect(isNearHistoryEdge({ from: 359_000, to: 400_000 }, hourly, 100)).toBe(true)
    expect(isNearHistoryEdge({ from: 0, to: 400_000 }, hourly, 100)).toBe(true)
  })

  it('stays quiet deeper into the loaded history', () => {
    expect(isNearHistoryEdge({ from: 361_000, to: 400_000 }, hourly, 100)).toBe(false)
  })

  it('never fires without bars', () => {
    expect(isNearHistoryEdge({ from: 0, to: 10 }, [], 100)).toBe(false)
  })
})

describe('clampVisibleTimeRange', () => {
  // A run snapshot of weekly bars, 2025-03-31 .. 2026-12-21 (the
  // last closed bar); the live series runs one forming bar longer.
  const firstSec = 1_743_379_200
  const lastSec = 1_797_811_200

  it("shifts a window ending past the snapshot's end back by the overshoot, span preserved", () => {
    // The main chart's window ends on the forming bar (2026-12-28);
    // on the snapshot it lands on the last 50 bars instead — the
    // exact shift the chart library applies, which used to echo
    // back into the main chart when a study was shown.
    const liveWindow: VisibleTimeRange = { from: 1_768_176_000, to: 1_798_416_000 }
    expect(clampVisibleTimeRange(liveWindow, firstSec, lastSec)).toEqual({
      from: 1_767_571_200,
      to: 1_797_811_200,
    })
  })

  it('leaves a window inside the series untouched', () => {
    const inside: VisibleTimeRange = { from: 1_768_176_000, to: 1_797_811_200 }
    expect(clampVisibleTimeRange(inside, firstSec, lastSec)).toEqual(inside)
  })

  it('shifts a window starting before the series forward by the undershoot', () => {
    const deep: VisibleTimeRange = { from: 1_700_000_000, to: 1_730_240_000 }
    expect(clampVisibleTimeRange(deep, firstSec, lastSec)).toEqual({
      from: 1_743_379_200,
      to: 1_773_619_200,
    })
  })

  it('covers the whole series for a wider window', () => {
    const wide: VisibleTimeRange = { from: 1_700_000_000, to: 1_800_000_000 }
    expect(clampVisibleTimeRange(wide, firstSec, lastSec)).toEqual({
      from: 1_743_379_200,
      to: 1_797_811_200,
    })
  })
})

describe('SettledPaneRange', () => {
  it('restores nothing before any window has settled', () => {
    const anchor = new SettledPaneRange()
    expect(anchor.settled()).toBeNull()
    anchor.settle(null)
    expect(anchor.settled()).toBeNull()
  })

  it('keeps the last settled window across data applies', () => {
    const anchor = new SettledPaneRange()
    const first: VisibleTimeRange = { from: -40, to: 60 }
    const second: VisibleTimeRange = { from: 100, to: 199 }
    anchor.settle(first)
    expect(anchor.settled()).toEqual(first)
    anchor.settle(null)
    expect(anchor.settled()).toEqual(first)
    anchor.settle(second)
    expect(anchor.settled()).toEqual(second)
  })
})
