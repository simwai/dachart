<script setup lang="ts">
import {
  PhArrowsLeftRight,
  PhEye,
  PhPause,
  PhPlay,
  PhPlus,
  PhSignIn,
  PhStop,
  PhTrash,
  PhUserPlus,
  PhWarning,
  PhX,
} from '@phosphor-icons/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { FUNDING_SOURCES } from '@dachart/shared/candle-helpers.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import { PAPER_TIMEFRAMES, type PaperInstanceView } from '@dachart/shared/paper.js'
import AppButton from '../components/app-button.vue'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { formatDateTime, formatNumber } from '../i18n'
import { useAuthStore } from '../stores/auth-store'
import { usePaperStore } from '../stores/paper-store'
import PaperDetail from './paper-detail.vue'

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const paper = usePaperStore()

const _scriptId = ref('')
const _symbolId = ref('BTCUSDT')
const _source = ref<CandleSource>('bybit')
const _timeframe = ref<string>('1h')
const _capital = ref('10000')
const _commission = ref('0.05')
const _slippage = ref('0')

const _runningCount = computed(() => paper.runningCount)
const _serviceLine = computed(() => {
  if (paper.serviceSinceMs === undefined) {
    return ''
  }
  const since = formatDateTime(new Date(paper.serviceSinceMs), {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return `${t('paper.service.running')} · ${t('paper.service.since')} ${since} · ${paper.instances.length} ${t('paper.service.instances')} · ${_runningCount.value} ${t('paper.service.active')}`
})

let _poll: ReturnType<typeof setInterval> | undefined

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await paper.load(token)
    await paper.loadSavedScripts(token)
    const first = paper.savedScripts[0]
    if (first && _scriptId.value === '') {
      _scriptId.value = first.id
    }
    // The list is a live surface: fills land as candles close, and a
    // stale card would read as a stalled service.
    _poll = setInterval(() => {
      const current = auth.accessToken
      if (current) {
        void paper.load(current)
        const openId = paper.detail?.instance.id
        if (openId) {
          void paper.loadDetail(current, openId)
        }
      }
    }, 15_000)
  }
})

onUnmounted(() => {
  if (_poll !== undefined) {
    clearInterval(_poll)
  }
})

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

function statusLabel(instance: PaperInstanceView): string {
  return t(`paper.state.${instance.status}`)
}

