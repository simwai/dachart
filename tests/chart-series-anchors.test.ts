import { describe, expect, it } from 'vitest'
import type { IChartApi } from 'lightweight-charts'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineSeriesView } from '../packages/shared/src/pine-series-view.interface.js'
import { PlotSeriesManager } from '../apps/web/src/pine/plot-series-manager.js'

// A recording stand-in for the chart library: the manager only ever
// calls addSeries / removeSeries and setData on what it created.
interface RecordedSeries {
  data: unknown
}
function fakeChart(): { chart: IChartApi; created: RecordedSeries[] } {
  const created: RecordedSeries[] = []
  const chart = {
    addSeries: () => {
      const record: RecordedSeries = { data: undefined }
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

function lineView(id: string, values: readonly number[]): PineSeriesView {
  return {
    id,
    title: id,
    type: 'line',
    pane: 'main',
    data: values.map((value) => ({ value })),
  }
}

describe('PlotSeriesManager per-view candle alignment', () => {
  // Two instances on one pane whose runs hold different candle
  // arrays: the first applied before a backfill (3 bars), the second
  // after (4 bars, offset by half a step). Every series must align
  // to its own run's bars.
  const candlesA = [candle(1_000_000, 10), candle(2_000_000, 11), candle(3_000_000, 12)]
  const candlesB = [
    candle(500_000, 20),
    candle(1_500_000, 21),
    candle(2_500_000, 22),
    candle(3_500_000, 23),
  ]
  const viewA = lineView('a', [10, 11, 12])
  const viewB = lineView('b', [20, 21, 22, 23])
  const labelB: PineSeriesView = {
    id: 'b-label',
    title: 'B label',
    type: 'marker',
    pane: 'main',
    style: 'labelup',
    location: 'belowbar',
    text: 'Buy',
    data: [null, null, null, { value: 1 }],
  }

  it("aligns each merged series and its labels to its own run's candles", () => {
    const { chart, created } = fakeChart()
    const manager = new PlotSeriesManager(chart, () => undefined)
    const byView = new Map<PineSeriesView, readonly PineCandle[]>([
      [viewA, candlesA],
      [viewB, candlesB],
      [labelB, candlesB],
    ])
    const result = manager.setSeries([viewA, viewB, labelB], candlesA, undefined, byView)

    const lineData = created.map(
      (entry) => entry.data as ReadonlyArray<{ time: number; value?: number }>,
    )
    expect(lineData[0]?.map((point) => point.time)).toEqual([1000, 2000, 3000])
    expect(lineData[1]?.map((point) => point.time)).toEqual([500, 1500, 2500, 3500])
    // The label sits on B's own last bar (3500s, anchored at its low),
    // not on the first instance's axis, where index 3 has no bar at
    // all and the label would drop or land on a namesake index.
    expect(result.markerLabels).toHaveLength(1)
    expect(result.markerLabels[0]).toMatchObject({ time: 3500, price: 22 })
  })

  it("without per-view candles the second run's label falls off the shared axis", () => {
    const { chart } = fakeChart()
    const manager = new PlotSeriesManager(chart, () => undefined)
    const result = manager.setSeries([viewA, viewB, labelB], candlesA)
    // Index 3 does not exist in the first instance's 3-bar array, so
    // the label has no anchor candle and is dropped — the drift/loss
    // the per-view map fixes.
    expect(result.markerLabels).toHaveLength(0)
  })
})
