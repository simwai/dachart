import { describe, expect, it } from 'vitest'

import { parsePaneState } from '../packages/shared/src/layout.js'
import {
  MAIN_PANE_MIN_HEIGHT,
  SUB_PANE_MIN_HEIGHT,
  clampStackHeights,
  fillStackHeights,
  fitStackHeightsToTotal,
  rebalanceStackMembership,
  scaleStackHeightsToTotal,
  resetStackSplit,
  transferStackHeight,
} from '../apps/web/src/pine/stack-heights.js'
import { type StackHeightDefaults } from '../apps/web/src/pine/stack-height-defaults.interface.js'

const DEFAULTS: StackHeightDefaults = { main: 340, sub: 150 }

describe('fillStackHeights', () => {
  it('fills a legacy layout (no stored heights) with the defaults', () => {
    expect(fillStackHeights(undefined, ['main', 'a', 'b'], DEFAULTS)).toEqual({
      main: 340,
      a: 150,
      b: 150,
    })
  })

  it('keeps stored px and defaults only the missing keys', () => {
    expect(fillStackHeights({ a: 90 }, ['main', 'a', 'b'], DEFAULTS)).toEqual({
      main: 340,
      a: 90,
      b: 150,
    })
  })

  it('drops stored heights for keys no longer in the stack', () => {
    expect(fillStackHeights({ main: 300, gone: 200 }, ['main'], DEFAULTS)).toEqual({ main: 300 })
  })
})

describe('clampStackHeights', () => {
  it('raises panes below their minimum and leaves the rest untouched', () => {
    expect(clampStackHeights({ main: 80, a: 20, b: 200 }, ['main', 'a', 'b'])).toEqual({
      main: MAIN_PANE_MIN_HEIGHT,
      a: SUB_PANE_MIN_HEIGHT,
      b: 200,
    })
  })
})

describe('fitStackHeightsToTotal', () => {
  it('gives the main chart the remainder when the sub-panes fit', () => {
    expect(fitStackHeightsToTotal({ main: 340, a: 150 }, ['main', 'a'], 700)).toEqual({
      main: 550,
      a: 150,
    })
  })

  it('sums exactly to the total', () => {
    const fitted = fitStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 640)
    expect((fitted['main'] ?? 0) + (fitted['a'] ?? 0) + (fitted['b'] ?? 0)).toBeCloseTo(640, 6)
    expect(fitted['main']).toBeGreaterThanOrEqual(MAIN_PANE_MIN_HEIGHT)
  })

  it('shrinks sub-panes proportionally toward their minimums when they crowd the main chart', () => {
    const fitted = fitStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 400)
    // Available for subs: 400 - 120 = 280 of the stored 300; the 20px
    // shortfall comes off both excesses (102 each) equally.
    expect(fitted['a']).toBeCloseTo(150 - 10, 6)
    expect(fitted['b']).toBeCloseTo(150 - 10, 6)
    expect(fitted['main']).toBeCloseTo(MAIN_PANE_MIN_HEIGHT, 6)
  })

  it('never lets a stored sub-pane size hand the guest more than half the phone stack', () => {
    // Layout 2's stored split (main 130, sub 237) on a 367px budget:
    // the sub-pane shrinks to what the main chart's half leaves it.
    const fitted = fitStackHeightsToTotal({ main: 130, sub: 237 }, ['main', 'sub'], 367)
    expect(fitted['main']).toBe(184)
    expect(fitted['sub']).toBe(183)
  })

  it('keeps the relatively larger sub-pane larger while shrinking', () => {
    const fitted = fitStackHeightsToTotal({ main: 340, a: 252, b: 48 }, ['main', 'a', 'b'], 300)
    expect(fitted['a']).toBeGreaterThan(fitted['b'] ?? 0)
    expect(fitted['b']).toBeGreaterThanOrEqual(SUB_PANE_MIN_HEIGHT)
  })

  it('puts every sub-pane at its minimum when the total cannot hold the minimums', () => {
    const fitted = fitStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 200)
    expect(fitted['a']).toBe(SUB_PANE_MIN_HEIGHT)
    expect(fitted['b']).toBe(SUB_PANE_MIN_HEIGHT)
    expect(fitted['main']).toBe(200 - 2 * SUB_PANE_MIN_HEIGHT)
  })

  it('raises a sub-pane stored below its minimum, funded by the main chart', () => {
    expect(fitStackHeightsToTotal({ main: 340, a: 10 }, ['main', 'a'], 700)).toEqual({
      main: 700 - SUB_PANE_MIN_HEIGHT,
      a: SUB_PANE_MIN_HEIGHT,
    })
  })
})