// A sparkline is a polyline over the booked equity points; with fewer
// than two points there is no shape to show and the card stays clean.
function sparklinePoints(curve: ReadonlyArray<{ equity: number }>): string | undefined {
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
      const y = 26 - ((value - min) / span) * 24
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

async function createInstance(): Promise<void> {
  const token = auth.accessToken
  const capital = Number(_capital.value)
  const commission = Number(_commission.value)
  const slippage = Number(_slippage.value)
  if (
    !token ||
    _scriptId.value === '' ||
    _symbolId.value.trim() === '' ||
    !Number.isFinite(capital) ||
    capital <= 0 ||
    !Number.isFinite(commission) ||
    commission < 0 ||
    !Number.isFinite(slippage) ||
    slippage < 0
  ) {
    return
  }
  const created = await paper.create(token, {
    scriptId: _scriptId.value,
    symbolId: _symbolId.value.trim().toUpperCase(),
    source: _source.value,
    timeframe: _timeframe.value,
    properties: {
      initial_capital: capital,
      commission_type: 'commission.percent',
      commission_value: commission,
      slippage,
    },
  })
  if (created) {
    trackAnalyticsEvent(ANALYTICS_EVENT.paperInstanceCreated)
    await paper.start(token, created.id)
    trackAnalyticsEvent(ANALYTICS_EVENT.paperInstanceStarted)
  }
}

function act(action: 'pause' | 'resume' | 'stop' | 'remove', instance: PaperInstanceView): void {
  const token = auth.accessToken
  if (!token) {
    return
  }
  if (action === 'stop' && !window.confirm(t('paper.card.stopConfirm'))) {
    return
  }
  const lifecycleEvent = {
    pause: ANALYTICS_EVENT.paperInstancePaused,
    resume: ANALYTICS_EVENT.paperInstanceResumed,
    stop: ANALYTICS_EVENT.paperInstanceStopped,
    remove: ANALYTICS_EVENT.paperInstanceRemoved,
  }[action]
  void paper[action](token, instance.id).then(() => {
    trackAnalyticsEvent(lifecycleEvent)
  })
}

function startInstance(instance: PaperInstanceView): void {
  const token = auth.accessToken
  if (token) {
    void paper.start(token, instance.id).then(() => {
      trackAnalyticsEvent(ANALYTICS_EVENT.paperInstanceStarted)
    })
  }
}

function openDetail(instance: PaperInstanceView): void {
  const token = auth.accessToken
  if (token) {
    trackAnalyticsEvent(ANALYTICS_EVENT.paperDetailOpened)
    void paper.loadDetail(token, instance.id)
  }
}
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="paper-view"
    :aria-label="t('paper.title')"
  >
    <div class="flex w-full flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhArrowsLeftRight :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-base font-semibold">{{ t('paper.title') }}</h2>
        <span class="text-xs text-muted">{{ t('paper.subtitle') }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('paper.closeTooltip')"
          testid="paper-close"
          @click="emit('close')"
        />
      </header>

      <div class="flex items-center gap-2" role="tablist" :aria-label="t('paper.title')">
        <button
          type="button"
          role="tab"
          aria-selected="true"
          class="rounded-md border border-accent bg-surface px-3 py-1.5 text-[13px] font-semibold"
          data-testid="paper-mode-paper"
        >
          {{ t('paper.mode.paper') }}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="false"
          disabled
          class="cursor-not-allowed rounded-md border border-border bg-surface-muted px-3 py-1.5 text-[13px] text-muted"
          data-testid="paper-mode-live"
          :title="t('paper.mode.liveNote')"
        >
          {{ t('paper.mode.live') }}
        </button>
        <span class="text-[11px] text-muted">{{ t('paper.mode.liveNote') }}</span>
      </div>

      <p v-if="paper.error" class="text-sm text-danger" role="alert">{{ paper.error }}</p>

      <section
        v-if="!auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="paper-guest-section"
        :aria-label="t('paper.guest.ariaLabel')"
      >
        <h3 class="text-[13px] font-semibold">{{ t('paper.guest.heading') }}</h3>
        <p class="text-[13px] text-muted">{{ t('paper.guest.body') }}</p>
        <div class="flex flex-wrap gap-2">
          <AppButton
            :icon="PhUserPlus"
            :label="t('paper.guest.createAccount')"
            variant="primary"
            testid="paper-guest-signup"
            @click="auth.requestAuthScreen('register')"
          />
          <AppButton
            :icon="PhSignIn"
            :label="t('paper.guest.logIn')"
            variant="ghost"
            testid="paper-guest-login"
            @click="auth.requestAuthScreen('sign-in')"
          />
        </div>
      </section>

      <template v-if="auth.isAuthenticated">
        <p v-if="_serviceLine" class="text-xs text-muted" data-testid="paper-service-line">
          {{ _serviceLine }}
        </p>

        <PaperDetail v-if="paper.detail" @back="paper.clearDetail()" />

        <template v-if="!paper.detail">
          <section
            v-if="paper.aggregates"
            class="flex w-full max-w-xl flex-col gap-1 rounded-md border border-border bg-surface p-3"
            data-testid="paper-summary"
            :aria-label="t('paper.summary.ariaLabel')"
          >
            <h3 class="text-[13px] font-semibold">{{ t('paper.summary.heading') }}</h3>
            <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span class="text-lg font-semibold">
                {{
                  formatNumber(paper.aggregates.totalEquity, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
                }}
              </span>
              <span :class="pnlClass(paper.aggregates.netPnl)" class="text-[13px]">
                {{ signed(paper.aggregates.netPnl) }}
              </span>
            </div>
            <svg
              v-if="sparklinePoints(paper.aggregates.equityCurve)"
              viewBox="0 0 100 28"
              preserveAspectRatio="none"
              class="h-7 w-full text-accent"
              aria-hidden="true"
            >
              <polyline
                :points="sparklinePoints(paper.aggregates.equityCurve)"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                vector-effect="non-scaling-stroke"
              />
            </svg>
          </section>

          <section
            class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
            data-testid="paper-create-section"
            :aria-label="t('paper.create.ariaLabel')"
          >
            <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
              <PhPlus :size="16" aria-hidden="true" /> {{ t('paper.create.heading') }}
            </h3>
            <p class="text-[11px] text-muted">{{ t('paper.create.note') }}</p>
            <p v-if="paper.savedScripts.length === 0" class="text-[13px] text-muted">
              {{ t('paper.create.noScripts') }}
            </p>
            <div v-else class="flex flex-wrap gap-2">
              <label class="flex min-w-40 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.script') }}</span>
                <select
                  v-model="_scriptId"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-script"
                >
                  <option v-for="script in paper.savedScripts" :key="script.id" :value="script.id">
                    {{ script.name }}
                  </option>
                </select>
              </label>
              <label class="flex min-w-28 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.symbol') }}</span>
                <input
                  v-model="_symbolId"
                  type="text"
                  maxlength="20"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] uppercase outline-none focus:border-accent"
                  data-testid="paper-symbol"
                  placeholder="BTCUSDT"
                />
              </label>
              <label class="flex min-w-28 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.source') }}</span>
                <select
                  v-model="_source"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-source"
                >
                  <option v-for="source in FUNDING_SOURCES" :key="source" :value="source">
                    {{ source }}
                  </option>
                </select>
              </label>
              <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.timeframe') }}</span>
                <select
                  v-model="_timeframe"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-timeframe"
                >
                  <option v-for="timeframe in PAPER_TIMEFRAMES" :key="timeframe" :value="timeframe">
                    {{ timeframe }}
                  </option>
                </select>
              </label>
              <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.capital') }}</span>
                <input
                  v-model="_capital"
                  type="number"
                  min="1"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-capital"
                />
              </label>
              <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.commission') }}</span>
                <input
                  v-model="_commission"
                  type="number"
                  min="0"
                  step="0.01"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-commission"
                />
              </label>
              <label class="flex min-w-24 flex-1 flex-col gap-1 text-[13px]">
                <span class="text-muted">{{ t('paper.create.slippage') }}</span>
                <input
                  v-model="_slippage"
                  type="number"
                  min="0"
                  step="1"
                  class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] outline-none focus:border-accent"
                  data-testid="paper-slippage"
                />
              </label>
            </div>
            <div v-if="paper.savedScripts.length > 0">
              <AppButton
                :icon="PhPlay"
                :label="t('paper.create.submit')"
                variant="primary"
                testid="paper-create-submit"
                @click="createInstance"
              />
            </div>
          </section>

          <section
            v-if="paper.instances.length === 0"
            class="flex w-full max-w-xl flex-col gap-1 rounded-md border border-border bg-surface p-3"
            data-testid="paper-empty"
          >
            <h3 class="text-[13px] font-semibold">{{ t('paper.empty.heading') }}</h3>
            <p class="text-[13px] text-muted">{{ t('paper.empty.body') }}</p>
          </section>

          <ul class="flex w-full max-w-xl flex-col gap-2" data-testid="paper-instance-list">
            <li
              v-for="instance in paper.instances"
              :key="instance.id"
              class="flex flex-col gap-1.5 rounded-md border border-border bg-surface p-3"
              :data-testid="`paper-instance-${instance.id}`"
            >
              <div class="flex flex-wrap items-baseline gap-x-2">
                <span class="text-[13px] font-semibold">{{ instance.name }}</span>
                <span
                  class="rounded-sm border border-border px-1 text-[11px]"
                  :class="instance.status === 'error' ? 'text-danger' : 'text-muted'"
                >
                  {{ statusLabel(instance) }}
                </span>
                <span class="text-[11px] text-muted">
                  {{ instance.symbolId }} · {{ instance.source }} · {{ instance.timeframe }}
                </span>
                <span class="flex-1" />
                <span class="text-[13px] font-semibold">
                  {{ money(instance.equity, instance.currency) }}
                </span>
                <span :class="pnlClass(instance.netPnl)" class="text-[13px]">
                  {{ signedMoney(instance.netPnl, instance.currency) }}
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-x-3 text-[12px] text-muted">
                <span v-if="instance.position">
                  {{
                    instance.position.direction === 'long'
                      ? t('paper.card.long')
                      : t('paper.card.short')
                  }}
                  {{ formatNumber(instance.position.qty, { maximumFractionDigits: 6 }) }} @
                  {{ formatNumber(instance.position.avgPrice, { maximumFractionDigits: 4 }) }}
                </span>
                <span v-else>{{ t('paper.card.noPosition') }}</span>
                <span>{{ instance.tradeCount }} {{ t('paper.card.trades') }}</span>
                <span v-if="instance.fundingTotal !== null">
                  Funding {{ signedMoney(instance.fundingTotal, instance.currency) }}
                </span>
              </div>
              <p
                v-if="instance.fundingIncomplete"
                class="flex items-center gap-1 text-[11px] text-danger"
              >
                <PhWarning :size="13" aria-hidden="true" />
                {{ t('paper.card.fundingUncovered') }}
              </p>
              <p v-if="instance.lastError" class="text-[11px] text-danger" role="alert">
                {{ instance.lastError }}
              </p>
              <p
                v-if="instance.status === 'stopping'"
                class="text-[11px] text-accent"
                data-testid="paper-stopping-note"
              >
                {{ t('paper.card.stoppingNote') }}
              </p>
              <svg
                v-if="sparklinePoints(instance.equityCurve)"
                viewBox="0 0 100 28"
                preserveAspectRatio="none"
                class="h-6 w-full text-accent"
                aria-hidden="true"
              >
                <polyline
                  :points="sparklinePoints(instance.equityCurve)"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  vector-effect="non-scaling-stroke"
                />
              </svg>
              <div class="flex flex-wrap gap-1.5">
                <AppButton
                  :icon="PhEye"
                  :label="t('paper.card.details')"
                  testid="paper-details"
                  @click="openDetail(instance)"
                />
                <AppButton
                  v-if="instance.status === 'running' || instance.status === 'error'"
                  :icon="PhPause"
                  :label="t('paper.card.pause')"
                  testid="paper-pause"
                  @click="act('pause', instance)"
                />
                <AppButton
                  v-if="instance.status === 'paused'"
                  :icon="PhPlay"
                  :label="t('paper.card.resume')"
                  testid="paper-resume"
                  @click="act('resume', instance)"
                />
                <AppButton
                  v-if="instance.status === 'stopped' && !instance.stoppedAt"
                  :icon="PhPlay"
                  :label="t('paper.card.start')"
                  testid="paper-start"
                  @click="startInstance(instance)"
                />
                <AppButton
                  v-if="
                    instance.status === 'running' ||
                    instance.status === 'paused' ||
                    instance.status === 'error'
                  "
                  :icon="PhStop"
                  :label="t('paper.card.stop')"
                  testid="paper-stop"
                  @click="act('stop', instance)"
                />
                <AppButton
                  v-if="instance.status === 'stopped'"
                  :icon="PhTrash"
                  :label="t('paper.card.remove')"
                  variant="danger"
                  testid="paper-remove"
                  @click="act('remove', instance)"
                />
              </div>
            </li>
          </ul>
        </template>

        <footer class="flex w-full max-w-xl flex-col gap-1 text-[11px] text-muted">
          <p>{{ t('paper.disclosure.fills') }}</p>
          <p>{{ t('paper.disclosure.funding') }}</p>
          <p>{{ t('paper.disclosure.nature') }}</p>
        </footer>
      </template>
    </div>
  </section>
</template>
