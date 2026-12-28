<script setup lang="ts">
import {
  PhArrowClockwise,
  PhBell,
  PhClockCounterClockwise,
  PhPause,
  PhPlay,
  PhPlus,
  PhTrash,
  PhX,
} from "@phosphor-icons/vue"
import { onMounted, ref } from "vue"

import type { AlertCondition } from "../../shared/alert.js"
import type { AlertView } from "../../shared/api-types.js"
import { CRYPTO_TIMEFRAMES } from "../../shared/candle.js"
import AppButton from "../components/app-button.vue"
import { useAlertStore } from "../stores/alert-store"
import { useAuthStore } from "../stores/auth-store"

interface Props {
  initialSymbolId?: string | undefined
  initialTimeframe?: string | undefined
}

const props = withDefaults(defineProps<Props>(), {
  initialSymbolId: undefined,
  initialTimeframe: undefined,
})

const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()
const alerts = useAlertStore()

const _symbolId = ref(props.initialSymbolId ?? "BTCUSDT")
const _timeframe = ref(
  props.initialTimeframe !== undefined && CRYPTO_TIMEFRAMES.includes(props.initialTimeframe)
    ? props.initialTimeframe
    : "1h",
)
const _condition = ref<AlertCondition>("crosses_above")
const _level = ref("")
const _historyFor = ref<string | undefined>(undefined)

function formatTime(epochSeconds: string): string {
  return new Date(Number(epochSeconds) * 1000).toLocaleString()
}

function formatLevel(level: number): string {
  return level.toLocaleString("en-US", { maximumFractionDigits: 8 })
}

function conditionLabel(condition: AlertCondition): string {
  return condition === "crosses_above" ? "crosses above" : "crosses below"
}

// State is always a text label, never colour alone: a triggered alert
// and a paused one must stay distinguishable at a glance.
function stateLabel(alert: AlertView): string {
  if (alert.active) {
    return "Active"
  }
  return alert.lastTriggeredAt ? "Triggered" : "Paused"
}

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await alerts.load(token)
  }
})

async function createAlert(): Promise<void> {
  const token = auth.accessToken
  const symbolId = _symbolId.value.trim().toUpperCase()
  const level = Number(_level.value)
  if (!token || symbolId.length === 0 || !Number.isFinite(level) || level <= 0) {
    return
  }
  const created = await alerts.create(token, {
    symbolId,
    timeframe: _timeframe.value,
    condition: _condition.value,
    level,
  })
  if (created) {
    _level.value = ""
  }
}

function refresh(): void {
  const token = auth.accessToken
  if (token) {
    void alerts.load(token)
  }
}

function toggleActive(alert: AlertView): void {
  const token = auth.accessToken
  if (token) {
    void alerts.setActive(token, alert.id, !alert.active)
  }
}

function removeAlert(alertId: string): void {
  const token = auth.accessToken
  if (token) {
    void alerts.remove(token, alertId)
  }
}

