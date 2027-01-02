/**
 * The paper-trading benchmark harness (spec §6.5): the numbers the
 * capacity model and the launch caps are derived from, measured
 * instead of assumed. It runs the real service and evaluator
 * in-process against an in-memory candle source — the warm-cache
 * case, where the series is already held and the cost is the engine
 * run plus the booking. Cold-cache market-data latency is the candle
 * store's own profile, not this harness's claim.
 *
 * Shape: N instances (default 200, the launch global cap) spread
 * over the reference scripts x the launch timeframes, grouped the
 * way production groups them (same script, symbol, timeframe,
 * inputs and properties share one run). Two full evaluation ticks
 * are timed, plus the pure engine cost per group over the full
 * warmup window.
 *
 * Run: npm run bench:paper
 * Knobs: PAPER_BENCH_INSTANCES, PAPER_BENCH_BARS.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'

import { err, ok, type Result } from 'super-result'

import type { FundingRatePoint } from '../packages/shared/src/api-types.js'
import { timeframeMs } from '../packages/shared/src/candle-helpers.js'
import { type Candle } from '../packages/shared/src/candle.interface.js'
import { HttpProblem } from '../apps/server/src/http/errors.js'
import { createPaperDatabase, migratePaperDatabase } from '../apps/server/src/paper/paper-db.js'
import { PaperInstanceEntity } from '../apps/server/src/paper/paper-entities.js'
import { PaperEvaluator } from '../apps/server/src/paper/paper-evaluator.js'
import { runStrategy } from '../apps/server/src/paper/paper-runner.js'
import { PaperService } from '../apps/server/src/paper/paper-service.js'

const INSTANCE_COUNT = Number(process.env['PAPER_BENCH_INSTANCES'] ?? 200)
const BAR_COUNT = Number(process.env['PAPER_BENCH_BARS'] ?? 1000)
const TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const
const END_MS = 1_700_000_000_000

const EMA_CROSS = `//@version=5
strategy("Bench EMA Cross", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)
`

const RSI_REVERSION = `//@version=5
strategy("Bench RSI Reversion", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
r = ta.rsi(close, 14)
if ta.crossover(r, 30)
    strategy.entry("Long", strategy.long)
if ta.crossunder(r, 70)
    strategy.entry("Short", strategy.short)
`

const HEAVY = `//@version=5
strategy("Bench Heavy Multi", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
e1 = ta.ema(close, 9)
e2 = ta.ema(close, 21)
e3 = ta.ema(close, 55)
e4 = ta.sma(close, 100)
e5 = ta.sma(close, 200)
[macdLine, signalLine, _] = ta.macd(close, 12, 26, 9)
stoch = ta.stoch(close, high, low, 14)
rsiV = ta.rsi(close, 14)
atrV = ta.atr(14)
[bbMid, bbUp, bbLo] = ta.bb(close, 20, 2.0)
trend = e1 > e2 and e2 > e3 and close > e4 and close > e5 and macdLine > signalLine
pullback = stoch < 25 and rsiV < 40 and close < bbLo + 0.25 * (bbUp - bbLo)
volatile = atrV > ta.sma(atrV, 50)
if trend and pullback and volatile
    strategy.entry("Long", strategy.long)
if ta.crossunder(e1, e2)
    strategy.close("Long")
`

const SCRIPTS = [
  { id: 1, name: 'Bench EMA Cross', source: EMA_CROSS },
  { id: 2, name: 'Bench RSI Reversion', source: RSI_REVERSION },
  { id: 3, name: 'Bench Heavy Multi', source: HEAVY },
] as const

function fixtureCandles(timeframe: string, bars: number): Candle[] {
  const step = timeframeMs(timeframe) as number
  const end = END_MS - (END_MS % step)
  const candles: Candle[] = []
  for (let i = 0; i < bars; i += 1) {
    const close = 100 + 22 * Math.sin(i / 16) + i * 0.03
    const open = i === 0 ? close : (candles[i - 1] as Candle).close
    candles.push({
      timeMs: end - (bars - 1 - i) * step,
      open,
      high: Math.max(open, close) + 0.4,
      low: Math.min(open, close) - 0.4,
      close,
      volume: 1000 + i,
      symbolId: 'BTCUSDT',
      timeframe,
      source: 'bybit',
    })
  }
  return candles
}

const seriesByTimeframe = new Map<string, readonly Candle[]>(
  TIMEFRAMES.map((timeframe) => [timeframe, fixtureCandles(timeframe, BAR_COUNT)]),
)

const candleSource = {
  async cryptoHistory(
    _symbolId: string,
    timeframe: string,
  ): Promise<Result<readonly Candle[], Error>> {
    const series = seriesByTimeframe.get(timeframe)
    return series === undefined ? err(new Error(`no fixture for ${timeframe}`)) : ok(series)
  },
}

const fundingSource = {
  async history(): Promise<Result<readonly FundingRatePoint[], Error>> {
    return ok([])
  },
}

const scriptSource = {
  async getScript(_userId: number, scriptId: number) {
    const script = SCRIPTS.find((entry) => entry.id === scriptId)
    if (script === undefined) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    return ok({ name: script.name, source: script.source })
  },
}

function percentile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.floor(q * sorted.length))
  return sorted[index] as number
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'dachart-paper-bench-'))
  const db = createPaperDatabase(`file:${join(dir, 'paper.db')}`)
  await migratePaperDatabase(db)
  try {
    const service = new PaperService(db, scriptSource, {
      maxRunningPerUser: 5,
      maxInstancesPerUser: 25,
      maxRunningGlobal: Math.max(200, INSTANCE_COUNT),
      warmupBars: BAR_COUNT,
    })
    const evaluator = new PaperEvaluator(service, candleSource, fundingSource, {
      tickMs: 30_000,
      warmupBars: BAR_COUNT,
      maxRunMs: 600_000,
    })

    // Pure engine cost per group over the full warmup window.
    process.stderr.write('== engine run cost (full re-run, warm series)\n')
    const engineRows: Array<{ script: string; timeframe: string; mean: number; p95: number }> = []
    for (const script of SCRIPTS) {
      for (const timeframe of TIMEFRAMES) {
        const series = seriesByTimeframe.get(timeframe) as readonly Candle[]
        const samples: number[] = []
        for (let rep = 0; rep < 3; rep += 1) {
          const started = performance.now()
          const run = runStrategy(
            script.source,
            'BTCUSDT',
            timeframe,
            series,
            {},
            {
              initial_capital: 10_000,
            },
          )
          if (!run.ok) {
            throw new Error(`run failed for ${script.name} ${timeframe}`)
          }
          samples.push(performance.now() - started)
        }
        const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
        const p95 = percentile(samples, 0.95)
        engineRows.push({ script: script.name, timeframe, mean, p95 })
        process.stderr.write(
          `${script.name} ${timeframe}: mean ${mean.toFixed(1)} ms, max ${Math.max(...samples).toFixed(1)} ms\n`,
        )
      }
    }

    // Instance fleet: round-robin over the 12 groups, 5 running per
    // user (the launch per-user cap), users as many as it takes.
    process.stderr.write(`== creating ${INSTANCE_COUNT} instances\n`)
    const groups = SCRIPTS.flatMap((script) =>
      TIMEFRAMES.map((timeframe) => ({ script, timeframe })),
    )
    const ids: string[] = []
    for (let i = 0; i < INSTANCE_COUNT; i += 1) {
      const group = groups[i % groups.length] as (typeof groups)[number]
      const userId = Math.floor(i / 5) + 1
      const created = await service.create(userId, {
        scriptId: String(group.script.id),
        symbolId: 'BTCUSDT',
        source: 'bybit',
        timeframe: group.timeframe,
        properties: { initial_capital: 10_000 },
      })
      if (!created.ok) {
        throw new Error(`create ${i} failed: ${created.error.message}`)
      }
      const started = await service.start(userId, created.value.id)
      if (!started.ok) {
        throw new Error(`start ${i} failed: ${started.error.message}`)
      }
      ids.push(created.value.id)
    }
    // Every instance has almost the whole series behind it: the
    // watermark sits five bars before the end, so each tick books
    // the tail of the series for every group.
    const instances = db.getRepository(PaperInstanceEntity)
    for (const [index, id] of ids.entries()) {
      const group = groups[index % groups.length] as (typeof groups)[number]
      const step = timeframeMs(group.timeframe) as number
      const series = seriesByTimeframe.get(group.timeframe) as readonly Candle[]
      const lastBar = (series[series.length - 1] as Candle).timeMs
      await instances.update(
        { id },
        { startedBarMs: lastBar - 200 * step, lastEvaluatedBarMs: lastBar - 5 * step },
      )
    }
    const rssAfterSetup = process.memoryUsage().rss

    process.stderr.write('== evaluation ticks (200-instance fleet, warm cache)\n')
    const tickSamples: number[] = []
    for (let tick = 0; tick < 2; tick += 1) {
      if (tick > 0) {
        // Rewind two bars per instance so the tick has the same
        // work to do as the first: the re-delivery is idempotent,
        // the runs are not skipped.
        for (const [index, id] of ids.entries()) {
          const group = groups[index % groups.length] as (typeof groups)[number]
          const step = timeframeMs(group.timeframe) as number
          const series = seriesByTimeframe.get(group.timeframe) as readonly Candle[]
          const lastBar = (series[series.length - 1] as Candle).timeMs
          await instances.update({ id }, { lastEvaluatedBarMs: lastBar - 2 * step })
        }
      }
      const started = performance.now()
      await evaluator.evaluateOnce(END_MS + 86_400_000)
      const elapsed = performance.now() - started
      tickSamples.push(elapsed)
      process.stderr.write(`tick ${tick + 1}: ${elapsed.toFixed(1)} ms\n`)
    }
    const memory = process.memoryUsage()
    const summary = {
      instances: INSTANCE_COUNT,
      bars: BAR_COUNT,
      groups: groups.length,
      engineRuns: engineRows,
      tickMs: tickSamples,
      tickMeanMs: tickSamples.reduce((sum, value) => sum + value, 0) / tickSamples.length,
      rssAfterSetupMb: Math.round(rssAfterSetup / 1_048_576),
      rssAfterTicksMb: Math.round(memory.rss / 1_048_576),
      heapUsedMb: Math.round(memory.heapUsed / 1_048_576),
    }
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
  } finally {
    await db.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`benchmark failed: ${error instanceof Error ? error.message : 'unknown'}\n`)
  process.exit(1)
})
