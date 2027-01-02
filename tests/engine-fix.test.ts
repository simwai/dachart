import { describe, expect, it } from 'vitest'

import { type Candle } from '../packages/shared/src/candle.interface.js'
import { derivePineSymbolInfo } from '../packages/shared/src/derive-pine-symbol-info.js'
import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineDrawingView } from '../packages/shared/src/pine-drawing-view.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { buildGraphicsItems } from '../apps/web/src/pine/script-graphics.js'

const CANDLES: Candle[] = Array.from({ length: 10 }, (_, i) => ({
  time: Date.UTC(2026, 0, 5) + i * 3_600_000,
  open: 100 + i,
  high: 101 + i,
  low: 99 + i,
  close: 100 + i,
  volume: 1,
}))

function drawing(kind: string, id: number, props: Record<string, unknown>): PineDrawingView {
  return { id, kind, props }
}

describe('F2 linefill rendering', () => {
  it('builds a zone fill from the two referenced lines', () => {
    const drawings = [
      drawing('line', 1, { x1: 0, y1: 100, x2: 5, y2: 100 }),
      drawing('line', 2, { x1: 0, y1: 90, x2: 5, y2: 90 }),
      drawing('linefill', 3, { line1: 1, line2: 2, color: '#FF000080' }),
    ]
    const built = buildGraphicsItems(drawings, [], [], CANDLES)
    const zones = built.items.filter((item) => item.kind === 'zoneFill')
    expect(zones).toHaveLength(1)
    expect(zones[0]).toMatchObject({ kind: 'zoneFill', color: '#FF000080' })
    expect(built.unrenderedKinds).toEqual([])
  })

  it('discloses a linefill whose lines are not in the drawing set', () => {
    const drawings = [drawing('linefill', 3, { line1: 41, line2: 42, color: '#FF000080' })]
    const built = buildGraphicsItems(drawings, [], [], CANDLES)
    expect(built.items.filter((item) => item.kind === 'zoneFill')).toHaveLength(0)
    expect(built.unrenderedKinds).toEqual(['linefill'])
  })

  it('does not report table as unrendered (it has its own surface)', () => {
    const built = buildGraphicsItems([drawing('table', 1, {})], [], [], CANDLES)
    expect(built.unrenderedKinds).toEqual([])
  })
})

describe('F1 polyline rendering', () => {
  it('turns engine {index, price} points into line segments with the polyline style', () => {
    const drawings = [
      drawing('polyline', 7, {
        points: [
          { index: 0, price: 100 },
          { index: 2, price: 103 },
          { index: 4, price: 101 },
        ],
        line_color: '#00FF00',
        line_width: 3,
        line_style: 'dashed',
      }),
    ]
    const built = buildGraphicsItems(drawings, [], [], CANDLES)
    const lines = built.items.filter((item) => item.kind === 'line')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatchObject({
      color: '#00FF00',
      width: 3,
      dashed: true,
      price1: 100,
      price2: 103,
    })
  })

  it('fills a closed polyline that carries a fill colour', () => {
    const drawings = [
      drawing('polyline', 7, {
        points: [
          { index: 0, price: 100 },
          { index: 2, price: 103 },
          { index: 4, price: 100 },
        ],
        closed: true,
        fill_color: '#0000FF40',
      }),
    ]
    const built = buildGraphicsItems(drawings, [], [], CANDLES)
    expect(built.items.filter((item) => item.kind === 'zoneFill')).toHaveLength(1)
  })
})

describe('F3 box text', () => {
  it('carries the box text, border and text style into the item', () => {
    const drawings = [
      drawing('box', 5, {
        left: 0,
        top: 110,
        right: 5,
        bottom: 100,
        bgcolor: '#11111122',
        border_color: '#FF0000',
        border_width: 2,
        border_style: 'dashed',
        text: 'OB',
        text_color: '#FFFFFF',
        text_size: 'normal',
        text_halign: 'center',
        text_valign: 'middle',
      }),
    ]
    const built = buildGraphicsItems(drawings, [], [], CANDLES)
    const boxes = built.items.filter((item) => item.kind === 'box')
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({
      text: 'OB',
      textColor: '#FFFFFF',
      borderWidth: 2,
      borderStyle: 'dashed',
      textSizePx: 10,
      textHAlign: 'center',
      textVAlign: 'middle',
    })
  })
})

describe('F9 label text cap and edge clamp', () => {
  it('keeps label text past the old 48-char cap', () => {
    const text = 'x'.repeat(120)
    const built = buildGraphicsItems([drawing('label', 1, { x: 2, y: 100, text })], [], [], CANDLES)
    const labels = built.items.filter((item) => item.kind === 'label')
    expect(labels).toHaveLength(1)
    expect(labels[0]).toMatchObject({ text })
  })

  it('clamps a label anchored past the last bar onto the edge bar', () => {
    const built = buildGraphicsItems(
      [drawing('label', 1, { x: 25, y: 100, text: '1h(R)' })],
      [],
      [],
      CANDLES,
    )
    const labels = built.items.filter((item) => item.kind === 'label')
    expect(labels).toHaveLength(1)
    const last = CANDLES[CANDLES.length - 1] as Candle
    expect(labels[0]).toMatchObject({ time: last.time / 1000 })
  })
})

