<script setup lang="ts">
import {
  PhCaretDown,
  PhCaretUp,
  PhChartLineUp,
  PhFileCsv,
  PhFilePdf,
  PhListBullets,
} from "@phosphor-icons/vue"
import {
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts"
import { computed, onMounted, onUnmounted, ref, watch } from "vue"

import { fundingHistoryResponseSchema, type FundingRatePoint } from "../../shared/api-types.js"
import {
  computeFundingReport,
  type FundingRange,
  type FundingReport,
} from "../../shared/funding.js"
import type { CandleSource } from "../../shared/candle.js"
import type { PineCandle, PineRunResult, PineTradeView } from "../../shared/pine.js"
import { computeStrategyMetrics } from "../../shared/strategy-metrics.js"
import { getJson } from "../api/http-client"
import { CHART_THEME } from "../chart-theme"
import {
  buildTesterCsv,
  buildTesterPdf,
  buildTesterReportLines,
  downloadTesterExport,
  testerExportFilename,
  type TesterExportContext,
} from "../pine/tester-export"
import { useLayoutMode } from "../composables/use-layout-mode.js"
import { useAuthStore } from "../stores/auth-store"

interface Props {
  result: PineRunResult
  /** The bars the run executed on; feeds the Buy & Hold figure. */
  candles?: readonly PineCandle[]
  /** App timeframe spelling of those bars; annualises the ratios. */
  timeframe?: string
  /** The strategy's name, shown as the heading when several testers
   * share the bottom panel and each needs its own title. */
  heading?: string
  /** Symbol the run traded, on the funding source named by `source`;
   * absent = no funding history exists for the pane's market, so the
   * funding figures stay hidden. */
  symbolId?: string | undefined
  source?: CandleSource | undefined
}

const props = defineProps<Props>()

const MAX_TRADE_ROWS = 200

type TesterTab = "overview" | "trades"

const { isPhone } = useLayoutMode()

// A phone pane is mostly chart: the panel starts folded there so the
// tester never pushes the plot off screen, and one tap opens it.
const _expanded = ref(!isPhone.value)
const _tab = ref<TesterTab>("overview")

const _metrics = computed(() =>
  computeStrategyMetrics(props.result, { timeframe: props.timeframe, candles: props.candles }),
)
const _trades = computed(() => props.result.trades)
const _shownTrades = computed(() => _trades.value.slice(-MAX_TRADE_ROWS).reverse())
const _open = computed(() => props.result.openPosition)

const auth = useAuthStore()

type FundingState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | {
      readonly status: "ready"
      readonly points: readonly FundingRatePoint[]
      readonly range: FundingRange
    }
  | { readonly status: "unavailable" }

const _fundingState = ref<FundingState>({ status: "idle" })
let _fundingRequest = 0

const _fundingRange = computed<FundingRange | undefined>(() => {
  if (props.symbolId === undefined || props.result.trades.length === 0) {
    return undefined
  }
  let sinceMs = Number.POSITIVE_INFINITY
  let untilMs = Number.NEGATIVE_INFINITY
  for (const trade of props.result.trades) {
    sinceMs = Math.min(sinceMs, trade.entryTimeMs)
    untilMs = Math.max(untilMs, trade.exitTimeMs)
  }
  return { sinceMs, untilMs }
})

async function loadFunding(
  symbolId: string,
  source: CandleSource | undefined,
  range: FundingRange,
): Promise<void> {
  const request = ++_fundingRequest
  const token = auth.accessToken
  if (token === undefined) {
    _fundingState.value = { status: "idle" }
    return
  }
  _fundingState.value = { status: "loading" }
  const path =
    `/api/v1/funding/crypto?symbolId=${encodeURIComponent(symbolId)}` +
    `&sinceMs=${range.sinceMs}&untilMs=${range.untilMs}` +
    (source === undefined ? "" : `&source=${source}`)
  const result = await getJson(path, fundingHistoryResponseSchema, token)
  // A slower earlier answer must not overwrite the range the tester
  // has since moved on to.
  if (request !== _fundingRequest) {
    return
  }
  _fundingState.value = result.ok
    ? { status: "ready", points: result.value.points, range }
    : { status: "unavailable" }
}

watch(
  () => {
    const range = _fundingRange.value
    if (range === undefined || props.symbolId === undefined) {
      return undefined
    }
    const hasToken = auth.accessToken === undefined ? "0" : "1"
    return `${props.source ?? ""}|${props.symbolId}|${range.sinceMs}|${range.untilMs}|${hasToken}`
  },
  (key) => {
    const range = _fundingRange.value
    if (key === undefined || props.symbolId === undefined || range === undefined) {
      _fundingRequest += 1
      _fundingState.value = { status: "idle" }
      return
    }
    void loadFunding(props.symbolId, props.source, range)
  },
  { immediate: true },
)

const _fundingReport = computed<FundingReport | undefined>(() => {
  const state = _fundingState.value
  if (state.status !== "ready" || props.candles === undefined) {
    return undefined
  }
  return computeFundingReport(props.result.trades, state.points, props.candles, state.range)
})

const _fundingByTrade = computed<ReadonlyMap<PineTradeView, number | null>>(() => {
  const byTrade = new Map<PineTradeView, number | null>()
  const report = _fundingReport.value
  if (report !== undefined) {
    props.result.trades.forEach((trade, index) => {
      byTrade.set(trade, report.perTrade[index] ?? null)
    })
  }
  return byTrade
})

function fundingTotalDisplay(): string {
  const state = _fundingState.value
  if (state.status === "idle" || state.status === "loading") {
    return "—"
  }
  const total = _fundingReport.value?.total
  return state.status === "unavailable" || total === null || total === undefined
    ? "not available"
    : format(total)
}

function tradeFundingDisplay(trade: PineTradeView): string {
  const value = _fundingByTrade.value.get(trade)
  return value === undefined || value === null ? "—" : format(value)
}

function tradeFundingClass(trade: PineTradeView): string | undefined {
  const tone = toneOf(_fundingByTrade.value.get(trade) ?? undefined)
  return tone === "long" ? "text-long" : tone === "short" ? "text-short" : undefined
}

function exportContext(): TesterExportContext {
  const fundingReady = _fundingState.value.status === "ready"
  return {
    strategyName: props.heading ?? props.result.meta?.title ?? "Strategy",
    symbolId: props.symbolId,
    source: props.source,
    timeframe: props.timeframe,
    exportedAt: new Date(),
    fundingByTrade:
      props.symbolId === undefined
        ? undefined
        : props.result.trades.map((trade) => _fundingByTrade.value.get(trade) ?? null),
    fundingTotal: fundingReady ? (_fundingReport.value?.total ?? null) : null,
  }
}

function onExportCsv(): void {
  const context = exportContext()
  const csv = buildTesterCsv(props.result, _metrics.value, context)
  downloadTesterExport(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    testerExportFilename(
      context.strategyName,
      context.symbolId,
      context.timeframe,
      context.exportedAt,
      "csv",
    ),
  )
}

function onExportPdf(): void {
  const context = exportContext()
  const lines = buildTesterReportLines(props.result, _metrics.value, context)
  const pdf = buildTesterPdf(lines, `DaChart Strategy Tester -- ${context.strategyName}`)
  downloadTesterExport(
    new Blob([pdf], { type: "application/pdf" }),
    testerExportFilename(
      context.strategyName,
      context.symbolId,
      context.timeframe,
      context.exportedAt,
      "pdf",
    ),
  )
}

const _ratioBasis = computed(() =>
  _metrics.value.ratiosAnnualised
    ? "Annualised from per-bar equity returns, at 365.25 days of bars per year."
    : "Per-bar, from equity returns. The chart timeframe is unknown here, so no annualisation was applied.",
)

interface MetricCell {
  readonly label: string
  readonly display: string
  readonly tone?: "long" | "short" | undefined
  readonly testid?: string | undefined
  readonly title?: string | undefined
  readonly note?: string | undefined
}

function format(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function formatTime(timeMs: number): string {
  return new Date(timeMs).toISOString().slice(0, 16).replace("T", " ")
}

function money(value: number | undefined): string {
  return value === undefined ? "—" : format(value)
}

function pct(value: number | undefined, digits = 2): string {
  return value === undefined ? "—" : `${format(value, digits)}%`
}

function toneOf(value: number | undefined): "long" | "short" | undefined {
  if (value === undefined || value === 0) {
    return undefined
  }
  return value > 0 ? "long" : "short"
}

const _cells = computed<readonly MetricCell[]>(() => {
  const m = _metrics.value
  const netDisplay =
    m.netProfitPct === undefined
      ? format(m.netProfit)
      : `${format(m.netProfit)} (${pct(m.netProfitPct)})`
  const drawdownDisplay =
    m.maxDrawdown === undefined
      ? "—"
      : m.maxDrawdownPct === undefined
        ? format(-Math.abs(m.maxDrawdown))
        : `${format(-Math.abs(m.maxDrawdown))} (${pct(-Math.abs(m.maxDrawdownPct))})`
  const fundingCells: MetricCell[] = []
  if (props.symbolId !== undefined) {
    const total = _fundingReport.value?.total ?? undefined
    const settled = _fundingState.value.status === "ready" && total !== undefined
    fundingCells.push(
      {
        label: "Funding",
        display: fundingTotalDisplay(),
        tone: toneOf(total),
        testid: "tester-funding",
        note: settled ? "Included in net profit incl. funding" : undefined,
      },
      {
        label: "Net profit incl. funding",
        display: settled ? format(m.netProfit + (total ?? 0)) : fundingTotalDisplay(),
        tone: settled ? toneOf(m.netProfit + (total ?? 0)) : undefined,
        testid: "tester-net-profit-incl-funding",
      },
    )
  }
  return [
    {
      label: "Net profit",
      display: netDisplay,
      tone: toneOf(m.netProfit),
      testid: "tester-net-profit",
    },
    ...fundingCells,
    { label: "Gross profit", display: money(m.grossProfit), tone: toneOf(m.grossProfit) },
    { label: "Gross loss", display: money(m.grossLoss), tone: toneOf(m.grossLoss) },
    {
      label: "Profit factor",
      display: m.profitFactor === undefined ? "—" : format(m.profitFactor),
    },
    { label: "Max drawdown", display: drawdownDisplay, tone: toneOf(-(m.maxDrawdown ?? 0)) },
    {
      label: "Buy & hold return",
      display: pct(m.buyAndHoldReturnPct),
      tone: toneOf(m.buyAndHoldReturnPct),
    },
    {
      label: "Total closed trades",
      display: String(m.totalTrades),
      testid: "tester-closed-trades",
    },
    { label: "Percent profitable", display: pct(m.percentProfitable, 1) },
    { label: "Winning trades", display: String(m.winningTrades) },
    { label: "Losing trades", display: String(m.losingTrades) },
    { label: "Avg trade", display: money(m.avgTrade), tone: toneOf(m.avgTrade) },
    {
      label: "Avg winning trade",
      display: money(m.avgWinningTrade),
      tone: toneOf(m.avgWinningTrade),
    },
    { label: "Avg losing trade", display: money(m.avgLosingTrade), tone: toneOf(m.avgLosingTrade) },
    {
      label: "Largest winning trade",
      display: money(m.largestWinningTrade),
      tone: toneOf(m.largestWinningTrade),
    },
    {
      label: "Largest losing trade",
      display: money(m.largestLosingTrade),
      tone: toneOf(m.largestLosingTrade),
    },
    {
      label: "Avg bars in trade",
      display: m.avgBarsInTrade === undefined ? "—" : format(m.avgBarsInTrade, 1),
    },
    {
      label: "Sharpe ratio",
      display: m.sharpeRatio === undefined ? "—" : format(m.sharpeRatio),
      title: _ratioBasis.value,
    },
    {
      label: "Sortino ratio",
      display: m.sortinoRatio === undefined ? "—" : format(m.sortinoRatio),
      title: _ratioBasis.value,
    },
  ]
})

const container = ref<HTMLDivElement | undefined>(undefined)
let _chart: IChartApi | undefined
let _equitySeries: ISeriesApi<"Line"> | undefined
let _resizeObserver: ResizeObserver | undefined

function applyEquity(): void {
  if (!_chart) {
    return
  }
  if (_equitySeries) {
    _chart.removeSeries(_equitySeries)
    _equitySeries = undefined
  }
  const line = _chart.addSeries(LineSeries, {
    color: CHART_THEME.crosshair,
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: true,
    crosshairMarkerVisible: false,
  })
  line.setData(
    props.result.equity.map((point) => ({
      time: Math.floor(point.timeMs / 1000) as UTCTimestamp,
      value: point.equity,
    })),
  )
  _equitySeries = line
  _chart.timeScale().fitContent()
}

function destroyEquityChart(): void {
  _resizeObserver?.disconnect()
  _resizeObserver = undefined
  _chart?.remove()
  _chart = undefined
  _equitySeries = undefined
}

// The equity container only exists while the overview tab is open, so
// the chart's lifetime follows the DOM instead of the component's.
function syncEquityChart(): void {
  if (!container.value) {
    if (_chart) {
      destroyEquityChart()
    }
    return
  }
  if (_chart) {
    return
  }
  _chart = createChart(container.value, {
    height: 110,
    layout: {
      background: { color: CHART_THEME.background },
      textColor: CHART_THEME.text,
      fontFamily: "Consolas, 'Cascadia Code', monospace",
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: CHART_THEME.grid },
      horzLines: { color: CHART_THEME.grid },
    },
    timeScale: { timeVisible: true, secondsVisible: false },
  })
  applyEquity()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width })
    }
  })
  _resizeObserver.observe(container.value)
}

