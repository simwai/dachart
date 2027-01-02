import { describe, expect, it } from 'vitest'

import { type PinePoint } from '../packages/shared/src/pine-point.type.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineSeriesView } from '../packages/shared/src/pine-series-view.interface.js'
import { buildLegendValues, firstStudyError } from '../apps/web/src/pine/study-legend.js'

function series(overrides: Partial<PineSeriesView> = {}): PineSeriesView {
  return {
    id: 's-1',
    title: 'EMA',
    type: 'line',
    pane: 'main',
    data: [],
    ...overrides,
  }
}

describe('buildLegendValues', () => {
  it('takes the last plotted value of a line series', () => {
    const values = buildLegendValues([
      series({ color: '#ff0000', data: [{ value: 1.5 }, { value: 2.25 }] }),
    ])
    expect(values).toEqual([{ title: 'EMA', text: '2.25', color: '#ff0000' }])
  })

  it('skips trailing empty points to reach the last real value', () => {
    const data: PinePoint[] = [{ value: 48.123 }, null, null]
    expect(buildLegendValues([series({ data })])).toEqual([
      { title: 'EMA', text: '48.12', color: undefined },
    ])
  })

  it("reads a candle plot's close and falls back to the point's colour", () => {
    const values = buildLegendValues([
      series({
        type: 'candle',
        data: [{ open: 1, high: 3, low: 0.5, close: 2.5, color: '#00ff00' }],
      }),
    ])
    expect(values).toEqual([{ title: 'EMA', text: '2.50', color: '#00ff00' }])
  })

  it('skips plots with no number to show', () => {
    const values = buildLegendValues([
      series({ id: 'm', type: 'marker', data: [{ value: 1 }] }),
      series({ id: 'b', type: 'bgcolor', data: [{ color: '#123456' }] }),
      series({ id: 'e', type: 'line', data: [null, null] }),
    ])
    expect(values).toEqual([])
  })

  it('keeps one value per numeric plot, in plot order', () => {
    const values = buildLegendValues([
      series({ id: 'a', title: 'Fast', data: [{ value: 10 }] }),
      series({ id: 'b', title: 'Slow', data: [{ value: 9.5 }] }),
    ])
    expect(values.map((value) => value.title)).toEqual(['Fast', 'Slow'])
    expect(values.map((value) => value.text)).toEqual(['10.00', '9.50'])
  })
})

describe('firstStudyError', () => {
  function resultWith(errors: PineRunResult['errors']): PineRunResult {
    return { errors } as unknown as PineRunResult
  }

  it("returns the first hard error's message", () => {
    const result = resultWith([
      { phase: 'runtime', message: 'just a warning', severity: 'warning' },
      { phase: 'runtime', message: 'index out of bounds', severity: 'error' },
      { phase: 'runtime', message: 'second error', severity: 'error' },
    ])
    expect(firstStudyError(result)).toBe('index out of bounds')
  })

  it('stays silent for warnings and clean runs', () => {
    expect(
      firstStudyError(resultWith([{ phase: 'runtime', message: 'careful', severity: 'warning' }])),
    ).toBeUndefined()
    expect(firstStudyError(resultWith([]))).toBeUndefined()
  })
})
