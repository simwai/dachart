import { describe, expect, it } from 'vitest'

import { buildTesterStrategyMenu } from '../apps/web/src/pine/tester-strategy-menu.js'
import { type TesterStrategyOption } from '../apps/web/src/pine/tester-strategy-option.interface.js'

const OPTIONS: readonly TesterStrategyOption[] = [
  { key: '0:ema', name: 'EMA Cross Strategy' },
  { key: '0:rsi', name: 'RSI Reversion With A Rather Long Strategy Name' },
  { key: '1:macd', name: 'MACD Trend' },
]

describe('buildTesterStrategyMenu', () => {
  it('offers the menu when several strategies share the chart', () => {
    const model = buildTesterStrategyMenu(OPTIONS, '0:rsi')
    expect(model.showMenu).toBe(true)
    expect(model.items.map((item) => item.key)).toEqual(['0:ema', '0:rsi', '1:macd'])
  })

  it('names the picked strategy and marks only its item active', () => {
    const model = buildTesterStrategyMenu(OPTIONS, '0:rsi')
    expect(model.active).toEqual({
      key: '0:rsi',
      name: 'RSI Reversion With A Rather Long Strategy Name',
    })
    expect(model.items.map((item) => item.isActive)).toEqual([false, true, false])
  })

  it('keeps every name in full, however long', () => {
    const model = buildTesterStrategyMenu(OPTIONS, '0:ema')
    expect(model.items[1]?.name).toBe('RSI Reversion With A Rather Long Strategy Name')
  })

  it('falls back to the first strategy when the pick has left the chart', () => {
    const model = buildTesterStrategyMenu(OPTIONS, '0:removed')
    expect(model.active?.key).toBe('0:ema')
    expect(model.items.map((item) => item.isActive)).toEqual([true, false, false])
  })

  it('falls back to the first strategy when nothing was ever picked', () => {
    const model = buildTesterStrategyMenu(OPTIONS, undefined)
    expect(model.active?.key).toBe('0:ema')
  })

  it('shows the menu for a lone strategy too, so the name is always the dropdown', () => {
    const model = buildTesterStrategyMenu([OPTIONS[0] as TesterStrategyOption], '0:ema')
    expect(model.showMenu).toBe(true)
    expect(model.active?.key).toBe('0:ema')
    expect(model.items).toHaveLength(1)
    expect(model.items[0]?.isActive).toBe(true)
  })

  it('has no active strategy and no menu when the chart carries none', () => {
    const model = buildTesterStrategyMenu([], undefined)
    expect(model.showMenu).toBe(false)
    expect(model.active).toBeUndefined()
    expect(model.items).toEqual([])
  })
})