function toggleHistory(alertId: string): void {
  const token = auth.accessToken
  if (!token) {
    return
  }
  if (_historyFor.value === alertId) {
    _historyFor.value = undefined
    return
  }
  _historyFor.value = alertId
  void alerts.loadTriggers(token, alertId)
}
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="alerts-view"
    aria-label="Price alerts"
  >
    <div class="mx-auto flex w-full max-w-[1400px] flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhBell :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-base font-semibold">Price alerts</h2>
        <span class="text-xs text-muted">Server-side, checked on closed candles</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          tooltip="Close price alerts"
          testid="alerts-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="alerts.error" class="text-sm text-danger" role="alert">{{ alerts.error }}</p>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-create-section"
        aria-label="Create a price alert"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhPlus :size="16" aria-hidden="true" /> New alert
        </h3>
        <p class="text-[11px] text-muted">
          Alerts are checked once a minute against closed candles only, and each alert fires once:
          after it triggers, it switches itself off and the trigger is recorded below.
        </p>
        <div class="flex flex-wrap gap-2">
          <label class="flex min-w-32 flex-1 flex-col gap-1 text-[13px]">
            <span class="text-muted">Symbol</span>
            <input
              v-model="_symbolId"
              type="text"
              maxlength="15"
              class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg uppercase outline-none focus:border-accent"
              data-testid="alert-symbol"
              aria-label="Symbol"
              placeholder="BTCUSDT"
            />
          </label>
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">Timeframe</span>
            <select
              v-model="_timeframe"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              data-testid="alert-timeframe"
              aria-label="Timeframe"
            >
              <option v-for="timeframe in CRYPTO_TIMEFRAMES" :key="timeframe" :value="timeframe">
                {{ timeframe }}
              </option>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">Condition</span>
            <select
              v-model="_condition"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              data-testid="alert-condition"
              aria-label="Condition"
            >
              <option value="crosses_above">Crosses above</option>
              <option value="crosses_below">Crosses below</option>
            </select>
          </label>
          <label class="flex min-w-32 flex-1 flex-col gap-1 text-[13px]">
            <span class="text-muted">Level</span>
            <input
              v-model="_level"
              type="number"
              step="any"
              min="0"
              class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
              data-testid="alert-level"
              aria-label="Price level"
              placeholder="65000"
              @keyup.enter="createAlert"
            />
          </label>
        </div>
        <AppButton
          :icon="PhPlus"
          label="Create alert"
          variant="primary"
          testid="alert-create"
          :disabled="_symbolId.trim().length === 0 || _level.trim().length === 0"
          @click="createAlert"
        />
      </section>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-list-section"
        aria-label="Your price alerts"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhBell :size="16" aria-hidden="true" /> Your alerts
          <span class="flex-1" />
          <AppButton
            :icon="PhArrowClockwise"
            tooltip="Refresh alerts"
            variant="ghost"
            testid="alerts-refresh"
            @click="refresh"
          />
        </h3>
        <p v-if="alerts.alerts.length === 0" class="text-[13px] text-muted">
          No alerts yet. Create one above and it will be watched on the server, even with DaChart
          closed.
        </p>
        <ul class="flex flex-col gap-1">
          <li
            v-for="alert in alerts.alerts"
            :key="alert.id"
            class="flex flex-col gap-1 rounded-md border border-border px-2 py-1"
            :data-testid="`alert-row-${alert.id}`"
          >
            <div class="flex min-h-11 items-center gap-2">
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[13px]">
                  {{ alert.symbolId }} · {{ alert.timeframe }} ·
                  {{ conditionLabel(alert.condition) }}
                  <span class="numeric">{{ formatLevel(alert.level) }}</span>
                </span>
                <span class="block truncate text-[11px] text-muted">
                  <span class="font-semibold" :class="alert.active ? 'text-accent' : 'text-muted'">
                    {{ stateLabel(alert) }}
                  </span>
                  · created {{ formatTime(alert.createdAt) }}
                  <template v-if="alert.lastTriggeredAt">
                    · triggered {{ formatTime(alert.lastTriggeredAt) }}
                  </template>
                </span>
              </span>
              <AppButton
                :icon="PhClockCounterClockwise"
                tooltip="Trigger history"
                variant="ghost"
                :active="_historyFor === alert.id"
                :testid="`alert-history-${alert.id}`"
                @click="toggleHistory(alert.id)"
              />
              <AppButton
                v-if="alert.active"
                :icon="PhPause"
                label="Pause"
                :testid="`alert-pause-${alert.id}`"
                @click="toggleActive(alert)"
              />
              <AppButton
                v-else
                :icon="PhPlay"
                label="Resume"
                :testid="`alert-resume-${alert.id}`"
                @click="toggleActive(alert)"
              />
              <AppButton
                :icon="PhTrash"
                tooltip="Delete alert"
                variant="danger"
                :testid="`alert-delete-${alert.id}`"
                @click="removeAlert(alert.id)"
              />
            </div>
            <ul
              v-if="_historyFor === alert.id"
              class="flex flex-col gap-0.5 border-t border-border pt-1 pb-1"
              :data-testid="`alert-triggers-${alert.id}`"
            >
              <li
                v-if="(alerts.triggers.get(alert.id) ?? []).length === 0"
                class="text-[11px] text-muted"
              >
                No triggers recorded yet.
              </li>
              <li
                v-for="trigger in alerts.triggers.get(alert.id) ?? []"
                :key="trigger.id"
                class="text-[11px] text-muted"
              >
                Triggered {{ formatTime(trigger.triggeredAt) }} at
                <span class="numeric text-fg">{{ formatLevel(trigger.price) }}</span>
              </li>
            </ul>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
