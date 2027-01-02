import { describe, expect, it } from 'vitest'

import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import type { StrategyMetrics } from '../packages/shared/src/strategy-metrics.interface.js'
import {
  buildTesterCsv,
  buildTesterReportLines,
  testerDisclosureRows,
  testerExportFilename,
} from '../apps/web/src/pine/tester-export.js'
import { type TesterExportContext } from '../apps/web/src/pine/tester-export-context.interface.js'
import { buildTesterReportPdf } from '../apps/web/src/pine/tester-report-pdf.js'

function trade(overrides: Partial<PineTradeView> = {}): PineTradeView {
  return {
    id: 't-1',
    direction: 'long',
    entryTimeMs: Date.UTC(2026, 11, 1, 0, 0),
    entryPrice: 62_000,
    exitTimeMs: Date.UTC(2026, 11, 1, 8, 0),
    exitPrice: 63_000,
    qty: 0.05,
    pnl: 143.36,
    ...overrides,
  }
}

const RESULT: PineRunResult = {
  protocolVersion: 1,
  meta: { kind: 'strategy', title: 'ACE SR Break', overlay: true },
  inputs: [],
  properties: [],
  series: [],
  fills: [],
  drawings: [],
  drawingsTotal: 0,
  drawingsCapped: false,
  tables: [],
  trades: [
    trade(),
    trade({
      id: 't-2',
      direction: 'short',
      entryTimeMs: Date.UTC(2026, 11, 2, 0, 0),
      entryPrice: 61_000,
      exitTimeMs: Date.UTC(2026, 11, 2, 4, 0),
      exitPrice: 61_500,
      pnl: -50,
    }),
  ],
  openPosition: undefined,
  summary: undefined,
  equity: [
    { timeMs: Date.UTC(2026, 11, 1, 0, 0), equity: 10_000 },
    { timeMs: Date.UTC(2026, 11, 2, 4, 0), equity: 10_093.36 },
  ],
  errors: [],
  warnings: [],
  logs: [],
  logsTotal: 0,
  logsCapped: false,
  barsProcessed: 100,
  elapsedMs: 5,
}

const METRICS: StrategyMetrics = {
  netProfit: 93.36,
  netProfitPct: 0.93,
  grossProfit: 143.36,
  grossLoss: -50,
  profitFactor: 2.87,
  maxDrawdown: 50,
  maxDrawdownPct: 0.5,
  totalTrades: 2,
  percentProfitable: 50,
  winningTrades: 1,
  losingTrades: 1,
  avgTrade: 46.68,
  avgWinningTrade: 143.36,
  avgLosingTrade: -50,
  largestWinningTrade: 143.36,
  largestLosingTrade: -50,
  avgBarsInTrade: 1.5,
  sharpeRatio: undefined,
  sortinoRatio: undefined,
  ratiosAnnualised: false,
  calmarRatio: 1.85,
  sternScore: 42.5,
  buyAndHoldReturnPct: undefined,
}

const CONTEXT: TesterExportContext = {
  strategyName: 'ACE SR Break',
  symbolId: 'BTCUSDT',
  source: 'bybit',
  timeframe: '4h',
  exportedAt: new Date(Date.UTC(2026, 11, 28, 7, 5)),
  fundingByTrade: [12.5, -3.25],
  fundingTotal: 9.25,
}

