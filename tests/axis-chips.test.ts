import { describe, expect, it } from 'vitest'
import type { IChartApi } from 'lightweight-charts'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineSeriesView } from '../packages/shared/src/pine-series-view.interface.js'
import { chipTextColor, layoutAxisChips } from '../apps/web/src/pine/axis-chips.js'
import { PlotSeriesManager } from '../apps/web/src/pine/plot-series-manager.js'
import type { SeriesScaleAssignment } from '../apps/web/src/pine/series-scale-assignment.interface.js'

describe('layoutAxisChips', () => {
  it('fans five clustered last values into non-overlapping chips inside the pane', () => {
    // The CM_MacD failure: five plots whose last values sit within a
    // few px of each other. The native chips painted them over one
    // another; the layout must keep every chip visible, separated
    // and inside the pane.
    const placed = layoutAxisChips([72, 74, 76, 78, 80], 150)
    expect(placed).toHaveLength(5)
    expect(placed.every((chip) => chip.visible)).toBe(true)
    const tops = placed.map((chip) => chip.top).sort((a, b) => a - b)
    for (const top of tops) {
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top + 16).toBeLessThanOrEqual(150)
    }
    for (let index = 1; index < tops.length; index += 1) {
      // Chip height 16 plus the tag rule's 1px gap: no two chips may
      // come closer than that.
      expect((tops[index] as number) - (tops[index - 1] as number)).toBeGreaterThanOrEqual(17)
    }
  })

  it("leaves an unclustered chip on its value's coordinate", () => {
    expect(layoutAxisChips([75], 150)).toEqual([{ top: 67, visible: true }])
  })
})

describe('chipTextColor', () => {
  it('puts dark text on light chips and light text on dark chips', () => {
    expect(chipTextColor('#f5d90a')).toBe('#131722')
    expect(chipTextColor('#1f4e79')).toBe('#ffffff')
  })
})

// A recording stand-in for the chart library: the manager only ever
// calls addSeries / removeSeries and setData on what it created.
interface RecordedSeries {
  options: Record<string, unknown>
  data: unknown
}

function fakeChart(): { chart: IChartApi; created: RecordedSeries[] } {
  const created: RecordedSeries[] = []
  const chart = {
    addSeries: (_definition: unknown, options: Record<string, unknown>) => {
      const record: RecordedSeries = { options, data: undefined }
      created.push(record)
      return {
        setData: (data: unknown) => {
          record.data = data
        },
        applyOptions: () => {},
      }
    },
    removeSeries: () => {},
  }
  return { chart: chart as unknown as IChartApi, created }
}

function candle(timeMs: number, close: number): PineCandle {
  return { time: timeMs, open: close, high: close + 1, low: close - 1, close, volume: 1 }
}

const CANDLES: PineCandle[] = [candle(1_000, 100), candle(2_000, 101), candle(3_000, 102)]

function lineView(id: string, lastValue: number): PineSeriesView {
  return {
    id,
    title: id,
    type: 'line',
    pane: 'panel',
    data: [{ value: lastValue - 1 }, { value: lastValue - 0.5 }, { value: lastValue }],
  }
}

const OWNER: SeriesScaleAssignment = {
  priceScaleId: 'right',
  followsPaneSide: false,
  lastValueVisible: true,
  excludeFromAutoscale: false,
}

const FOREIGN: SeriesScaleAssignment = {
  priceScaleId: 'right',
  followsPaneSide: false,
  lastValueVisible: false,
  excludeFromAutoscale: true,
}

describe('PlotSeriesManager custom axis chips', () => {
  // The screenshot's five CM_MacD last values, plus one foreign plot
  // that never earns a chip.
  const lastValues = [884.85, 74.41, 0, -87.7, -162.11]
  const views = lastValues.map((value, index) => lineView(`plot-${index}`, value))
  const foreign = lineView('foreign', 42)
  const assignments = new Map<PineSeriesView, SeriesScaleAssignment>([
    ...views.map((view) => [view, OWNER] as const),
    [foreign, FOREIGN] as const,
  ])

  it("turns the native chips off and reports every chip-earning plot's last value", () => {
    const { chart, created } = fakeChart()
    const manager = new PlotSeriesManager(chart, () => undefined, { customAxisChips: true })
    const result = manager.setSeries([...views, foreign], CANDLES, assignments)

    expect(created).toHaveLength(6)
    expect(created.every((entry) => entry.options['lastValueVisible'] === false)).toBe(true)
    expect(result.axisChips.map((chip) => chip.value)).toEqual(lastValues)
    expect(result.axisChips.map((chip) => chip.color)).toEqual([
      '#9a8ac6',
      '#5ca89d',
      '#c58b93',
      '#8fa3c7',
      '#b5a642',
    ])
  })

  it('keeps the native chips and reports no custom chips outside the sub-pane mode', () => {
    const { chart, created } = fakeChart()
    const manager = new PlotSeriesManager(chart, () => undefined)
    const result = manager.setSeries(views, CANDLES, assignments)

    expect(created.every((entry) => entry.options['lastValueVisible'] === true)).toBe(true)
    expect(result.axisChips).toEqual([])
  })
})