describe('B1 syminfo derivation', () => {
  it('derives a JPY forex pair with the 0.001 mintick', () => {
    expect(derivePineSymbolInfo('USDJPY', [150.123, 150.5])).toMatchObject({
      type: 'forex',
      mintick: 0.001,
      currency: 'JPY',
      basecurrency: 'USD',
    })
  })

  it('derives a non-JPY forex pair with the 0.00001 mintick', () => {
    expect(derivePineSymbolInfo('EURUSD', [1.085])?.mintick).toBe(0.00001)
  })

  it('derives crypto from the price sample granularity', () => {
    // A tape step finer than the 0.01 default proves a finer tick.
    expect(derivePineSymbolInfo('PEPEUSDT', [0.00001234])).toMatchObject({
      type: 'crypto',
      mintick: 0.00000001,
    })
    // A tape step at or coarser than the default proves nothing: a
    // rounded feed (the corpus BTCUSDT tape prints one decimal)
    // must not coarsen the tick and shift simulated fills.
    expect(derivePineSymbolInfo('BTCUSDT', [50123.45, 50100.1])?.mintick).toBeUndefined()
    expect(derivePineSymbolInfo('BTCUSDT', [83592.6])?.mintick).toBeUndefined()
    expect(derivePineSymbolInfo('BTCUSDT', [50123.45])?.type).toBe('crypto')
  })

  it('strips the exchange prefix and the perpetual suffix', () => {
    expect(derivePineSymbolInfo('BINANCE:BTCUSDT.P', [100.5])?.type).toBe('crypto')
    expect(derivePineSymbolInfo('BTC/USDT', [100.5])).toMatchObject({
      type: 'crypto',
      currency: 'USDT',
      basecurrency: 'BTC',
    })
  })

  it('falls back to stock for a plain ticker', () => {
    expect(derivePineSymbolInfo('AAPL', [230.5])).toEqual({ type: 'stock' })
  })
})

const RUN_CANDLES: PineCandle[] = Array.from({ length: 5 }, (_, i) => ({
  time: Date.UTC(2026, 0, 5) + i * 3_600_000,
  open: 150,
  high: 151,
  low: 149,
  close: 150,
  volume: 1,
}))

describe('runner integration', () => {
  it('B1: syminfo.mintick reaches the script (USDJPY -> 0.001)', () => {
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: '//@version=6\nindicator("t")\nplot(syminfo.mintick == 0.001 ? 1 : 0)\n',
      symbol: 'USDJPY',
      timeframe: '60',
      candles: RUN_CANDLES,
      inputs: {},
    })
    expect(result.errors).toEqual([])
    const values = (result.series[0]?.data ?? []).map((point) => point.value)
    expect(values.every((value) => value === 1)).toBe(true)
  })

  it('F6: inline and confirm reach the input views', () => {
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source:
        '//@version=6\nindicator("t")\na = input.int(1, "A", inline="row")\nb = input.int(2, "B", inline="row")\nt = input.time(0, "T", confirm=true)\nplot(close)\n',
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles: RUN_CANDLES,
      inputs: {},
    })
    expect(result.errors).toEqual([])
    expect(result.inputs[0]?.inline).toBe('row')
    expect(result.inputs[1]?.inline).toBe('row')
    expect(result.inputs[2]?.confirm).toBe(true)
  })

  it('untyped v4 input() with a boolean defval surfaces as a bool view, not a 0/1 float', () => {
    // The Pivot Point SuperTrend free-pack script declares its
    // Show-* toggles exactly like this; the engine reports them as
    // type "float" with a boolean default, and the settings sheet
    // rendered a 0/1 number field until toInputView trusted the
    // value's own type.
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source:
        '//@version=4\nstrategy("t")\nshowx = input(defval = false, title = "Show X")\nshowy = input(defval = true, title = "Show Y")\nlen = input(defval = 2, title = "Len", minval = 1)\nplot(showx or showy ? close : len)\n',
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles: RUN_CANDLES,
      inputs: {},
    })
    expect(result.errors).toEqual([])
    expect(result.inputs[0]).toMatchObject({
      title: 'Show X',
      type: 'bool',
      defaultValue: false,
      currentValue: false,
    })
    expect(result.inputs[1]).toMatchObject({
      title: 'Show Y',
      type: 'bool',
      defaultValue: true,
      currentValue: true,
    })
    expect(result.inputs[2]).toMatchObject({ title: 'Len', defaultValue: 2 })
    expect(result.inputs[2]?.type).not.toBe('bool')
  })

  it('B2: the drawings slice keeps the newest objects', () => {
    // 300 lines + 300 labels interleaved on the last bar: the
    // engine's own per-kind caps (500 each) let all 600 through, so
    // the runner's 500 cap is the one that has to choose — and it
    // must drop the OLDEST 100, not the newest.
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: `//@version=6
indicator("t", max_lines_count=500, max_labels_count=500)
if barstate.islast
    for i = 0 to 299
        line.new(time, i * 10, time + 3600000, i * 10, xloc.bar_time)
        label.new(time, i * 10, str.tostring(i))
plot(close)
`,
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles: RUN_CANDLES,
      inputs: {},
    })
    expect(result.errors).toEqual([])
    expect(result.drawingsTotal).toBe(600)
    expect(result.drawings).toHaveLength(500)
    const lines = result.drawings.filter((item) => item.kind === 'line')
    const labels = result.drawings.filter((item) => item.kind === 'label')
    expect(lines).toHaveLength(250)
    expect(labels).toHaveLength(250)
    const tops = lines.map((item) => Number(item.props['y1']))
    expect(Math.min(...tops)).toBe(500)
    expect(Math.max(...tops)).toBe(2990)
    const texts = labels.map((item) => String(item.props['text']))
    expect(texts).not.toContain('0')
    expect(texts).toContain('299')
  })
})