const overviewTabButton = ref<HTMLButtonElement | undefined>(undefined)
const tradesTabButton = ref<HTMLButtonElement | undefined>(undefined)

function onTabKeydown(event: KeyboardEvent): void {
  const order: readonly TesterTab[] = ["overview", "trades"]
  const at = order.indexOf(_tab.value)
  let next: number | undefined
  if (event.key === "ArrowRight") {
    next = (at + 1) % order.length
  } else if (event.key === "ArrowLeft") {
    next = (at - 1 + order.length) % order.length
  } else if (event.key === "Home") {
    next = 0
  } else if (event.key === "End") {
    next = order.length - 1
  }
  if (next === undefined) {
    return
  }
  event.preventDefault()
  const target = order[next] as TesterTab
  _tab.value = target
  // Several panes can host a tester at once, so focus moves through
  // this instance's own buttons, never a document-wide lookup.
  ;(target === "overview" ? overviewTabButton : tradesTabButton).value?.focus()
}

onMounted(syncEquityChart)

watch([_expanded, _tab], syncEquityChart, { flush: "post" })
watch(() => props.result, applyEquity)

onUnmounted(destroyEquityChart)
</script>

<template>
  <section
    class="flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2"
    data-testid="strategy-tester"
  >
    <header class="flex items-center gap-2">
      <h3 class="min-w-0 truncate text-[13px] font-semibold">
        {{ props.heading ?? "Strategy tester" }}
      </h3>
      <span v-if="props.heading" class="shrink-0 text-[11px] text-muted">Strategy tester</span>
      <span class="hidden text-[11px] text-muted min-[769px]:inline">
        Engine output for these bars and settings -- visual check only, not a measurement.
      </span>
      <span v-if="_open" class="text-[12px]">
        Open position
        <strong class="numeric">
          {{ _open.size > 0 ? "Long" : "Short" }} {{ format(Math.abs(_open.size), 4) }} @
          {{ format(_open.avgPrice) }}
        </strong>
      </span>
      <span class="ml-auto flex items-center gap-1">
        <button
          type="button"
          class="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[12px] text-muted outline-none focus:border-accent"
          data-testid="tester-export-csv"
          aria-label="Export tester result as CSV"
          @click="onExportCsv"
        >
          <PhFileCsv :size="14" aria-hidden="true" />
          CSV
        </button>
        <button
          type="button"
          class="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[12px] text-muted outline-none focus:border-accent"
          data-testid="tester-export-pdf"
          aria-label="Export tester result as PDF"
          @click="onExportPdf"
        >
          <PhFilePdf :size="14" aria-hidden="true" />
          PDF
        </button>
      </span>
      <button
        type="button"
        class="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[12px] text-muted outline-none focus:border-accent"
        data-testid="tester-collapse-toggle"
        :aria-expanded="_expanded"
        aria-label="Toggle strategy tester panel"
        @click="_expanded = !_expanded"
      >
        <PhCaretUp v-if="_expanded" :size="14" aria-hidden="true" />
        <PhCaretDown v-else :size="14" aria-hidden="true" />
        {{ _expanded ? "Hide" : "Show" }}
      </button>
    </header>
    <template v-if="_expanded">
      <div
        role="tablist"
        aria-label="Strategy tester views"
        class="flex gap-1"
        @keydown="onTabKeydown"
      >
        <button
          ref="overviewTabButton"
          type="button"
          role="tab"
          class="flex items-center gap-1 rounded border px-2 py-1 text-[12px] outline-none focus:border-accent"
          :class="
            _tab === 'overview'
              ? 'border-accent bg-surface-muted text-fg'
              : 'border-border text-muted'
          "
          data-testid="tester-tab-overview"
          :aria-selected="_tab === 'overview'"
          :tabindex="_tab === 'overview' ? 0 : -1"
          @click="_tab = 'overview'"
        >
          <PhChartLineUp :size="14" aria-hidden="true" />
          Overview
        </button>
        <button
          ref="tradesTabButton"
          type="button"
          role="tab"
          class="flex items-center gap-1 rounded border px-2 py-1 text-[12px] outline-none focus:border-accent"
          :class="
            _tab === 'trades'
              ? 'border-accent bg-surface-muted text-fg'
              : 'border-border text-muted'
          "
          data-testid="tester-tab-trades"
          :aria-selected="_tab === 'trades'"
          :tabindex="_tab === 'trades' ? 0 : -1"
          @click="_tab = 'trades'"
        >
          <PhListBullets :size="14" aria-hidden="true" />
          List of trades
        </button>
      </div>
      <div class="max-h-[52vh] overflow-y-auto">
        <div
          v-if="_tab === 'overview'"
          role="tabpanel"
          aria-label="Overview"
          class="flex flex-col gap-2"
        >
          <dl class="grid grid-cols-2 gap-x-5 gap-y-1.5 min-[769px]:grid-cols-3">
            <div v-for="cell in _cells" :key="cell.label" class="flex flex-col">
              <dt class="text-[11px] text-muted" :title="cell.title">{{ cell.label }}</dt>
              <dd
                class="numeric text-[13px] font-semibold"
                :class="
                  cell.tone === 'long'
                    ? 'text-long'
                    : cell.tone === 'short'
                      ? 'text-short'
                      : undefined
                "
                :data-testid="cell.testid"
                :title="cell.title"
              >
                {{ cell.display }}
                <span v-if="cell.note" class="block text-[11px] font-normal text-muted">
                  {{ cell.note }}
                </span>
              </dd>
            </div>
          </dl>
          <div ref="container" data-testid="tester-equity" />
        </div>
        <div v-else role="tabpanel" aria-label="List of trades">
          <table class="w-full text-left text-[12px]">
            <thead>
              <tr class="text-muted">
                <th class="py-0.5 pr-2 font-medium">Entry</th>
                <th class="py-0.5 pr-2 font-medium">Side</th>
                <th class="py-0.5 pr-2 font-medium">Entry price</th>
                <th class="py-0.5 pr-2 font-medium">Exit</th>
                <th class="py-0.5 pr-2 font-medium">Exit price</th>
                <th class="py-0.5 pr-2 font-medium">Qty</th>
                <th class="py-0.5 pr-2 font-medium">P&amp;L</th>
                <th v-if="props.symbolId !== undefined" class="py-0.5 font-medium">Funding</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="trade in _shownTrades"
                :key="`${trade.entryTimeMs}-${trade.exitTimeMs}-${trade.id}`"
                class="border-t border-border"
              >
                <td class="numeric py-0.5 pr-2">{{ formatTime(trade.entryTimeMs) }}</td>
                <td
                  class="py-0.5 pr-2"
                  :class="trade.direction === 'long' ? 'text-long' : 'text-short'"
                >
                  {{ trade.direction === "long" ? "Long" : "Short" }}
                  <span v-if="trade.entryId" class="text-muted">({{ trade.entryId }})</span>
                </td>
                <td class="numeric py-0.5 pr-2">{{ format(trade.entryPrice) }}</td>
                <td class="numeric py-0.5 pr-2">{{ formatTime(trade.exitTimeMs) }}</td>
                <td class="numeric py-0.5 pr-2">{{ format(trade.exitPrice) }}</td>
                <td class="numeric py-0.5 pr-2">{{ format(trade.qty, 4) }}</td>
                <td
                  class="numeric py-0.5"
                  :class="[
                    trade.pnl >= 0 ? 'text-long' : 'text-short',
                    props.symbolId !== undefined ? 'pr-2' : undefined,
                  ]"
                >
                  {{ format(trade.pnl) }}
                </td>
                <td
                  v-if="props.symbolId !== undefined"
                  class="numeric py-0.5"
                  :class="tradeFundingClass(trade)"
                >
                  {{ tradeFundingDisplay(trade) }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="_trades.length > MAX_TRADE_ROWS" class="pt-1 text-[11px] text-muted">
            Showing the last {{ MAX_TRADE_ROWS }} of {{ _trades.length }} trades.
          </p>
          <p v-if="_trades.length === 0" class="text-[12px] text-muted">
            No closed trades on these bars.
          </p>
        </div>
      </div>
    </template>
  </section>
</template>
