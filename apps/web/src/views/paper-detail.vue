<script setup lang="ts">
import {
  PhArrowLeft,
  PhDownloadSimple,
  PhFloppyDisk,
  PhPause,
  PhPlay,
  PhStop,
  PhTrash,
  PhWarning,
} from '@phosphor-icons/vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { PaperDetailResponse } from '@dachart/shared/paper.js'
import AppButton from '../components/app-button.vue'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { formatDateTime, formatNumber } from '../i18n'
import { useAuthStore } from '../stores/auth-store'
import { usePaperStore } from '../stores/paper-store'

const emit = defineEmits<{ back: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const paper = usePaperStore()

const _detail = computed<PaperDetailResponse | undefined>(() => paper.detail)
const _instance = computed(() => _detail.value?.instance)

const _capital = ref('')
const _commission = ref('')
const _slippage = ref('')

let _poll: ReturnType<typeof setInterval> | undefined

function seedEditForm(): void {
  const properties = _detail.value?.effectiveProperties ?? []
  const current = (key: string): number | undefined => {
    const value = properties.find((property) => property.key === key)?.current
    return typeof value === 'number' ? value : undefined
  }
  _capital.value = String(current('initial_capital') ?? _instance.value?.capital ?? '')
  _commission.value = String(current('commission_value') ?? '')
  _slippage.value = String(current('slippage') ?? '')
}

onMounted(() => {
  seedEditForm()
  // The detail is a live surface for the same reason the list is:
  // a winding-down instance changes state here, not on a reload.
  _poll = setInterval(() => {
    const token = auth.accessToken
    const id = _instance.value?.id
    if (token && id) {
      void paper.loadDetail(token, id)
    }
  }, 15_000)
})

onUnmounted(() => {
  if (_poll !== undefined) {
    clearInterval(_poll)
  }
})

watch(
  () => _instance.value?.id,
  () => {
    seedEditForm()
  },
)

function money(value: number, currency: string): string {
  return `${formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}

function signedMoney(value: number, currency: string): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${money(value, currency)}`
}

function signed(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function pnlClass(value: number): string {
  if (value > 0) {
    return 'text-long'
  }
  if (value < 0) {
    return 'text-short'
  }
  return 'text-muted'
}

function when(timeMs: number): string {
  return formatDateTime(new Date(timeMs), { dateStyle: 'medium', timeStyle: 'short' })
}

// Event timestamps arrive as epoch-second strings (the server's
// clock format), unlike the millisecond times everywhere else here.
function eventWhen(createdAt: string): string {
  const seconds = Number(createdAt)
  return Number.isFinite(seconds) ? when(seconds * 1000) : createdAt
}

function chartPoints(curve: ReadonlyArray<{ equity: number }>): string | undefined {
  if (curve.length < 2) {
    return undefined
  }
  const values = curve.map((point) => point.equity)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 58 - ((value - min) / span) * 56
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function eventDetail(detail: Readonly<Record<string, unknown>>): string {
  if (typeof detail['message'] === 'string') {
    return detail['message']
  }
  if (typeof detail['bars'] === 'number') {
    return `${detail['bars']} bars`
  }
  const entries = Object.entries(detail)
  return entries.length === 0
    ? ''
    : entries.map(([key, value]) => `${key}: ${String(value)}`).join(' · ')
}

async function act(action: 'pause' | 'resume' | 'stop' | 'remove'): Promise<void> {
  const token = auth.accessToken
  const instance = _instance.value
  if (!token || !instance) {
    return
  }
  if (action === 'stop' && !window.confirm(t('paper.card.stopConfirm'))) {
    return
  }
  if (action === 'remove') {
    emit('back')
  }
  const done = await paper[action](token, instance.id)
  if (done) {
    trackAnalyticsEvent(
      {
        pause: ANALYTICS_EVENT.paperInstancePaused,
        resume: ANALYTICS_EVENT.paperInstanceResumed,
        stop: ANALYTICS_EVENT.paperInstanceStopped,
        remove: ANALYTICS_EVENT.paperInstanceRemoved,
      }[action],
    )
  }
  if (action !== 'remove') {
    await paper.loadDetail(token, instance.id)
  }
}

function startInstance(): void {
  const token = auth.accessToken
  const instance = _instance.value
  if (token && instance) {
    void paper
      .start(token, instance.id)
      .then((done) => {
        if (done) {
          trackAnalyticsEvent(ANALYTICS_EVENT.paperInstanceStarted)
        }
      })
      .then(() => paper.loadDetail(token, instance.id))
  }
}

function exportCsv(): void {
  const token = auth.accessToken
  const instance = _instance.value
  if (token && instance) {
    void paper.exportCsv(token, instance.id).then((done) => {
      if (done) {
        trackAnalyticsEvent(ANALYTICS_EVENT.paperExportDownloaded)
      }
    })
  }
}

async function saveSettings(): Promise<void> {
  const token = auth.accessToken
  const instance = _instance.value
  const detail = _detail.value
  if (!token || !instance || !detail) {
    return
  }
  const capital = Number(_capital.value)
  const commission = Number(_commission.value)
  const slippage = Number(_slippage.value)
  if (
    !Number.isFinite(capital) ||
    capital <= 0 ||
    !Number.isFinite(commission) ||
    commission < 0 ||
    !Number.isFinite(slippage) ||
    slippage < 0
  ) {
    return
  }
  const typeValue = detail.effectiveProperties.find(
    (property) => property.key === 'commission_type',
  )?.current
  const commissionType =
    typeValue === 'commission.cash_per_contract' || typeValue === 'commission.cash_per_order'
      ? typeValue
      : 'commission.percent'
  await paper.updateSettings(token, instance.id, {
    properties: {
      initial_capital: capital,
      commission_type: commissionType,
      commission_value: commission,
      slippage,
    },
  })
}
</script>

<template>
  <section
    v-if="_instance && _detail"
    class="flex w-full max-w-xl flex-col gap-3"
    data-testid="paper-detail"
    :aria-label="t('paper.detail.ariaLabel')"
  >
    <div class="flex flex-wrap items-center gap-2">
      <AppButton
        :icon="PhArrowLeft"
        :label="t('paper.detail.back')"
        testid="paper-detail-back"
        @click="emit('back')"
      />
      <span class="text-[13px] font-semibold">{{ _instance.name }}</span>
      <span
        class="rounded-sm border border-border px-1 text-[11px]"
        :class="_instance.status === 'error' ? 'text-danger' : 'text-muted'"
      >
        {{ t(`paper.state.${_instance.status}`) }}
      </span>
      <span class="text-[11px] text-muted">
        {{ _instance.symbolId }} · {{ _instance.source }} · {{ _instance.timeframe }}
      </span>
    </div>

    <p
      v-if="_instance.status === 'stopping'"
      class="rounded-md border border-accent bg-surface px-3 py-2 text-[12px]"
      data-testid="paper-detail-stopping-note"
    >
      {{ t('paper.card.stoppingNote') }}
    </p>
    <p v-if="_instance.fundingIncomplete" class="flex items-center gap-1 text-[11px] text-danger">
      <PhWarning :size="13" aria-hidden="true" />
      {{ t('paper.card.fundingUncovered') }}
    </p>
    <p v-if="_instance.lastError" class="text-[11px] text-danger" role="alert">
      {{ _instance.lastError }}
    </p>

    <section
      class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
      :aria-label="t('paper.detail.equity')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.equity') }}</h3>
      <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span class="text-lg font-semibold">{{ money(_instance.equity, _instance.currency) }}</span>
        <span :class="pnlClass(_instance.netPnl)" class="text-[13px]">
          {{ signedMoney(_instance.netPnl, _instance.currency) }}
        </span>
        <span class="text-[12px] text-muted">
          {{ t('paper.card.trades') }}: {{ _instance.tradeCount }}
        </span>
        <span v-if="_instance.fundingTotal !== null" class="text-[12px] text-muted">
          Funding {{ signedMoney(_instance.fundingTotal, _instance.currency) }}
        </span>
      </div>
      <svg
        v-if="chartPoints(_detail.equity)"
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        class="h-24 w-full text-accent"
        aria-hidden="true"
      >
        <polyline
          :points="chartPoints(_detail.equity)"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <div class="flex flex-col gap-0.5 text-[12px]">
        <span>
          {{ t('paper.detail.position') }}:
          <template v-if="_instance.position">
            {{
              _instance.position.direction === 'long' ? t('paper.card.long') : t('paper.card.short')
            }}
            {{ formatNumber(_instance.position.qty, { maximumFractionDigits: 6 }) }} @
            {{ formatNumber(_instance.position.avgPrice, { maximumFractionDigits: 4 }) }}
            · {{ when(_instance.position.entryTimeMs) }}
          </template>
          <span v-else class="text-muted">{{ t('paper.card.noPosition') }}</span>
        </span>
        <span v-if="_instance.strategyPosition" class="text-muted">
          {{ t('paper.detail.strategyPosition') }}:
          {{
            _instance.strategyPosition.direction === 'long'
              ? t('paper.card.long')
              : t('paper.card.short')
          }}
          {{ formatNumber(_instance.strategyPosition.qty, { maximumFractionDigits: 6 }) }} @
          {{ formatNumber(_instance.strategyPosition.avgPrice, { maximumFractionDigits: 4 }) }}
        </span>
      </div>
      <div class="flex flex-wrap gap-1.5 pt-1">
        <AppButton
          v-if="_instance.status === 'running' || _instance.status === 'error'"
          :icon="PhPause"
          :label="t('paper.card.pause')"
          testid="paper-detail-pause"
          @click="act('pause')"
        />
        <AppButton
          v-if="_instance.status === 'paused'"
          :icon="PhPlay"
          :label="t('paper.card.resume')"
          testid="paper-detail-resume"
          @click="act('resume')"
        />
        <AppButton
          v-if="_instance.status === 'stopped' && !_instance.stoppedAt"
          :icon="PhPlay"
          :label="t('paper.card.start')"
          testid="paper-detail-start"
          @click="startInstance"
        />
        <AppButton
          v-if="
            _instance.status === 'running' ||
            _instance.status === 'paused' ||
            _instance.status === 'error'
          "
          :icon="PhStop"
          :label="t('paper.card.stop')"
          testid="paper-detail-stop"
          @click="act('stop')"
        />
        <AppButton
          :icon="PhDownloadSimple"
          :label="t('paper.detail.exportCsv')"
          testid="paper-detail-export"
          @click="exportCsv"
        />
        <AppButton
          v-if="_instance.status === 'stopped'"
          :icon="PhTrash"
          :label="t('paper.card.remove')"
          variant="danger"
          testid="paper-detail-remove"
          @click="act('remove')"
        />
      </div>
    </section>

    <section
      v-if="!_instance.startedAt"
      class="flex flex-col gap-2 rounded-md border border-border bg-surface p-3"
      data-testid="paper-detail-edit"
      :aria-label="t('paper.detail.edit.heading')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.edit.heading') }}</h3>
      <p class="text-[11px] text-muted">{{ t('paper.detail.edit.note') }}</p>
      <div class="flex flex-wrap gap-2">
        <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
          <span class="text-muted">{{ t('paper.detail.edit.capital') }}</span>
          <input
            v-model="_capital"
            type="number"
            min="1"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
            data-testid="paper-detail-capital"
          />
        </label>
        <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
          <span class="text-muted">{{ t('paper.detail.edit.commission') }}</span>
          <input
            v-model="_commission"
            type="number"
            min="0"
            step="0.01"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
            data-testid="paper-detail-commission"
          />
        </label>
        <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
          <span class="text-muted">{{ t('paper.detail.edit.slippage') }}</span>
          <input
            v-model="_slippage"
            type="number"
            min="0"
            step="1"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
            data-testid="paper-detail-slippage"
          />
        </label>
      </div>
      <div>
        <AppButton
          :icon="PhFloppyDisk"
          :label="t('paper.detail.edit.save')"
          variant="primary"
          testid="paper-detail-save-settings"
          @click="saveSettings"
        />
      </div>
    </section>

    <section
      class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
      :aria-label="t('paper.detail.properties')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.properties') }}</h3>
      <dl class="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12px]">
        <template v-for="property in _detail.effectiveProperties" :key="property.key">
          <dt class="text-muted">{{ property.title }}</dt>
          <dd>{{ property.current }}</dd>
        </template>
      </dl>
    </section>

    <section
      class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
      :aria-label="t('paper.detail.trades')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.trades') }}</h3>
      <p v-if="_detail.trades.length === 0" class="text-[12px] text-muted">
        {{ t('paper.detail.noTrades') }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-[12px]">
          <thead>
            <tr class="text-muted">
              <th class="py-0.5 pr-2 font-medium">{{ t('paper.detail.entry') }}</th>
              <th class="py-0.5 pr-2 font-medium">{{ t('paper.detail.exit') }}</th>
              <th class="py-0.5 pr-2 font-medium">{{ t('paper.detail.side') }}</th>
              <th class="py-0.5 pr-2 text-right font-medium">{{ t('paper.detail.qty') }}</th>
              <th class="py-0.5 pr-2 text-right font-medium">{{ t('paper.detail.pnl') }}</th>
              <th class="py-0.5 text-right font-medium">{{ t('paper.detail.fundingColumn') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="trade in _detail.trades" :key="trade.id" class="border-t border-border">
              <td class="py-0.5 pr-2 whitespace-nowrap">{{ when(trade.entryTimeMs) }}</td>
              <td class="py-0.5 pr-2 whitespace-nowrap">{{ when(trade.exitTimeMs) }}</td>
              <td class="py-0.5 pr-2">
                {{ trade.direction === 'long' ? t('paper.card.long') : t('paper.card.short') }}
                {{ formatNumber(trade.entryPrice, { maximumFractionDigits: 4 }) }} →
                {{ formatNumber(trade.exitPrice, { maximumFractionDigits: 4 }) }}
              </td>
              <td class="py-0.5 pr-2 text-right">
                {{ formatNumber(trade.qty, { maximumFractionDigits: 6 }) }}
              </td>
              <td class="py-0.5 pr-2 text-right" :class="pnlClass(trade.pnl)">
                {{ signed(trade.pnl) }}
              </td>
              <td class="py-0.5 text-right">
                <template v-if="trade.fundingTotal !== null">
                  {{ signed(trade.fundingTotal) }}
                </template>
                <span v-else class="text-muted">–</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section
      class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
      :aria-label="t('paper.detail.funding')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.funding') }}</h3>
      <p v-if="_detail.funding.length === 0" class="text-[12px] text-muted">
        {{ t('paper.detail.noFunding') }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-[12px]">
          <thead>
            <tr class="text-muted">
              <th class="py-0.5 pr-2 font-medium">{{ t('paper.detail.settledAt') }}</th>
              <th class="py-0.5 pr-2 text-right font-medium">{{ t('paper.detail.rate') }}</th>
              <th class="py-0.5 pr-2 text-right font-medium">{{ t('paper.detail.price') }}</th>
              <th class="py-0.5 text-right font-medium">{{ t('paper.detail.amount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="line in _detail.funding" :key="line.id" class="border-t border-border">
              <td class="py-0.5 pr-2 whitespace-nowrap">{{ when(line.settledAtMs) }}</td>
              <td class="py-0.5 pr-2 text-right">
                {{ formatNumber(line.rate * 100, { maximumFractionDigits: 4 }) }}%
              </td>
              <td class="py-0.5 pr-2 text-right">
                {{ formatNumber(line.price, { maximumFractionDigits: 4 }) }}
              </td>
              <td class="py-0.5 text-right">
                <template v-if="line.amount !== null">{{ signed(line.amount) }}</template>
                <span v-else class="text-danger">{{ t('paper.detail.uncovered') }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section
      class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
      :aria-label="t('paper.detail.events')"
    >
      <h3 class="text-[13px] font-semibold">{{ t('paper.detail.events') }}</h3>
      <ul class="flex flex-col gap-0.5 text-[12px]">
        <li v-for="event in _detail.events" :key="event.id" class="flex flex-wrap gap-x-2">
          <span class="text-muted">{{ eventWhen(event.createdAt) }}</span>
          <span>{{ t(`paper.event.${event.type}`) }}</span>
          <span v-if="eventDetail(event.detail)" class="text-muted">
            {{ eventDetail(event.detail) }}
          </span>
        </li>
      </ul>
    </section>
  </section>
</template>
