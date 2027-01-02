// The engine patch in patches/openpinescript+0.2.2.patch adds two
// stdlib members the engine lacked; these tests fail without it, which
// is the point: a silent patch loss would otherwise only surface when
// a filed script stops compiling in the chart.
import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { analyzeScript } from '../apps/server/src/mcp/analyze-script.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

const candles = Array.from({ length: 30 }, (_, index) => ({
  time: (1_700_000_000 + index * 14_400) * 1000,
  open: 100,
  high: 101,
  low: 99,
  close: 100.5,
  volume: 10,
}))

function run(source: string, timeframe: string): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: 'BTCUSDT',
    timeframe,
    candles,
    inputs: {},
  })
}

function firstValue(result: PineRunResult, title: string): number | undefined {
  const series = result.series.find((entry) => entry.title === title)
  const point = series?.data[0]
  return point !== null && point !== undefined && 'value' in point ? point.value : undefined
}

const inminutesSource = `//@version=5
indicator("inminutes probe")
plot(timeframe.inminutes ? 1 : 0, "inminutes")
`

const infinitySource = `//@version=5
indicator("infinity probe")
x = math.positive_infinity
y = math.negative_infinity
plot(x == math.positive_infinity ? 1 : 0, "posEq")
plot(y == math.negative_infinity ? 1 : 0, "negEq")
plot(x == math.negative_infinity ? 1 : 0, "crossEq")
plot(x != math.positive_infinity ? 1 : 0, "posNe")
plot(x > 1e308 ? 1 : 0, "posGt")
plot(y < -1e308 ? 1 : 0, "negLt")
`

describe('patched Pine stdlib members', () => {
  it('treats timeframe.inminutes as true on a minutes timeframe', () => {
    const result = run(inminutesSource, '240')
    expect(result.errors).toEqual([])
    expect(firstValue(result, 'inminutes')).toBe(1)
  })

  it('treats timeframe.inminutes as false on a daily timeframe', () => {
    const result = run(inminutesSource, '1D')
    expect(result.errors).toEqual([])
    expect(firstValue(result, 'inminutes')).toBe(0)
  })

  it('treats timeframe.inminutes as false on a seconds timeframe', () => {
    const result = run(inminutesSource, '30S')
    expect(result.errors).toEqual([])
    expect(firstValue(result, 'inminutes')).toBe(0)
  })

  it('resolves math.positive_infinity and math.negative_infinity as infinities', () => {
    const result = run(infinitySource, '240')
    expect(result.errors).toEqual([])
    expect(firstValue(result, 'posEq')).toBe(1)
    expect(firstValue(result, 'negEq')).toBe(1)
    expect(firstValue(result, 'crossEq')).toBe(0)
    expect(firstValue(result, 'posNe')).toBe(0)
    expect(firstValue(result, 'posGt')).toBe(1)
    expect(firstValue(result, 'negLt')).toBe(1)
  })

  it('compiles both members on the server analysis path', () => {
    expect(analyzeScript(inminutesSource).errors).toEqual([])
    expect(analyzeScript(infinitySource).errors).toEqual([])
  })
})