describe('buildTesterCsv', () => {
  const csv = buildTesterCsv(RESULT, METRICS, CONTEXT)
  const lines = csv.split('\n')

  it("heads the file with the run's identity and the headline metrics", () => {
    expect(lines[0]).toBe('DaChart Strategy Tester export')
    expect(lines).toContain('Strategy,ACE SR Break')
    expect(lines).toContain('Symbol,BTCUSDT')
    expect(lines).toContain('Timeframe,4h')
    expect(lines).toContain('Net profit,93.36 (0.93%)')
    expect(lines).toContain('Funding,9.25')
    expect(lines).toContain('Net profit incl. funding,102.61')
    expect(lines).toContain('Total closed trades,2')
    expect(lines).toContain('Calmar ratio,1.85')
    expect(lines).toContain('STERN score,42.5')
  })

  it('writes the trade columns in the fixed order, R empty, funding last', () => {
    const header = lines.find((line) => line.startsWith('Entry time (UTC)'))
    expect(header).toBe(
      'Entry time (UTC),Exit time (UTC),Side,Entry price,Exit price,Qty,R,PnL,Funding',
    )
    const firstTrade = lines.find((line) => line.startsWith('2026-12-01 00:00'))
    expect(firstTrade).toBe(
      '2026-12-01 00:00,2026-12-01 08:00,Long,"62,000.00","63,000.00",0.0500,,143.36,12.50',
    )
  })

  it('carries every disclosure block, with not supplied where the tester has no data', () => {
    expect(lines).toContain('Origin,Timeframe,4h')
    expect(lines).toContain('Outliers,Avg R ex top 5,not supplied')
    expect(lines).toContain('Outliers,Median R,not supplied')
    // Holds are 2 and 1 bars on a 4h timeframe: the median is real.
    expect(lines).toContain('Cost fragility,Median hold (bars),1.50')
    expect(lines).toContain('Cost fragility,Net avg R @2x costs,not supplied')
    expect(lines).toContain(
      'Gate variants,Note,No walk-forward gate variants were supplied with this result.',
    )
    expect(lines).toContain('Gate variants,Ungated,not supplied')
    expect(lines).toContain('Gate variants,Both gates,not supplied')
  })

  it('omits the funding column when the tester tracks no funding', () => {
    const plain = buildTesterCsv(RESULT, METRICS, { ...CONTEXT, fundingByTrade: undefined })
    const header = plain.split('\n').find((line) => line.startsWith('Entry time (UTC)'))
    expect(header).toBe('Entry time (UTC),Exit time (UTC),Side,Entry price,Exit price,Qty,R,PnL')
  })
})

describe('testerDisclosureRows', () => {
  it('never fabricates the outlier or cost labels for a run without R', () => {
    const values = testerDisclosureRows(RESULT, CONTEXT).map((row) => row.value)
    expect(values.some((value) => value.includes('OUTLIER-CARRIED'))).toBe(false)
    expect(values.some((value) => value.includes('COST-FRAGILE'))).toBe(false)
  })
})

describe('buildTesterReportPdf', () => {
  it('produces a laid-out PDF whose text carries the same data as the CSV', () => {
    const pdf = buildTesterReportPdf(RESULT, METRICS, CONTEXT)
    const text = Buffer.from(pdf).toString('latin1')
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('%%EOF')
    expect(text).toContain('(Origin)')
    expect(text).toContain('(Outliers)')
    expect(text).toContain('(Cost fragility)')
    expect(text).toContain('(Gate variants)')
    expect(text).toContain('not supplied')
    expect(text).toContain('No walk-forward gate variants were supplied with this result.')
    expect(text).toContain('Net profit')
    expect(text).toContain('93.36')
    expect(text).toContain('(Equity curve)')
    expect(text).toMatch(/\(Page 1 of \d+\)/)
    expect(text).toContain('/Title (DaChart Strategy Tester -- ACE SR Break)')
  })

  it('paginates a long trade table and repeats its header row', () => {
    const manyTrades: PineTradeView[] = Array.from({ length: 80 }, (_, index) =>
      trade({
        id: `t-${index}`,
        entryTimeMs: Date.UTC(2026, 11, 1, 0, 0) + index * 3_600_000,
        exitTimeMs: Date.UTC(2026, 11, 1, 0, 0) + (index + 1) * 3_600_000,
      }),
    )
    const pdf = buildTesterReportPdf({ ...RESULT, trades: manyTrades }, METRICS, CONTEXT)
    const text = Buffer.from(pdf).toString('latin1')
    expect(text).not.toContain('/Count 1')
    const headerEmissions = text.split('Entry time').length - 1
    expect(headerEmissions).toBeGreaterThanOrEqual(2)
  })

  it('keeps the plain-text report lines available for the same run', () => {
    const lines = buildTesterReportLines(RESULT, METRICS, CONTEXT)
    expect(lines[0]).toBe('DaChart Strategy Tester -- ACE SR Break')
    expect(lines).toContain('Net profit: 93.36 (0.93%)')
  })
})

describe('testerExportFilename', () => {
  it('names the file strategy, symbol, timeframe and a local stamp', () => {
    const now = new Date(2026, 11, 28, 8, 5)
    expect(testerExportFilename('ACE SR Break', 'BTCUSDT', '4h', now, 'csv')).toBe(
      'ACE-SR-Break-BTCUSDT-4h-20261228-0805.csv',
    )
    expect(testerExportFilename('ACE SR Break', 'BTCUSDT', '4h', now, 'pdf')).toBe(
      'ACE-SR-Break-BTCUSDT-4h-20261228-0805.pdf',
    )
  })

  it('omits the segments the run does not have', () => {
    const now = new Date(2026, 11, 28, 8, 5)
    expect(testerExportFilename('ACE SR Break', undefined, undefined, now, 'csv')).toBe(
      'ACE-SR-Break-20261228-0805.csv',
    )
  })
})