describe('scaleStackHeightsToTotal', () => {
  it('scales every pane by the same factor when the stage grows', () => {
    expect(scaleStackHeightsToTotal({ main: 340, a: 150 }, ['main', 'a'], 980)).toEqual({
      main: 680,
      a: 300,
    })
  })

  it('scales every pane down when the stage shrinks', () => {
    expect(
      scaleStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 320),
    ).toEqual({ main: 170, a: 75, b: 75 })
  })

  it('sums exactly to the total, the main chart absorbing the rounding residual', () => {
    const fitted = scaleStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 776)
    expect((fitted['main'] ?? 0) + (fitted['a'] ?? 0) + (fitted['b'] ?? 0)).toBe(776)
    expect(fitted).toEqual({ main: 412, a: 182, b: 182 })
  })

  it('pins a pane whose scaled share falls below its minimum and re-shares the rest', () => {
    expect(scaleStackHeightsToTotal({ main: 700, a: 100 }, ['main', 'a'], 200)).toEqual({
      main: 152,
      a: SUB_PANE_MIN_HEIGHT,
    })
  })

  it('guarantees the main chart at least half the total with a lone sub-pane', () => {
    expect(scaleStackHeightsToTotal({ main: 130, sub: 237 }, ['main', 'sub'], 367)).toEqual({
      main: 184,
      sub: 183,
    })
  })

  it('hands a main-only stack the whole total', () => {
    expect(scaleStackHeightsToTotal({ main: 340 }, ['main'], 800)).toEqual({ main: 800 })
  })

  it('raises a sub-pane stored below its minimum before scaling', () => {
    const fitted = scaleStackHeightsToTotal({ main: 340, a: 10 }, ['main', 'a'], 700)
    expect((fitted['main'] ?? 0) + (fitted['a'] ?? 0)).toBe(700)
    expect(fitted['a']).toBeGreaterThanOrEqual(SUB_PANE_MIN_HEIGHT)
    expect(fitted['main']).toBeGreaterThanOrEqual(350)
  })

  it('delegates a total too small for the minimums to the squeeze fit', () => {
    expect(
      scaleStackHeightsToTotal({ main: 340, a: 150, b: 150 }, ['main', 'a', 'b'], 200),
    ).toEqual({
      main: 200 - 2 * SUB_PANE_MIN_HEIGHT,
      a: SUB_PANE_MIN_HEIGHT,
      b: SUB_PANE_MIN_HEIGHT,
    })
  })

  it('clamps instead of fitting when no budget is measured yet', () => {
    expect(scaleStackHeightsToTotal({ main: 90, a: 150 }, ['main', 'a'], 0)).toEqual({
      main: MAIN_PANE_MIN_HEIGHT,
      a: 150,
    })
  })
})

describe('transferStackHeight', () => {
  it('moves px between the two neighbours without changing their total', () => {
    expect(transferStackHeight({ main: 340, a: 150 }, 'main', 'a', 40)).toEqual({
      main: 380,
      a: 110,
    })
    expect(transferStackHeight({ main: 340, a: 150 }, 'main', 'a', -60)).toEqual({
      main: 280,
      a: 210,
    })
  })

  it("clamps at the lower pane's minimum when growing the upper pane", () => {
    expect(transferStackHeight({ main: 340, a: 150 }, 'main', 'a', 500)).toEqual({
      main: 340 + (150 - SUB_PANE_MIN_HEIGHT),
      a: SUB_PANE_MIN_HEIGHT,
    })
  })

  it("clamps at the upper pane's minimum when shrinking it", () => {
    expect(transferStackHeight({ main: 340, a: 150 }, 'main', 'a', -500)).toEqual({
      main: MAIN_PANE_MIN_HEIGHT,
      a: 150 + (340 - MAIN_PANE_MIN_HEIGHT),
    })
  })

  it('clamps a sub-pane upper neighbour at the sub minimum, not the main one', () => {
    expect(transferStackHeight({ a: 100, b: 100 }, 'a', 'b', -80)).toEqual({
      a: SUB_PANE_MIN_HEIGHT,
      b: 100 + (100 - SUB_PANE_MIN_HEIGHT),
    })
  })

  it('is a no-op for a key that is not in the map', () => {
    expect(transferStackHeight({ main: 340 }, 'main', 'ghost', 40)).toEqual({ main: 340 })
  })
})

