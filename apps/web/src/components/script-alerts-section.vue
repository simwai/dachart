<script setup lang="ts">
import {
  PhArrowClockwise,
  PhClockCounterClockwise,
  PhCode,
  PhPause,
  PhPlay,
  PhPlus,
  PhTrash,
} from '@phosphor-icons/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { MAX_ACTIVE_SCRIPT_ALERTS } from '@dachart/shared/alert.js'
import { type ScriptAlertView } from '@dachart/shared/script-alert-view.interface.js'
import { CRYPTO_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import { formatAlertLevel, scriptAlertStateLabel } from '../utils/format/alert-labels'
import AppButton from '../components/app-button.vue'
import { useAlertStore } from '../stores/alert-store'
import { useAuthStore } from '../stores/auth-store'
import { formatEpochSeconds, formatLocaleTimeMs } from '../utils/format/time-format'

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

const _scriptId = ref('')
const _scriptSymbolId = ref(props.initialSymbolId ?? 'BTCUSDT')
const _scriptTimeframe = ref(
  props.initialTimeframe !== undefined && CRYPTO_TIMEFRAMES.includes(props.initialTimeframe)
    ? props.initialTimeframe
    : '1h',
)
const _conditionTitle = ref('')
const _scriptHistoryFor = ref<string | undefined>(undefined)

const _activeScriptCount = computed(
  () => alerts.scriptAlerts.filter((alert) => alert.active).length,
)

// The picker starts on the first saved script once the library has
// loaded; until a script is picked by hand the selection stays empty.
watch(
  () => alerts.savedScripts,
  (scripts) => {
    const first = scripts[0]
    if (first && _scriptId.value === '') {
      _scriptId.value = first.id
    }
  },
)

async function loadConditions(): Promise<void> {
  const token = auth.accessToken
  const symbolId = _scriptSymbolId.value.trim().toUpperCase()
  if (!token || _scriptId.value === '' || symbolId.length === 0) {
    return
  }
  _scriptSymbolId.value = symbolId
  await alerts.loadConditions(token, _scriptId.value, symbolId, _scriptTimeframe.value)
  const conditions = alerts.conditions ?? []
  const only = conditions.length === 1 ? conditions[0] : undefined
  if (only) {
    _conditionTitle.value = only.title
  } else if (!conditions.some((condition) => condition.title === _conditionTitle.value)) {
    _conditionTitle.value = ''
  }
}

async function createScriptAlert(): Promise<void> {
  const token = auth.accessToken
  const symbolId = _scriptSymbolId.value.trim().toUpperCase()
  if (!token || _scriptId.value === '' || symbolId.length === 0 || _conditionTitle.value === '') {
    return
  }
  await alerts.createScriptAlert(token, {
    scriptId: _scriptId.value,
    symbolId,
    timeframe: _scriptTimeframe.value,
    conditionTitle: _conditionTitle.value,
  })
}

function toggleScriptActive(alert: ScriptAlertView): void {
  const token = auth.accessToken
  if (token) {
    void alerts.setScriptAlertActive(token, alert.id, !alert.active)
  }
}

function removeScriptAlert(alertId: string): void {
  const token = auth.accessToken
  if (token) {
    void alerts.removeScriptAlert(token, alertId)
  }
}

function toggleScriptHistory(alertId: string): void {
  const token = auth.accessToken
  if (!token) {
    return
  }
  if (_scriptHistoryFor.value === alertId) {
    _scriptHistoryFor.value = undefined
    return
  }
  _scriptHistoryFor.value = alertId
  void alerts.loadScriptTriggers(token, alertId)
}
</script>

<template>
  <section
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="script-alert-create-section"
    :aria-label="t('alerts.script.createAriaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhCode :size="16" aria-hidden="true" /> {{ t('alerts.script.heading') }}
      <span class="flex-1" />
      <span class="text-caption font-normal text-muted">
        {{
          t('alerts.script.activeCount', {
            active: _activeScriptCount,
            max: MAX_ACTIVE_SCRIPT_ALERTS,
          })
        }}
      </span>
    </h3>
    <p class="text-caption text-muted">
      {{ t('alerts.script.note', { max: MAX_ACTIVE_SCRIPT_ALERTS }) }}
    </p>
    <p v-if="alerts.savedScripts.length === 0" class="text-body text-muted">
      {{ t('alerts.script.noScripts') }}
    </p>
    <template v-else>
      <div class="flex flex-wrap gap-2">
        <label class="flex min-w-40 flex-1 flex-col gap-1 text-body">
          <span class="text-muted">{{ t('alerts.script.script') }}</span>
          <select
            v-model="_scriptId"
            class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
            data-testid="script-alert-script"
            :aria-label="t('alerts.script.script')"
          >
            <option v-for="script in alerts.savedScripts" :key="script.id" :value="script.id">
              {{ script.name }}
            </option>
          </select>
        </label>
        <label class="flex min-w-32 flex-1 flex-col gap-1 text-body">
          <span class="text-muted">{{ t('alerts.script.symbol') }}</span>
          <input
            v-model="_scriptSymbolId"
            type="text"
            maxlength="15"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg uppercase outline-none focus:border-accent"
            data-testid="script-alert-symbol"
            :aria-label="t('alerts.script.symbol')"
            placeholder="BTCUSDT"
          />
        </label>
        <label class="flex flex-col gap-1 text-body">
          <span class="text-muted">{{ t('alerts.script.timeframe') }}</span>
          <select
            v-model="_scriptTimeframe"
            class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
            data-testid="script-alert-timeframe"
            :aria-label="t('alerts.script.timeframe')"
          >
            <option v-for="timeframe in CRYPTO_TIMEFRAMES" :key="timeframe" :value="timeframe">
              {{ timeframe }}
            </option>
          </select>
        </label>
      </div>
      <AppButton
        :icon="PhArrowClockwise"
        :label="t('alerts.script.loadConditions')"
        testid="script-alert-load-conditions"
        :disabled="_scriptId === '' || _scriptSymbolId.trim().length === 0"
        @click="loadConditions"
      />
      <p
        v-if="alerts.conditions !== undefined && alerts.conditions.length === 0"
        class="text-body text-muted"
        data-testid="script-alert-no-conditions"
      >
        {{ t('alerts.script.noConditions') }}
      </p>
      <label
        v-if="alerts.conditions !== undefined && alerts.conditions.length > 0"
        class="flex flex-col gap-1 text-body"
      >
        <span class="text-muted">{{ t('alerts.script.condition') }}</span>
        <select
          v-model="_conditionTitle"
          class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
          data-testid="script-alert-condition"
          :aria-label="t('alerts.script.condition')"
        >
          <option value="" disabled>{{ t('alerts.script.condition') }}</option>
          <option
            v-for="condition in alerts.conditions"
            :key="condition.title"
            :value="condition.title"
          >
            {{ condition.title }}
          </option>
        </select>
      </label>
      <AppButton
        :icon="PhPlus"
        :label="t('alerts.script.submit')"
        variant="primary"
        testid="script-alert-create"
        :disabled="_conditionTitle === ''"
        @click="createScriptAlert"
      />
    </template>
  </section>
  <section
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="script-alert-list-section"
    :aria-label="t('alerts.script.listAriaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhCode :size="16" aria-hidden="true" /> {{ t('alerts.script.listHeading') }}
    </h3>
    <p v-if="alerts.scriptAlerts.length === 0" class="text-body text-muted">
      {{ t('alerts.script.empty') }}
    </p>
    <ul class="flex flex-col gap-1">
      <li
        v-for="alert in alerts.scriptAlerts"
        :key="alert.id"
        class="flex flex-col gap-1 rounded-md border border-border px-2 py-1"
        :data-testid="`script-alert-row-${alert.id}`"
      >
        <div class="flex min-h-11 items-center gap-2">
          <span class="min-w-0 flex-1">
            <span class="block truncate text-body">
              {{ alert.scriptName }} · {{ alert.symbolId }} · {{ alert.timeframe }} ·
              {{ alert.conditionTitle }}
            </span>
            <span class="block truncate text-caption text-muted">
              <span class="font-semibold" :class="alert.active ? 'text-accent' : 'text-muted'">
                {{ scriptAlertStateLabel(alert) }}
              </span>
              ·
              {{ t('alerts.list.created', { date: formatEpochSeconds(alert.createdAt) }) }}
              <template v-if="alert.lastTriggeredAt">
                ·
                {{
                  t('alerts.script.lastTriggered', {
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
            :active="_scriptHistoryFor === alert.id"
            :testid="`script-alert-history-${alert.id}`"
            @click="toggleScriptHistory(alert.id)"
          />
          <AppButton
            v-if="alert.active"
            :icon="PhPause"
            :label="t('alerts.actions.pause')"
            :testid="`script-alert-pause-${alert.id}`"
            @click="toggleScriptActive(alert)"
          />
          <AppButton
            v-else
            :icon="PhPlay"
            :label="t('alerts.actions.resume')"
            :testid="`script-alert-resume-${alert.id}`"
            @click="toggleScriptActive(alert)"
          />
          <AppButton
            :icon="PhTrash"
            :tooltip="t('alerts.actions.deleteTooltip')"
            variant="danger"
            :testid="`script-alert-delete-${alert.id}`"
            @click="removeScriptAlert(alert.id)"
          />
        </div>
        <ul
          v-if="_scriptHistoryFor === alert.id"
          class="flex flex-col gap-0.5 border-t border-border pt-1 pb-1"
          :data-testid="`script-alert-triggers-${alert.id}`"
        >
          <li
            v-if="(alerts.scriptTriggers.get(alert.id) ?? []).length === 0"
            class="text-caption text-muted"
          >
            {{ t('alerts.list.noTriggers') }}
          </li>
          <li
            v-for="trigger in alerts.scriptTriggers.get(alert.id) ?? []"
            :key="trigger.id"
            class="text-caption text-muted"
          >
            <span class="text-fg">{{ trigger.title }}</span>
            <template v-if="trigger.message && trigger.message !== trigger.title">
              · {{ trigger.message }}
            </template>
            <br />
            {{
              t('alerts.script.triggerMeta', {
                date: formatLocaleTimeMs(trigger.barTimeMs),
                price: formatAlertLevel(trigger.price),
              })
            }}
          </li>
        </ul>
      </li>
    </ul>
  </section>
</template>
