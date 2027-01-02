import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { WFO_ENGINE_VERSION, winnerChanges } from '@dachart/shared/wfo.js'
import { type WfoMetricsSummary } from '@dachart/shared/wfo-metrics-summary.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { formatNumber as formatLocaleNumber, i18n } from '../i18n'
import { formatIsoMinute } from '../utils/format/time-format'

// The walk-forward export keeps the two evidence classes apart and
// carries the full disclosure, because a WF number talked about away
// from the screen is exactly where the fixed readings and the
// boundary rules get lost. Labels resolve at call time so the file
// follows the locale active when it is generated.

function t(key: string, params?: Record<string, unknown>): string {
  return params === undefined ? i18n.global.t(key) : i18n.global.t(key, params)
}

function num(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined
    ? t('tester.wfo.notAvailable')
    : formatLocaleNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function csvRow(cells: readonly string[]): string {
  return cells.map(csvCell).join(',')
}

export function formatWfoValue(value: PineInputValue): string {
  return typeof value === 'string' ? value : String(value)
}

function windowLabel(startMs: number, endMs: number): string {
  return `${formatIsoMinute(startMs)} – ${formatIsoMinute(endMs)}`
}

function combinationsOf(record: WfoRunRecord): number {
  return record.config.dimensions.reduce((total, dimension) => total * dimension.values.length, 1)
}

/**
 * The disclosure block, verbatim in the panel and in every export:
 * what was fixed, what was gated, what the stitch cannot see, and
 * the multiple-testing cost of this run's space.
 */
export function wfoDisclosureLines(
  record: WfoRunRecord,
  titleOf: (inputId: string) => string,
): string[] {
  const { config } = record
  const lines: string[] = []
  lines.push(
    t('tester.wfo.disclosure.strategy', {
      title: record.strategyTitle,
      hash: record.scriptSourceHash.slice(0, 12),
    }),
  )
  lines.push(
    t('tester.wfo.disclosure.market', {
      symbol: record.symbol,
      timeframe: record.timeframe,
      source: record.dataSource,
    }),
  )
  lines.push(
    t('tester.wfo.disclosure.dataWindow', {
      window: windowLabel(record.dataStartMs, record.dataEndMs),
      bars: record.barCount,
    }),
  )
  lines.push(
    t('tester.wfo.disclosure.method', {
      cadence: t(`tester.wfo.cadence.${config.cadence}`),
      minTrain: config.minTrainMonths,
      score: config.score === 'stern' ? 'STERN' : 'Calmar',
      gate: config.gate ? t('tester.wfo.on') : t('tester.wfo.off'),
    }),
  )
  lines.push(
    t('tester.wfo.disclosure.coverage', {
      measured: record.folds.filter((fold) => fold.oos !== null).length,
      total: record.foldsTotal,
      state:
        record.coverage === 'cancelled'
          ? t('tester.wfo.coverageCancelled')
          : t('tester.wfo.coverageComplete'),
    }),
  )
  for (const dimension of config.dimensions) {
    lines.push(
      t('tester.wfo.disclosure.dimension', {
        title: titleOf(dimension.inputId),
        values: dimension.values.map(formatWfoValue).join(', '),
      }),
    )
  }
  for (const fixed of config.fixedInputs) {
    if (fixed.reason === 'categorical-fixed') {
      lines.push(
        t('tester.wfo.disclosure.categoricalFixed', {
          title: titleOf(fixed.id),
          value: formatWfoValue(fixed.value),
        }),
      )
    } else if (fixed.reason === 'not-optimisable') {
      lines.push(
        t('tester.wfo.disclosure.inputFixed', {
          title: titleOf(fixed.id),
          value: formatWfoValue(fixed.value),
        }),
      )
    }
  }
  const booleanIds = new Set<string>()
  for (const fixed of config.fixedInputs) {
    if (fixed.reason === 'boolean-default') {
      booleanIds.add(fixed.id)
    }
  }
  for (const id of booleanIds) {
    const pair = config.booleanPrePass.find((entry) => entry.id === id)
    lines.push(
      pair === undefined
        ? t('tester.wfo.disclosure.booleanUntested', { title: titleOf(id) })
        : t('tester.wfo.disclosure.booleanTested', {
            title: titleOf(id),
            delta: num(pair.delta),
            score: config.score === 'stern' ? 'STERN' : 'Calmar',
          }),
    )
  }
  const properties = Object.entries(config.propertiesRef)
    .map(([key, value]) => `${key}=${formatWfoValue(value)}`)
    .join(', ')
  lines.push(t('tester.wfo.disclosure.properties', { properties }))
  lines.push(t('tester.closedCandlesNote'))
  lines.push(t('tester.wfo.disclosure.fundingBasis'))
  lines.push(t('tester.wfo.disclosure.boundaries'))
  if (record.droppedTail) {
    lines.push(t('tester.wfo.disclosure.droppedTail'))
  }
  const changes = winnerChanges(record.folds)
  if (changes.measured > 1) {
    lines.push(
      t('tester.wfo.disclosure.stability', {
        changed: changes.changed,
        measured: changes.measured,
      }),
    )
  }
  lines.push(t('tester.wfo.multipleTesting', { count: combinationsOf(record) }))
  lines.push(
    t('tester.wfo.disclosure.device', {
      pool: record.device.poolSize,
      probe: Math.round(record.device.probeMs),
      wall: Math.round(record.device.wallMs / 1000),
      engine: WFO_ENGINE_VERSION,
      hash: record.configHash.slice(0, 12),
    }),
  )
  return lines
}

function metricsCells(metrics: WfoMetricsSummary): string[] {
  return [
    num(metrics.netProfit),
    metrics.netProfitPct === null ? t('tester.wfo.notAvailable') : `${num(metrics.netProfitPct)}%`,
    String(metrics.closedTrades),
    metrics.winRatePct === null ? t('tester.wfo.notAvailable') : `${num(metrics.winRatePct, 1)}%`,
    num(metrics.maxDrawdown === null ? null : -Math.abs(metrics.maxDrawdown)),
    num(metrics.stern, 1),
    num(metrics.calmar),
  ]
}

export function buildWfoCsv(record: WfoRunRecord, titleOf: (inputId: string) => string): string {
  const lines: string[] = []
  lines.push(csvRow([t('tester.wfo.exportTitle')]))
  lines.push(csvRow([t('tester.wfo.exportClassWf')]))
  lines.push('')
  lines.push(csvRow([t('tester.wfo.disclosureTitle')]))
  for (const line of wfoDisclosureLines(record, titleOf)) {
    lines.push(csvRow([line]))
  }
  lines.push('')
  lines.push(csvRow([t('tester.wfo.foldTableTitle')]))
  lines.push(
    csvRow([
      t('tester.wfo.colFold'),
      t('tester.wfo.colTrainWindow'),
      t('tester.wfo.colOosWindow'),
      t('tester.wfo.colWinner'),
      t('tester.wfo.colTrainScore'),
      t('tester.wfo.colGate'),
      t('tester.wfo.colOosNet'),
      t('tester.wfo.colOosNetPct'),
      t('tester.wfo.colOosTrades'),
      t('tester.wfo.colOosWinRate'),
      t('tester.wfo.colOosDrawdown'),
      t('tester.wfo.colOosStern'),
      t('tester.wfo.colOosCalmar'),
      t('tester.wfo.colFunding'),
      t('tester.wfo.colFlags'),
    ]),
  )
  for (const fold of record.folds) {
    const flags = [
      fold.partial ? t('tester.wfo.flagPartial') : '',
      fold.gate === 'blocked' ? t('tester.wfo.flagGateBlocked') : '',
      fold.gate === 'score-undefined' ? t('tester.wfo.flagScoreUndefined') : '',
      fold.gate === 'failed' ? t('tester.wfo.flagFailed') : '',
      fold.gate === 'train-too-short' ? t('tester.wfo.flagTrainTooShort') : '',
    ]
      .filter((flag) => flag !== '')
      .join('; ')
    lines.push(
      csvRow([
        String(fold.index + 1),
        windowLabel(fold.trainStartMs, fold.trainEndMs),
        windowLabel(fold.oosStartMs, fold.oosEndMs),
        Object.entries(fold.winnerVaried)
          .map(([id, value]) => `${titleOf(id)}=${formatWfoValue(value)}`)
          .join('; '),
        num(fold.trainScore),
        fold.gate,
        ...(fold.oos === null ? ['', '', '', '', '', '', ''] : metricsCells(fold.oos)),
        num(fold.funding),
        flags,
      ]),
    )
  }
  lines.push('')
  lines.push(csvRow([t('tester.wfo.stitchedTitle')]))
  lines.push(csvRow([t('tester.wfo.colMetric'), t('tester.wfo.colValue')]))
  lines.push(csvRow([t('tester.wfo.metricNet'), num(record.stitched.netProfit)]))
  lines.push(
    csvRow([
      t('tester.wfo.metricNetPct'),
      record.stitched.netProfitPct === null
        ? t('tester.wfo.notAvailable')
        : `${num(record.stitched.netProfitPct)}%`,
    ]),
  )
  lines.push(csvRow([t('tester.wfo.metricTrades'), String(record.stitched.closedTrades)]))
  lines.push(csvRow([t('tester.wfo.metricStern'), num(record.stitched.stern, 1)]))
  lines.push(csvRow([t('tester.wfo.metricCalmar'), num(record.stitched.calmar)]))
  lines.push(
    csvRow([
      t('tester.wfo.metricFunding'),
      record.funding.total === null
        ? t('tester.wfo.fundingPartial', {
            covered: record.funding.foldsCovered,
            total: record.funding.foldsTotal,
          })
        : num(record.funding.total),
    ]),
  )
  lines.push('')
  lines.push(csvRow([t('tester.wfo.staticTitle')]))
  lines.push(csvRow([t('tester.wfo.colMetric'), t('tester.wfo.colValue')]))
  lines.push(csvRow([t('tester.wfo.metricNet'), num(record.staticResult.netProfit)]))
  lines.push(
    csvRow([
      t('tester.wfo.metricNetPct'),
      record.staticResult.netProfitPct === null
        ? t('tester.wfo.notAvailable')
        : `${num(record.staticResult.netProfitPct)}%`,
    ]),
  )
  lines.push(csvRow([t('tester.wfo.metricTrades'), String(record.staticResult.closedTrades)]))
  lines.push(csvRow([t('tester.wfo.metricStern'), num(record.staticResult.stern, 1)]))
  lines.push(csvRow([t('tester.wfo.metricCalmar'), num(record.staticResult.calmar)]))
  lines.push('')
  lines.push(csvRow([t('tester.wfo.tradesTitle')]))
  lines.push(
    csvRow([
      t('tester.wfo.colFold'),
      t('tester.wfo.colDirection'),
      t('tester.wfo.colEntryTime'),
      t('tester.wfo.colEntryPrice'),
      t('tester.wfo.colExitTime'),
      t('tester.wfo.colExitPrice'),
      t('tester.wfo.colQty'),
      t('tester.wfo.colPnl'),
    ]),
  )
  for (const fold of record.folds) {
    for (const trade of fold.trades) {
      lines.push(
        csvRow([
          String(fold.index + 1),
          trade.direction,
          formatIsoMinute(trade.entryTimeMs),
          String(trade.entryPrice),
          formatIsoMinute(trade.exitTimeMs),
          String(trade.exitPrice),
          String(trade.qty),
          num(trade.pnl),
        ]),
      )
    }
  }
  return lines.join('\n')
}