describe('resetStackSplit', () => {
  it("restores the default proportion inside the pair's combined px", () => {
    const reset = resetStackSplit({ main: 400, a: 90 }, 'main', 'a', DEFAULTS)
    const pairTotal = 490
    expect(reset['main']).toBeCloseTo((pairTotal * 340) / 490, 6)
    expect(reset['a']).toBeCloseTo((pairTotal * 150) / 490, 6)
  })

  it('splits two sub-panes evenly (equal defaults)', () => {
    const reset = resetStackSplit({ a: 200, b: 100 }, 'a', 'b', DEFAULTS)
    expect(reset['a']).toBeCloseTo(150, 6)
    expect(reset['b']).toBeCloseTo(150, 6)
  })

  it('never pushes a side below its minimum', () => {
    const reset = resetStackSplit({ main: 130, a: 60 }, 'main', 'a', DEFAULTS)
    expect(reset['a']).toBeGreaterThanOrEqual(SUB_PANE_MIN_HEIGHT)
    expect(reset['main']).toBeGreaterThanOrEqual(MAIN_PANE_MIN_HEIGHT)
    expect((reset['main'] ?? 0) + (reset['a'] ?? 0)).toBe(190)
  })
})

describe('rebalanceStackMembership', () => {
  it("hands a removed pane's px to the main chart and keeps survivors untouched", () => {
    expect(rebalanceStackMembership({ main: 300, a: 180, b: 90 }, ['main', 'a'], DEFAULTS)).toEqual(
      { main: 390, a: 180 },
    )
  })

  it("funds a new pane's default height out of the main chart", () => {
    expect(rebalanceStackMembership({ main: 340, a: 150 }, ['main', 'a', 'b'], DEFAULTS)).toEqual({
      main: 190,
      a: 150,
      b: 150,
    })
  })

  it('keeps the stack total across an add and a remove combined', () => {
    const next = rebalanceStackMembership({ main: 300, a: 100 }, ['main', 'b'], DEFAULTS)
    expect(next).toEqual({ main: 250, b: 150 })
    expect((next['main'] ?? 0) + (next['b'] ?? 0)).toBe(400)
  })

  it('seeds the main chart from its default when nothing was stored for it', () => {
    expect(rebalanceStackMembership({ a: 150 }, ['main', 'a', 'b'], DEFAULTS)).toEqual({
      main: 190,
      a: 150,
      b: 150,
    })
  })

  it('shrinks a new pane toward its minimum when the main chart cannot fund the default', () => {
    const next = rebalanceStackMembership({ main: 200 }, ['main', 'b'], DEFAULTS)
    expect(next['main']).toBe(MAIN_PANE_MIN_HEIGHT)
    expect(next['b']).toBe(80)
  })

  it('still grants a new pane its minimum when the main chart is already at its own', () => {
    const next = rebalanceStackMembership({ main: 120 }, ['main', 'b'], DEFAULTS)
    expect(next['b']).toBe(SUB_PANE_MIN_HEIGHT)
    expect(next['main']).toBe(120 - SUB_PANE_MIN_HEIGHT)
  })

  it('leaves an unchanged membership exactly as stored', () => {
    expect(rebalanceStackMembership({ main: 275, a: 123 }, ['main', 'a'], DEFAULTS)).toEqual({
      main: 275,
      a: 123,
    })
  })
})

/**
 * The component's own pipeline, replayed end to end: stored heights
 * are filled with defaults, fitted (phone) or clamped (desktop) into
 * the rendered heights, a drag transfers px inside that rendered
 * snapshot, the result is committed as the new stored heights, and
 * the next render starts from them. A resize that works on paper but
 * not through this loop is the defect this block exists to catch.
 */
