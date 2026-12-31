import { describe, expect, it } from 'vitest'

import { parseLayoutState, studiesOfPane } from '../packages/shared/src/layout.js'
import { EXAMPLE_LAYOUTS } from '../apps/web/src/utils/examples/example-layouts'
import { EMA_50_200_EXAMPLE, SAMPLE_SCRIPTS } from '../apps/web/src/pine/sample-scripts'

describe('EMA 50/200 example script', () => {
  it('is offered as a built-in sample', () => {
    expect(SAMPLE_SCRIPTS).toContain(EMA_50_200_EXAMPLE)
    expect(EMA_50_200_EXAMPLE.name).toContain('Example')
  })

  it('is the textbook 50/200 crossover, long-only by default', () => {
    const { source } = EMA_50_200_EXAMPLE
    expect(source).toContain('strategy("EMA 50/200"')
    expect(source).toContain('input.int(50, "Fast EMA length"')
    expect(source).toContain('input.int(200, "Slow EMA length"')
    expect(source).toContain('input.string("Long only", "Direction"')
    expect(source).toContain('ta.crossover(fast, slow)')
    expect(source).toContain('ta.crossunder(fast, slow)')
    expect(source).toContain('strategy.entry("Long", strategy.long)')
    expect(source).toContain('strategy.close("Long"')
    expect(source).toContain('plot(fast, "EMA 50"')
    expect(source).toContain('plot(slow, "EMA 200"')
  })

  it('contains no repainting constructs', () => {
    const { source } = EMA_50_200_EXAMPLE
    // No higher-timeframe or future data, no lookahead flags, no
    // intrabar fills: orders rest on the engine's next-bar-open fill.
    expect(source).not.toContain('request.security')
    expect(source).not.toContain('lookahead')
    expect(source).not.toContain('process_orders_on_close=true')
    expect(source).not.toContain('calc_on_every_tick')
  })
})

describe('EMA 50/200 example layout', () => {
  const example = EXAMPLE_LAYOUTS.find((entry) => entry.id === 'ema-50-200-btcusdc-4h')

  it('exists and carries the BTCUSDC 4h note', () => {
    expect(example).toBeDefined()
    expect(example?.name).toBe('EMA 50/200 — BTCUSDC 4h')
    expect(example?.note).toContain('BTCUSDC 4h')
  })

  it('is a valid layout state: one BTCUSDC 4h pane with the strategy applied', () => {
    expect(example).toBeDefined()
    if (!example) {
      return
    }
    expect(parseLayoutState(example.state)).toBeDefined()
    expect(example.state.panes).toHaveLength(1)
    const pane = example.state.panes[0]
    expect(pane?.symbolId).toBe('BTCUSDC')
    expect(pane?.source).toBe('bybit')
    expect(pane?.timeframe).toBe('4h')
    const studies = pane ? studiesOfPane(pane) : []
    expect(studies).toHaveLength(1)
    // The embedded study is the sample itself, not a copy that can drift.
    expect(studies[0]?.name).toBe(EMA_50_200_EXAMPLE.name)
    expect(studies[0]?.source).toBe(EMA_50_200_EXAMPLE.source)
  })
})
