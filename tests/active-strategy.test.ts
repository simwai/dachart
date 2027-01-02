import { describe, expect, it } from 'vitest'

import {
  activeStrategyStorageKey,
  parseActiveStrategyPick,
  serializeActiveStrategyPick,
  strategyEntryKey,
  strategyLabelsSuppressed,
  withoutStrategyLabels,
} from '../apps/web/src/pine/active-strategy.js'
import { type GraphicsItem } from '../apps/web/src/pine/graphics-item.type.js'

describe('active strategy pick storage', () => {
  it('keys the record by layout', () => {
    expect(activeStrategyStorageKey('layout-7')).toBe('dachart.activeStrategy.layout-7')
  })

  it('round-trips a pick', () => {
    expect(parseActiveStrategyPick(serializeActiveStrategyPick('0:abc'))).toBe('0:abc')
  })

  it('reads absent and malformed records as no pick', () => {
    expect(parseActiveStrategyPick(null)).toBeUndefined()
    expect(parseActiveStrategyPick('not json')).toBeUndefined()
    expect(parseActiveStrategyPick('{}')).toBeUndefined()
    expect(parseActiveStrategyPick('{"strategyKey":""}')).toBeUndefined()
    expect(parseActiveStrategyPick('{"strategyKey":4}')).toBeUndefined()
  })
})

describe('strategyEntryKey', () => {
  it('joins pane and instance the way the tester entries are keyed', () => {
    expect(strategyEntryKey(2, 'inst-1')).toBe('2:inst-1')
  })
})

describe('strategyLabelsSuppressed', () => {
  it('never suppresses the active strategy itself', () => {
    expect(strategyLabelsSuppressed('0:a', 'strategy', '0:a')).toBe(false)
  })

  it('suppresses every other strategy while one is active', () => {
    expect(strategyLabelsSuppressed('0:b', 'strategy', '0:a')).toBe(true)
    expect(strategyLabelsSuppressed('1:a', 'strategy', '0:a')).toBe(true)
  })

  it('never suppresses indicators', () => {
    expect(strategyLabelsSuppressed('0:b', 'indicator', '0:a')).toBe(false)
    expect(strategyLabelsSuppressed('0:b', undefined, '0:a')).toBe(false)
  })

  it('suppresses nothing while no active strategy is resolved', () => {
    expect(strategyLabelsSuppressed('0:b', 'strategy', undefined)).toBe(false)
  })
})

describe('withoutStrategyLabels', () => {
  const line: GraphicsItem = {
    kind: 'line',
    time1: 1,
    price1: 2,
    time2: 3,
    price2: 4,
    color: '#fff',
    width: 1,
    dashed: false,
    extendRight: false,
  }
  const fill: GraphicsItem = { kind: 'fill', time: 1, price1: 2, price2: 3, color: '#fff' }
  const label: GraphicsItem = {
    kind: 'label',
    time: 1,
    price: 2,
    text: 'note',
    color: '#fff',
    textColor: '#000',
    style: 'label_up',
    sizePx: 9,
  }
  const markerLabel: GraphicsItem = {
    kind: 'markerLabel',
    time: 1,
    price: 2,
    placement: 'above',
    text: 'Buy',
    color: '#fff',
    textColor: '#000',
    sizePx: 9,
  }

  it('drops label items and keeps the geometry', () => {
    expect(withoutStrategyLabels([line, label, fill, markerLabel])).toEqual([line, fill])
  })

  it('keeps a label-free list untouched in content', () => {
    expect(withoutStrategyLabels([line, fill])).toEqual([line, fill])
  })
})
