<script setup lang="ts">
import { PhChartLineUp, PhPlugsConnected, PhTrash, PhX } from '@phosphor-icons/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  computeCostFragility,
  computeOutlierStats,
  computeRunSpan,
  resolveGateVariants,
} from '@dachart/shared/result-blocks.js'
import type { GateVariantMetrics, GateVariants, ResultMetrics } from '@dachart/shared/results.js'
import AppButton from '../components/app-button.vue'
import LineChart from '../components/line-chart.vue'
import { type LineChartSeries } from '../components/line-chart-series.interface'
import ResultChart from '../components/result-chart.vue'
import { useAuthStore } from '../stores/auth-store'
import { formatEpochSeconds, formatLocaleTimeMs } from '../utils/format/time-format'
import { useResultsStore } from '../stores/results-store'

const emit = defineEmits<{ close: []; openMcp: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const results = useResultsStore()

const _confirmDeleteId = ref<string | undefined>(undefined)

// The known metrics, in display order; each label is the
// results.metrics message of the same name, resolved per render.
const METRIC_KEYS: ReadonlyArray<keyof ResultMetrics> = [
  'trades',
  'winRatePct',
  'avgR',
  'totalR',
  'maxDrawdownR',
  'calmar',
  'profitFactor',
  'medianR',
  'avgRExTop5',
  'top5SharePct',
  'medianHoldBars',
  'totalCostSharePct',
  'netAvgRAt2xCosts',
]

const _metricRows = computed(() => {
  const metrics = results.detail?.metrics
  if (!metrics) {
    return []
  }
  const rows: Array<{ key: string; label: string; value: string }> = []
  const known = new Set<string>()
  for (const key of METRIC_KEYS) {
    const value = metrics[key]
    if (typeof value === 'number') {
      rows.push({ key, label: t(`results.metrics.${key}`), value: formatNumber(value) })
      known.add(key)
    }
  }
  for (const [key, value] of Object.entries(metrics)) {
    if (!known.has(key) && typeof value === 'number') {
      rows.push({ key, label: key, value: formatNumber(value) })
    }
  }
  return rows
})

const _parameterRows = computed(() => {
  const parameters = results.detail?.parameters ?? {}
  return Object.entries(parameters).map(([key, value]) => ({ key, value: String(value) }))
})

const _outliers = computed(() => {
  const detail = results.detail
  return detail ? computeOutlierStats(detail.metrics, detail.trades) : undefined
})

const _costFragility = computed(() => {
  const detail = results.detail
  return detail ? computeCostFragility(detail.metrics, detail.trades, detail.timeframe) : undefined
})

const _span = computed(() => {
  const detail = results.detail
  return detail ? computeRunSpan(detail.trades, detail.equityCurve) : undefined
})

const _periodLabel = computed(() => {
  const span = _span.value
  if (!span || span.startMs === undefined || span.endMs === undefined) {
    return t('results.detail.notSupplied')
  }
  return `${formatLocaleTimeMs(span.startMs)} – ${formatLocaleTimeMs(span.endMs)}`
})

const GATE_VARIANT_KEYS: ReadonlyArray<keyof GateVariants> = [
  'ungated',
  'foldGated',
  'pairGated',
  'bothGated',
]

const _gateVariants = computed(() => {
  const detail = results.detail
  return detail ? resolveGateVariants(detail.metrics) : undefined
})

const _gateRows = computed(() =>
  GATE_VARIANT_KEYS.map((key) => ({
    key,
    label: t(`results.gates.${key}`),
    value: formatGateVariant(_gateVariants.value?.[key]),
  })),
)

function formatGateVariant(variant: GateVariantMetrics | undefined): string {
  if (!variant) {
    return t('results.detail.notSupplied')
  }
  const parts: string[] = []
  if (variant.avgR !== undefined) {
    parts.push(t('results.gates.avgR', { value: formatNumber(variant.avgR) }))
  }
  if (variant.totalR !== undefined) {
    parts.push(t('results.gates.totalR', { value: formatNumber(variant.totalR) }))
  }
  if (variant.trades !== undefined) {
    parts.push(t('results.list.trades', { count: formatNumber(variant.trades) }, variant.trades))
  }
  return parts.length > 0 ? parts.join(' · ') : t('results.detail.notSupplied')
}

function formatBlockValue(value: number | undefined): string {
  return value === undefined ? t('results.detail.notSupplied') : formatNumber(value)
}

const _equitySeries = computed<readonly LineChartSeries[]>(() => {
  const detail = results.detail
  if (!detail || detail.equityCurve.length === 0) {
    return []
  }
  const divisor = detail.equityUnit === 'cents' ? 100 : 1
  return [
    {
      name:
        detail.equityUnit === 'cents'
          ? t('results.detail.equityCurrency')
          : t('results.detail.equityR'),
      points: detail.equityCurve.map((point) => ({
        timeMs: point.timeMs,
        value: point.value / divisor,
      })),
    },
  ]
})

const _overlayPlots = computed(() => results.plots.filter((plot) => plot.placement === 'overlay'))
const _panelPlots = computed(() => results.plots.filter((plot) => plot.placement === 'panel'))

function panelSeries(plotId: string): readonly LineChartSeries[] {
  const plot = results.plots.find((entry) => entry.id === plotId)
  if (!plot) {
    return []
  }
  const series: LineChartSeries[] = plot.lines.map((line) => ({
    name: line.name,
    color: line.color,
    points: line.points,
  }))
  for (const band of plot.bands) {
    series.push({
      name: t('results.detail.bandUpper', { name: band.name }),
      color: band.color,
      points: band.upper,
    })
    series.push({
      name: t('results.detail.bandLower', { name: band.name }),
      color: band.color,
      points: band.lower,
    })
  }
  return series
}

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

function formatCents(cents: number | undefined): string {
  return cents === undefined ? '' : (cents / 100).toFixed(2)
}

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await results.loadList(token)
  }
})

