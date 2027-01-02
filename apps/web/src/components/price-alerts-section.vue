<script setup lang="ts">
import {
  PhArrowClockwise,
  PhBell,
  PhClockCounterClockwise,
  PhPause,
  PhPlay,
  PhPlus,
  PhTrash,
} from '@phosphor-icons/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type AlertCondition } from '@dachart/shared/alert-condition.type.js'
import { type AlertView } from '@dachart/shared/alert-view.interface.js'
import { CRYPTO_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import {
  alertConditionLabel,
  formatAlertLevel,
  priceAlertStateLabel,
} from '../utils/format/alert-labels'
import AppButton from '../components/app-button.vue'
import { useAlertStore } from '../stores/alert-store'
import { useAuthStore } from '../stores/auth-store'
import { formatEpochSeconds } from '../utils/format/time-format'

interface Props {
  initialSymbolId?: string | undefined
  initialTimeframe?: string | undefined
}

const props = withDefaults(defineProps<Props>(), {
  initialSymbolId: undefined,
  initialTimeframe: undefined,
})

const { t } = useI18n()

const auth = useAuthStore()
const alerts = useAlertStore()

const _symbolId = ref(props.initialSymbolId ?? 'BTCUSDT')
const _timeframe = ref(
  props.initialTimeframe !== undefined && CRYPTO_TIMEFRAMES.includes(props.initialTimeframe)
    ? props.initialTimeframe
    : '1h',
)
const _condition = ref<AlertCondition>('crosses_above')
const _level = ref('')
const _historyFor = ref<string | undefined>(undefined)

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
    _level.value = ''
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
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="alert-create-section"
    :aria-label="t('alerts.create.ariaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhPlus :size="16" aria-hidden="true" /> {{ t('alerts.create.heading') }}
    </h3>
    <p class="text-caption text-muted">
      {{ t('alerts.create.note') }}
    </p>
    <div class="flex flex-wrap gap-2">
      <label class="flex min-w-32 flex-1 flex-col gap-1 text-body">
        <span class="text-muted">{{ t('alerts.create.symbol') }}</span>
        <input
          v-model="_symbolId"
          type="text"
          maxlength="15"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg uppercase outline-none focus:border-accent"
          data-testid="alert-symbol"
          :aria-label="t('alerts.create.symbol')"
          placeholder="BTCUSDT"
        />
      </label>
      <label class="flex flex-col gap-1 text-body">
        <span class="text-muted">{{ t('alerts.create.timeframe') }}</span>
        <select
          v-model="_timeframe"
          class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
          data-testid="alert-timeframe"
          :aria-label="t('alerts.create.timeframe')"
        >
          <option v-for="timeframe in CRYPTO_TIMEFRAMES" :key="timeframe" :value="timeframe">
            {{ timeframe }}
          </option>
        </select>
      </label>
      <label class="flex flex-col gap-1 text-body">
        <span class="text-muted">{{ t('alerts.create.condition') }}</span>
        <select
          v-model="_condition"
          class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
          data-testid="alert-condition"
          :aria-label="t('alerts.create.condition')"
        >
          <option value="crosses_above">{{ t('alerts.condition.crossesAbove') }}</option>
          <option value="crosses_below">{{ t('alerts.condition.crossesBelow') }}</option>
        </select>
      </label>
      <label class="flex min-w-32 flex-1 flex-col gap-1 text-body">
        <span class="text-muted">{{ t('alerts.create.level') }}</span>
        <input
          v-model="_level"
          type="number"
          step="any"
          min="0"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
          data-testid="alert-level"
          :aria-label="t('alerts.create.levelAriaLabel')"
          placeholder="65000"
          @keyup.enter="createAlert"
        />
      </label>
    </div>
    <AppButton
      :icon="PhPlus"
      :label="t('alerts.create.submit')"
      variant="primary"
      testid="alert-create"
      :disabled="_symbolId.trim().length === 0 || _level.trim().length === 0"
      @click="createAlert"
    />
  </section>
  <section
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="alert-list-section"
    :aria-label="t('alerts.list.ariaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhBell :size="16" aria-hidden="true" /> {{ t('alerts.list.heading') }}
      <span class="flex-1" />
      <AppButton
        :icon="PhArrowClockwise"
        :tooltip="t('alerts.list.refreshTooltip')"
        variant="ghost"
        testid="alerts-refresh"
        @click="refresh"
      />
    </h3>
    <p v-if="alerts.alerts.length === 0" class="text-body text-muted">
      {{ t('alerts.list.empty') }}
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
            <span class="block truncate text-body">
              {{ alert.symbolId }} · {{ alert.timeframe }} ·
              {{ alertConditionLabel(alert.condition) }}
              <span class="numeric">{{ formatAlertLevel(alert.level) }}</span>
            </span>
            <span class="block truncate text-caption text-muted">
              <span class="font-semibold" :class="alert.active ? 'text-accent' : 'text-muted'">
                {{ priceAlertStateLabel(alert) }}
              </span>
              ·
              {{ t('alerts.list.created', { date: formatEpochSeconds(alert.createdAt) }) }}
              <template v-if="alert.lastTriggeredAt">
                ·
                {{
                  t('alerts.list.triggered', {
                    date: formatEpochSeconds(alert.lastTriggeredAt),
                  })
                }}
              </template>
            </span>
          </span>
          <AppButton
            :icon="PhClockCounterClockwise"
            :tooltip="t('alerts.actions.historyTooltip')"
            variant="ghost"
            :active="_historyFor === alert.id"
            :testid="`alert-history-${alert.id}`"
            @click="toggleHistory(alert.id)"
          />
          <AppButton
            v-if="alert.active"
            :icon="PhPause"
            :label="t('alerts.actions.pause')"
            :testid="`alert-pause-${alert.id}`"
            @click="toggleActive(alert)"
          />
          <AppButton
            v-else
            :icon="PhPlay"
            :label="t('alerts.actions.resume')"
            :testid="`alert-resume-${alert.id}`"
            @click="toggleActive(alert)"
          />
          <AppButton
            :icon="PhTrash"
            :tooltip="t('alerts.actions.deleteTooltip')"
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
            class="text-caption text-muted"
          >
            {{ t('alerts.list.noTriggers') }}
          </li>
          <li
            v-for="trigger in alerts.triggers.get(alert.id) ?? []"
            :key="trigger.id"
            class="text-caption text-muted"
          >
            {{
              t('alerts.list.triggeredAtPrefix', {
                date: formatEpochSeconds(trigger.triggeredAt),
              })
            }}
            <span class="numeric text-fg">{{ formatAlertLevel(trigger.price) }}</span>
          </li>
        </ul>
      </li>
    </ul>
  </section>
</template>
