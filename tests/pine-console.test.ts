import { describe, expect, it } from 'vitest'

import { MAX_PINE_LOG_ENTRIES, PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { buildConsoleModel } from '../apps/web/src/pine/pine-console.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

function candles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, index) => ({
    time: 1_700_000_000_000 + index * 3_600_000,
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100.5 + index,
    volume: 10,
  }))
}

function run(source: string, bars = 60): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: 'BTCUSDT',
    timeframe: '60',
    candles: candles(bars),
    inputs: {},
  })
}

const COMPILE_ERROR_SCRIPT = `//@version=5
indicator("Bad Probe", overlay=true)
plot(nosuchvar)
`

const LOG_SCRIPT = `//@version=5
indicator("Log Probe", overlay=true)
if barstate.islast
    log.info("hello from the last bar")
    log.warning("a warning")
    log.error("an error line")
plot(close)
`

const RUNTIME_ERROR_SCRIPT = `//@version=5
indicator("Boom Probe", overlay=true)
if barstate.islast
    runtime.error("boom on purpose")
plot(close)
`

describe('pine console data path', () => {
  it('surfaces a compile error with its source line', () => {
    const result = run(COMPILE_ERROR_SCRIPT)
    const errors = result.errors.filter((error) => error.severity === 'error')
    expect(errors.length).toBeGreaterThan(0)
    expect(errors[0]?.line).toBe(3)

    const model = buildConsoleModel(result)
    const entry = model.entries.find((candidate) => candidate.level === 'error')
    expect(entry?.kind).toBe('compile')
    expect(entry?.line).toBe(3)
    expect(model.errorCount).toBeGreaterThan(0)
  })

  it('carries script log output with level, bar and time', () => {
    const result = run(LOG_SCRIPT)
    expect(result.errors).toEqual([])
    expect(result.logs).toHaveLength(3)
    expect(result.logsTotal).toBe(3)
    expect(result.logsCapped).toBe(false)
    expect(result.logs[0]).toMatchObject({ level: 'info', bar: 59 })
    expect(result.logs[0]?.timeMs).toBe(1_700_000_000_000 + 59 * 3_600_000)
    expect(result.logs[1]?.level).toBe('warning')
    expect(result.logs[2]?.level).toBe('error')

    const model = buildConsoleModel(result)
    const logEntries = model.entries.filter((entry) => entry.kind === 'log')
    expect(logEntries).toHaveLength(3)
    expect(logEntries[0]?.message).toContain('hello from the last bar')
    expect(logEntries[0]?.bar).toBe(59)
    expect(model.errorCount).toBe(1)
    expect(model.warningCount).toBe(1)
  })

  it('marks a runtime error as a runtime entry, not a compile one', () => {
    const result = run(RUNTIME_ERROR_SCRIPT)
    const model = buildConsoleModel(result)
    const entry = model.entries.find((candidate) => candidate.level === 'error')
    expect(entry?.kind).toBe('runtime')
    expect(entry?.message).toContain('boom on purpose')
    expect(entry?.bar).toBe(59)
  })

  it("caps a chatty script's logs at the most recent entries", () => {
    const source = `//@version=5
indicator("Chatty Probe", overlay=true)
log.info("tick")
plot(close)
`
    const result = run(source, MAX_PINE_LOG_ENTRIES + 50)
    expect(result.logsTotal).toBe(MAX_PINE_LOG_ENTRIES + 50)
    expect(result.logsCapped).toBe(true)
    expect(result.logs).toHaveLength(MAX_PINE_LOG_ENTRIES)
    expect(result.logs[0]?.bar).toBe(50)
  })
})