function openRun(id: string): void {
  const token = auth.accessToken
  if (token) {
    void results.openResult(token, id)
  }
}

function deleteRun(id: string): void {
  const token = auth.accessToken
  if (!token) {
    return
  }
  if (_confirmDeleteId.value !== id) {
    _confirmDeleteId.value = id
    return
  }
  _confirmDeleteId.value = undefined
  void results.removeResult(token, id)
}
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="results-view"
    :aria-label="t('results.title')"
  >
    <div class="flex w-full flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhChartLineUp :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-title font-semibold">{{ t('results.title') }}</h2>
        <span class="text-label text-muted">{{ t('results.subtitle') }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('results.closeTooltip')"
          testid="results-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="results.error" class="text-body text-danger" role="alert">{{ results.error }}</p>
      <div class="flex flex-col gap-3 min-[900px]:flex-row">
        <aside class="flex w-full shrink-0 flex-col gap-2 min-[900px]:w-80">
          <div class="flex flex-col gap-1" data-testid="results-list">
            <p v-if="results.items.length === 0 && !results.busy" class="px-1 text-body text-muted">
              {{ t('results.list.empty') }}
            </p>
            <button
              v-for="item in results.items"
              :key="item.id"
              type="button"
              class="flex min-h-11 flex-col gap-0.5 rounded-md border px-2 py-1.5 text-left"
              :class="
                results.detail?.id === item.id
                  ? 'border-accent bg-surface-muted'
                  : 'border-border bg-surface'
              "
              :data-testid="`results-item-${item.id}`"
              @click="openRun(item.id)"
            >
              <span class="truncate text-body font-medium">{{ item.title }}</span>
              <span class="truncate text-caption text-muted">
                {{ item.strategyName }} · {{ item.symbolId }} {{ item.timeframe }} ·
                {{ t('results.list.trades', { count: item.tradeCount }, item.tradeCount) }}
              </span>
              <span class="truncate text-caption text-muted">
                {{ item.fidelityLabel }} · {{ item.fillModel }} ·
                {{ formatEpochSeconds(item.createdAt) }}
              </span>
            </button>
          </div>
          <AppButton
            :icon="PhPlugsConnected"
            :label="t('results.list.manageMcp')"
            testid="results-mcp-link"
            @click="emit('openMcp')"
          />
        </aside>
        <div
          v-if="results.detail"
          class="flex min-w-0 flex-1 flex-col gap-3"
          data-testid="results-detail"
        >
          <section class="rounded-md border border-border bg-surface p-3">
            <div class="flex flex-wrap items-start gap-2">
              <div class="min-w-0 flex-1">
                <h3 class="truncate text-body font-semibold">{{ results.detail.title }}</h3>
                <p class="text-label text-muted">
                  {{ results.detail.strategyName }} · {{ results.detail.symbolId }} ·
                  {{ results.detail.timeframe }} · {{ results.detail.source }} ·
                  {{ formatEpochSeconds(results.detail.createdAt) }}
                </p>
              </div>
              <AppButton
                :icon="PhTrash"
                :label="
                  _confirmDeleteId === results.detail.id
                    ? t('results.detail.confirmDelete')
                    : t('results.detail.deleteRun')
                "
                variant="danger"
                testid="results-delete"
                @click="deleteRun(results.detail.id)"
              />
            </div>
            <div class="flex flex-wrap gap-1.5 pt-2 text-caption">
              <span class="rounded border border-accent px-1.5 py-0.5 text-accent">
                {{ t('results.detail.fidelity') }}: {{ results.detail.fidelityLabel }}
              </span>
              <span class="rounded border border-border px-1.5 py-0.5 text-muted">
                {{ t('results.detail.fillModel') }}: {{ results.detail.fillModel }}
              </span>
              <span class="rounded border border-border px-1.5 py-0.5 text-muted">
                {{ t('results.detail.kind') }}: {{ results.detail.runKind }}
              </span>
            </div>
            <dl
              v-if="_metricRows.length > 0"
              class="grid grid-cols-2 gap-x-4 gap-y-1 pt-3 min-[700px]:grid-cols-4"
              data-testid="results-metrics"
            >
              <div v-for="row in _metricRows" :key="row.key" class="flex flex-col">
                <dt class="text-caption text-muted">{{ row.label }}</dt>
                <dd class="numeric text-body">{{ row.value }}</dd>
              </div>
            </dl>
            <div v-if="_parameterRows.length > 0" class="pt-3" data-testid="results-parameters">
              <h4 class="pb-1 text-label font-semibold text-muted">
                {{ t('results.detail.parameters') }}
              </h4>
              <div class="flex flex-wrap gap-x-4 gap-y-0.5">
                <span v-for="row in _parameterRows" :key="row.key" class="text-label">
                  <span class="text-muted">{{ row.key }}:</span>
                  <span class="numeric"> {{ row.value }}</span>
                </span>
              </div>
            </div>
          </section>
          <div class="grid gap-3 min-[900px]:grid-cols-2" data-testid="results-blocks">
            <section
              class="rounded-md border border-border bg-surface p-3"
              data-testid="results-block-origin"
            >
              <h4 class="pb-2 text-label font-semibold text-muted">
                {{ t('results.blocks.origin') }}
              </h4>
              <dl class="grid grid-cols-2 gap-x-4 gap-y-1">
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.fidelity') }}</dt>
                  <dd class="text-body">{{ results.detail.fidelityLabel }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.fillModel') }}</dt>
                  <dd class="text-body">{{ results.detail.fillModel }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.universe') }}</dt>
                  <dd class="text-body">
                    {{ results.detail.universe ?? t('results.detail.notSupplied') }}
                  </dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.symbolSource') }}</dt>
                  <dd class="text-body">
                    {{ results.detail.symbolId }} · {{ results.detail.source }}
                  </dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.timeframe') }}</dt>
                  <dd class="text-body">{{ results.detail.timeframe }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.origin.tradesPerMonth') }}</dt>
                  <dd class="numeric text-body">
                    {{ formatBlockValue(_span?.tradesPerMonth) }}
                  </dd>
                </div>
                <div class="flex flex-col col-span-2">
                  <dt class="text-caption text-muted">{{ t('results.origin.period') }}</dt>
                  <dd class="text-body">{{ _periodLabel }}</dd>
                </div>
              </dl>
            </section>
            <section
              class="rounded-md border border-border bg-surface p-3"
              data-testid="results-block-outliers"
            >
              <h4 class="pb-2 text-label font-semibold text-muted">
                {{ t('results.blocks.outliers') }}
              </h4>
              <dl class="grid grid-cols-2 gap-x-4 gap-y-1">
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.outliers.avgRExTop5') }}</dt>
                  <dd class="numeric text-body">{{ formatBlockValue(_outliers?.avgRExTop5) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.outliers.avgRExBest') }}</dt>
                  <dd class="numeric text-body">{{ formatBlockValue(_outliers?.avgRExBest) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.outliers.medianR') }}</dt>
                  <dd class="numeric text-body">{{ formatBlockValue(_outliers?.medianR) }}</dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.outliers.top5Share') }}</dt>
                  <dd class="numeric text-body">
                    {{ formatBlockValue(_outliers?.top5SharePct) }}
                  </dd>
                </div>
              </dl>
              <p
                v-if="_outliers?.outlierCarried"
                class="mt-2 rounded border border-danger px-2 py-1 text-label font-semibold text-danger"
                data-testid="results-outlier-carried"
                role="alert"
              >
                {{ t('results.outliers.carried') }}
              </p>
            </section>
            <section
              class="rounded-md border border-border bg-surface p-3"
              data-testid="results-block-cost"
            >
              <h4 class="pb-2 text-label font-semibold text-muted">
                {{ t('results.blocks.costFragility') }}
              </h4>
              <dl class="grid grid-cols-2 gap-x-4 gap-y-1">
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.cost.medianHoldBars') }}</dt>
                  <dd class="numeric text-body">
                    {{ formatBlockValue(_costFragility?.medianHoldBars) }}
                  </dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.cost.totalCostShare') }}</dt>
                  <dd class="numeric text-body">
                    {{ formatBlockValue(_costFragility?.totalCostSharePct) }}
                  </dd>
                </div>
                <div class="flex flex-col">
                  <dt class="text-caption text-muted">{{ t('results.cost.netAvgRAt2x') }}</dt>
                  <dd class="numeric text-body">
                    {{ formatBlockValue(_costFragility?.netAvgRAt2xCosts) }}
                  </dd>
                </div>
              </dl>
              <p
                v-if="_costFragility?.costFragile"
                class="mt-2 rounded border border-danger px-2 py-1 text-label font-semibold text-danger"
                data-testid="results-cost-fragile"
                role="alert"
              >
                {{ t('results.cost.fragile') }}
              </p>
            </section>
            <section
              class="rounded-md border border-border bg-surface p-3"
              data-testid="results-block-gates"
            >
              <h4 class="pb-2 text-label font-semibold text-muted">
                {{ t('results.blocks.gateVariants') }}
              </h4>
              <p v-if="!_gateVariants" class="text-label text-muted">
                {{ t('results.blocks.gatesNone') }}
              </p>
              <dl v-else class="grid grid-cols-1 gap-y-1">
                <div v-for="row in _gateRows" :key="row.key" class="flex flex-col">
                  <dt class="text-caption text-muted">{{ row.label }}</dt>
                  <dd class="numeric text-body">{{ row.value }}</dd>
                </div>
              </dl>
            </section>
          </div>
          <section
            v-if="_equitySeries.length > 0"
            class="rounded-md border border-border bg-surface p-2"
            data-testid="results-equity"
          >
            <h4 class="px-1 pb-1 text-label font-semibold text-muted">
              {{ t('results.detail.equityCurve') }}
            </h4>
            <LineChart :series="_equitySeries" :height="180" />
          </section>
          <section
            class="rounded-md border border-border bg-surface p-2"
            data-testid="results-price-chart"
          >
            <h4 class="px-1 pb-1 text-label font-semibold text-muted">
              {{
                t('results.detail.tradesOnPrice', {
                  symbol: results.detail.symbolId,
                  timeframe: results.detail.timeframe,
                })
              }}
            </h4>
            <ResultChart
              :candles="results.candles"
              :trades="results.detail.trades"
              :plots="_overlayPlots"
              :height="320"
            />
            <p v-if="results.candles.length === 0" class="px-1 pt-1 text-caption text-muted">
              {{ t('results.detail.noPriceHistory') }}
            </p>
          </section>
          <section
            v-for="plot in _panelPlots"
            :key="plot.id"
            class="rounded-md border border-border bg-surface p-2"
            data-testid="results-panel-plot"
          >
            <h4 class="px-1 pb-1 text-label font-semibold text-muted">{{ plot.title }}</h4>
            <LineChart :series="panelSeries(plot.id)" :height="150" />
          </section>
          <section
            class="overflow-x-auto rounded-md border border-border bg-surface p-2"
            data-testid="results-trades"
          >
            <h4 class="px-1 pb-1 text-label font-semibold text-muted">
              {{ t('results.detail.tradesHeading', { count: results.detail.trades.length }) }}
            </h4>
            <table class="w-full text-left text-label">
              <thead>
                <tr class="text-muted">
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.side') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.entry') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.exit') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.entryPx') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.exitPx') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.r') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.pnl') }}</th>
                  <th class="px-1 py-0.5 font-medium">{{ t('results.table.reason') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(trade, index) in results.detail.trades"
                  :key="trade.id ?? index"
                  class="border-t border-border"
                >
                  <td
                    class="px-1 py-0.5"
                    :class="trade.direction === 'long' ? 'text-long' : 'text-short'"
                  >
                    {{ trade.direction }}
                  </td>
                  <td class="numeric px-1 py-0.5">{{ formatLocaleTimeMs(trade.entryTimeMs) }}</td>
                  <td class="numeric px-1 py-0.5">{{ formatLocaleTimeMs(trade.exitTimeMs) }}</td>
                  <td class="numeric px-1 py-0.5">{{ trade.entryPrice }}</td>
                  <td class="numeric px-1 py-0.5">{{ trade.exitPrice }}</td>
                  <td class="numeric px-1 py-0.5">
                    {{ trade.rMultiple === undefined ? '' : formatNumber(trade.rMultiple) }}
                  </td>
                  <td class="numeric px-1 py-0.5">{{ formatCents(trade.pnlCents) }}</td>
                  <td class="px-1 py-0.5">{{ trade.exitReason ?? '' }}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>
        <div
          v-else
          class="flex flex-1 items-center justify-center rounded-md border border-border bg-surface p-6 text-body text-muted"
        >
          {{ t('results.detail.selectRun') }}
        </div>
      </div>
    </div>
  </section>
</template>
