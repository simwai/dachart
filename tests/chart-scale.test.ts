import { describe, expect, it } from 'vitest'

import { parseLayoutState } from '../packages/shared/src/layout.js'
import {
  formatCountdown,
  formatDayTick,
  formatFullDate,
  formatTimeLabel,
  lastValueVisibility,
  resolveScaleSettings,
  visibleExtremes,
} from '../apps/web/src/utils/chart/chart-scale.js'

// 1997-09-29 was a Monday; mid-day UTC keeps every zone on that date.
const MONDAY = new Date(Date.UTC(1997, 8, 29, 12, 0, 0))

describe('resolveScaleSettings', () => {
  it('applies the TradingView defaults when nothing is stored', () => {
    expect(resolveScaleSettings(undefined)).toEqual({
      mode: 'regular',
      auto: true,
      inverted: false,
      side: 'right',
      timeZone: 'utc',
      countdown: true,
      lastValue: 'value-line',
      highLow: 'hidden',
      weekday: true,
      dateFormat: 'weekday-slash',
      timeFormat: '24h',
    })
  })

  it('passes stored values through and defaults the rest', () => {
    expect(
      resolveScaleSettings({ side: 'left', countdown: false, dateFormat: 'iso' }),
    ).toMatchObject({ side: 'left', countdown: false, dateFormat: 'iso', weekday: true })
  })
})

describe('lastValueVisibility', () => {
  it('maps each mode to the series options it stands for', () => {
    expect(lastValueVisibility('value-line')).toEqual({
      lastValueVisible: true,
      priceLineVisible: true,
    })
    expect(lastValueVisibility('value')).toEqual({
      lastValueVisible: true,
      priceLineVisible: false,
    })
    expect(lastValueVisibility('line')).toEqual({
      lastValueVisible: false,
      priceLineVisible: true,
    })
    expect(lastValueVisibility('hidden')).toEqual({
      lastValueVisible: false,
      priceLineVisible: false,
    })
  })
})

describe('date and time labels', () => {
  it('formats a full date in each format, weekday only on request', () => {
    expect(formatFullDate(MONDAY, 'weekday-slash', true, 'utc')).toBe('Mon 29/09/1997')
    expect(formatFullDate(MONDAY, 'weekday-slash', false, 'utc')).toBe('29/09/1997')
    expect(formatFullDate(MONDAY, 'text', false, 'utc')).toBe('29 Sept 1997')
    expect(formatFullDate(MONDAY, 'iso', false, 'utc')).toBe('1997-09-29')
    expect(formatFullDate(MONDAY, 'dot', false, 'utc')).toBe('29.09.1997')
  })

  it('formats day ticks in each format', () => {
    expect(formatDayTick(MONDAY, 'weekday-slash', true, 'utc')).toBe('Mon 29/09')
    expect(formatDayTick(MONDAY, 'weekday-slash', false, 'utc')).toBe('29/09')
    expect(formatDayTick(MONDAY, 'text', true, 'utc')).toBe('Mon 29 Sept')
    expect(formatDayTick(MONDAY, 'text', false, 'utc')).toBe('29 Sept')
    expect(formatDayTick(MONDAY, 'iso', false, 'utc')).toBe('09-29')
    expect(formatDayTick(MONDAY, 'dot', false, 'utc')).toBe('29.09.')
  })

  it('formats times in 24h and 12h cycles', () => {
    const afternoon = new Date(Date.UTC(2026, 0, 1, 14, 5, 9))
    expect(formatTimeLabel(afternoon, '24h', false, 'utc')).toBe('14:05')
    expect(formatTimeLabel(afternoon, '24h', true, 'utc')).toBe('14:05:09')
    expect(formatTimeLabel(afternoon, '12h', false, 'utc')).toMatch(/^02:05\s?[pP][mM]$/)
  })
})

describe('formatCountdown', () => {
  it('renders minutes and seconds under an hour', () => {
    expect(formatCountdown(59_000)).toBe('00:59')
    expect(formatCountdown(3_599_000)).toBe('59:59')
  })

  it('renders hours above an hour and clamps negatives', () => {
    expect(formatCountdown(3_600_000)).toBe('1:00:00')
    expect(formatCountdown(7_425_000)).toBe('2:03:45')
    expect(formatCountdown(-5_000)).toBe('00:00')
  })
})

describe('visibleExtremes', () => {
  const bars = [
    { high: 10, low: 5 },
    { high: 20, low: 8 },
    { high: 15, low: 2 },
    { high: 12, low: 9 },
  ]

  it('takes the extremes of the covered bars', () => {
    expect(visibleExtremes(bars, 1, 2)).toEqual({ high: 20, low: 2 })
  })

  it('widens fractional indices to the bars they touch', () => {
    expect(visibleExtremes(bars, 0.4, 1.2)).toEqual({ high: 20, low: 5 })
  })

  it('clamps indices outside the loaded bars', () => {
    expect(visibleExtremes(bars, -10, 99)).toEqual({ high: 20, low: 2 })
  })

  it('is undefined without bars or without overlap', () => {
    expect(visibleExtremes([], 0, 3)).toBeUndefined()
    expect(visibleExtremes(bars, 10, 12)).toBeUndefined()
  })
})

describe('pane scale schema', () => {
  const paneWithScale = (
    scale: unknown,
  ): {
    panes: Array<{
      symbolId: string
      source: string
      timeframe: string
      chartType: string
      scale: unknown
    }>
  } => ({
    panes: [
      {
        symbolId: 'BTCUSDT',
        source: 'bybit',
        timeframe: '4h',
        chartType: 'candles',
        scale,
      },
    ],
  })

  it('round-trips the scale-and-lines fields', () => {
    const scale = {
      countdown: false,
      lastValue: 'line',
      highLow: 'value-line',
      weekday: false,
      dateFormat: 'iso',
      timeFormat: '12h',
      side: 'left',
    }
    const parsed = parseLayoutState(paneWithScale(scale))
    expect(parsed?.panes[0]?.scale).toEqual(scale)
  })

  it('still parses layouts written before the fields existed', () => {
    const parsed = parseLayoutState(paneWithScale({ mode: 'logarithmic', side: 'left' }))
    expect(parsed?.panes[0]?.scale).toEqual({ mode: 'logarithmic', side: 'left' })
  })

  it('rejects values outside the enums', () => {
    expect(parseLayoutState(paneWithScale({ lastValue: 'bogus' }))).toBeUndefined()
    expect(parseLayoutState(paneWithScale({ dateFormat: 'bogus' }))).toBeUndefined()
  })
})