describe('component pipeline round trips', () => {
  const KEYS3 = ['main', 'a', 'b']
  const BUDGET = 700

  function renderPhone(
    stored: Readonly<Record<string, number>> | undefined,
    keys: readonly string[],
    budget: number,
  ): Record<string, number> {
    return fitStackHeightsToTotal(fillStackHeights(stored, keys, DEFAULTS), keys, budget)
  }

  function renderDesktop(
    stored: Readonly<Record<string, number>> | undefined,
    keys: readonly string[],
  ): Record<string, number> {
    return clampStackHeights(fillStackHeights(stored, keys, DEFAULTS), keys)
  }

  function dragAndCommit(
    rendered: Readonly<Record<string, number>>,
    upper: string,
    lower: string,
    delta: number,
  ): Record<string, number> {
    return transferStackHeight(rendered, upper, lower, delta)
  }

  it('phone: main/sub boundary moves down and back up to the starting split', () => {
    const start = renderPhone(undefined, KEYS3, BUDGET)
    const grown = dragAndCommit(start, 'main', 'a', 80)
    expect(grown['main']).toBe((start['main'] ?? 0) + 80)
    expect(grown['a']).toBe((start['a'] ?? 0) - 80)
    const restored = renderPhone(grown, KEYS3, BUDGET)
    const back = dragAndCommit(restored, 'main', 'a', -80)
    expect(renderPhone(back, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: growing the sub-panes (main shrinks) and dragging back restores the split', () => {
    const start = renderPhone(undefined, KEYS3, BUDGET)
    const shrunk = dragAndCommit(start, 'main', 'a', -200)
    expect(shrunk['a']).toBe((start['a'] ?? 0) + 200)
    expect(shrunk['main']).toBe((start['main'] ?? 0) - 200)
    const restored = renderPhone(shrunk, KEYS3, BUDGET)
    expect(restored).toEqual(shrunk)
    const back = dragAndCommit(restored, 'main', 'a', 200)
    expect(renderPhone(back, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: sub/sub boundary moves both ways and round-trips', () => {
    const start = renderPhone(undefined, KEYS3, BUDGET)
    const moved = dragAndCommit(start, 'a', 'b', 80)
    expect(moved['a']).toBe((start['a'] ?? 0) + 80)
    expect(moved['b']).toBe((start['b'] ?? 0) - 80)
    const restored = renderPhone(moved, KEYS3, BUDGET)
    const back = dragAndCommit(restored, 'a', 'b', -80)
    expect(renderPhone(back, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: a drag starting with the main chart at its minimum still grows it', () => {
    const start = renderPhone({ main: 120, a: 400, b: 180 }, KEYS3, BUDGET)
    expect(start['main']).toBe(MAIN_PANE_MIN_HEIGHT)
    const grown = dragAndCommit(start, 'main', 'a', 60)
    expect(grown['main']).toBe(180)
    expect(grown['a']).toBe(340)
    const back = dragAndCommit(renderPhone(grown, KEYS3, BUDGET), 'main', 'a', -60)
    expect(renderPhone(back, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: a drag starting with a sub-pane at its minimum still grows it', () => {
    const start = renderPhone({ main: 600, a: 48, b: 52 }, KEYS3, BUDGET)
    expect(start['a']).toBe(SUB_PANE_MIN_HEIGHT)
    const grown = dragAndCommit(start, 'main', 'a', -50)
    expect(grown['a']).toBe(98)
    expect(grown['main']).toBe(550)
    const back = dragAndCommit(renderPhone(grown, KEYS3, BUDGET), 'main', 'a', 50)
    expect(renderPhone(back, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: an over-budget stored stack is fitted first, then drags both ways', () => {
    const start = renderPhone({ main: 340, a: 500, b: 400 }, KEYS3, BUDGET)
    expect((start['main'] ?? 0) + (start['a'] ?? 0) + (start['b'] ?? 0)).toBeCloseTo(BUDGET, 6)
    const down = dragAndCommit(start, 'main', 'a', 60)
    expect(down['main']).toBe((start['main'] ?? 0) + 60)
    const up = dragAndCommit(renderPhone(down, KEYS3, BUDGET), 'main', 'a', -60)
    expect(renderPhone(up, KEYS3, BUDGET)).toEqual(start)
    const subMoved = dragAndCommit(start, 'a', 'b', -45)
    expect(subMoved['b']).toBe((start['b'] ?? 0) + 45)
    const subBack = dragAndCommit(renderPhone(subMoved, KEYS3, BUDGET), 'a', 'b', 45)
    expect(renderPhone(subBack, KEYS3, BUDGET)).toEqual(start)
  })

  it('phone: a mixed sequence of drags on both handles returns to the start', () => {
    let stored: Record<string, number> = renderPhone(undefined, KEYS3, BUDGET)
    const start = stored
    stored = renderPhone(dragAndCommit(stored, 'main', 'a', -150), KEYS3, BUDGET)
    stored = renderPhone(dragAndCommit(stored, 'a', 'b', 90), KEYS3, BUDGET)
    stored = renderPhone(dragAndCommit(stored, 'a', 'b', -90), KEYS3, BUDGET)
    stored = renderPhone(dragAndCommit(stored, 'main', 'a', 150), KEYS3, BUDGET)
    expect(stored).toEqual(start)
  })

  it('desktop: both handles move both ways and round-trip', () => {
    const start = renderDesktop(undefined, KEYS3)
    const grown = dragAndCommit(start, 'main', 'a', 80)
    expect(grown['main']).toBe((start['main'] ?? 0) + 80)
    const back = dragAndCommit(renderDesktop(grown, KEYS3), 'main', 'a', -80)
    expect(renderDesktop(back, KEYS3)).toEqual(start)
    const subMoved = dragAndCommit(start, 'a', 'b', -70)
    expect(subMoved['b']).toBe((start['b'] ?? 0) + 70)
    const subBack = dragAndCommit(renderDesktop(subMoved, KEYS3), 'a', 'b', 70)
    expect(renderDesktop(subBack, KEYS3)).toEqual(start)
  })

  it('desktop: drags starting at a minimum move away from it and back', () => {
    const start = renderDesktop({ main: 120, a: 48, b: 300 }, KEYS3)
    const grownMain = dragAndCommit(start, 'main', 'a', 0)
    expect(grownMain).toEqual(start)
    const grownSub = dragAndCommit(start, 'a', 'b', 40)
    expect(grownSub['a']).toBe(88)
    const back = dragAndCommit(renderDesktop(grownSub, KEYS3), 'a', 'b', -40)
    expect(renderDesktop(back, KEYS3)).toEqual(start)
  })
})

describe('transferStackHeight below a minimum', () => {
  it('grows a below-minimum pane smoothly by the dragged amount, without a snap', () => {
    // The phone fit can leave the main chart below its minimum when
    // the budget cannot hold every minimum; a drag starting there
    // must move by the finger's delta, not jump to the minimum.
    expect(transferStackHeight({ main: 90, a: 300 }, 'main', 'a', 10)).toEqual({
      main: 100,
      a: 290,
    })
    expect(transferStackHeight({ main: 90, a: 300 }, 'main', 'a', 80)).toEqual({
      main: 170,
      a: 220,
    })
  })

  it('never shrinks a below-minimum pane further', () => {
    expect(transferStackHeight({ main: 90, a: 300 }, 'main', 'a', -40)).toEqual({
      main: 90,
      a: 300,
    })
  })
})

describe('paneStateSchema stackHeights', () => {
  const base = { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1m', chartType: 'candles' }

  it('parses a pane without heights (legacy layout)', () => {
    expect(parsePaneState(base)?.stackHeights).toBeUndefined()
  })

  it('parses stored heights keyed by stack key', () => {
    const parsed = parsePaneState({ ...base, stackHeights: { main: 300, 'inst-1': 96 } })
    expect(parsed?.stackHeights).toEqual({ main: 300, 'inst-1': 96 })
  })

  it('rejects non-positive heights', () => {
    expect(parsePaneState({ ...base, stackHeights: { main: 0 } })).toBeUndefined()
    expect(parsePaneState({ ...base, stackHeights: { main: -50 } })).toBeUndefined()
  })
})
