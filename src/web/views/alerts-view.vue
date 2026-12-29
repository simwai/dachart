<script setup lang="ts">
import {
  PhArrowClockwise,
  PhBell,
  PhClockCounterClockwise,
  PhCode,
  PhPause,
  PhPlay,
  PhPlus,
  PhSignIn,
  PhTrash,
  PhUserPlus,
  PhX,
} from "@phosphor-icons/vue"
import { computed, onMounted, ref } from "vue"
import { useI18n } from "vue-i18n"

import { MAX_ACTIVE_SCRIPT_ALERTS, type AlertCondition } from "../../shared/alert.js"
import type { AlertView, ScriptAlertView } from "../../shared/api-types.js"
import { CRYPTO_TIMEFRAMES } from "../../shared/candle.js"
import AppButton from "../components/app-button.vue"
import { formatNumber } from "../i18n"
import { useAlertStore } from "../stores/alert-store"
import { useAuthStore } from "../stores/auth-store"
import { formatEpochSeconds, formatLocaleTimeMs } from "../time-format"

interface Props {
  initialSymbolId?: string | undefined
  initialTimeframe?: string | undefined
}

const props = withDefaults(defineProps<Props>(), {
  initialSymbolId: undefined,
  initialTimeframe: undefined,
})

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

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

const _scriptId = ref("")
const _scriptSymbolId = ref(props.initialSymbolId ?? "BTCUSDT")
const _scriptTimeframe = ref(
  props.initialTimeframe !== undefined && CRYPTO_TIMEFRAMES.includes(props.initialTimeframe)
    ? props.initialTimeframe
    : "1h",
)
const _conditionTitle = ref("")
const _scriptHistoryFor = ref<string | undefined>(undefined)

const _activeScriptCount = computed(
  () => alerts.scriptAlerts.filter((alert) => alert.active).length,
)

function formatLevel(level: number): string {
  return formatNumber(level, { maximumFractionDigits: 8 })
}

function conditionLabel(condition: AlertCondition): string {
  return condition === "crosses_above"
    ? t("alerts.condition.crossesAboveInline")
    : t("alerts.condition.crossesBelowInline")
}

// State is always a text label, never colour alone: a triggered alert
// and a paused one must stay distinguishable at a glance.
function stateLabel(alert: AlertView): string {
  if (alert.active) {
    return t("alerts.state.active")
  }
  return alert.lastTriggeredAt ? t("alerts.state.triggered") : t("alerts.state.paused")
}

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await alerts.load(token)
    await alerts.loadScriptAlerts(token)
    await alerts.loadSavedScripts(token)
    const firstScript = alerts.savedScripts[0]
    if (firstScript && _scriptId.value === "") {
      _scriptId.value = firstScript.id
    }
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

async function loadConditions(): Promise<void> {
  const token = auth.accessToken
  const symbolId = _scriptSymbolId.value.trim().toUpperCase()
  if (!token || _scriptId.value === "" || symbolId.length === 0) {
    return
  }
  _scriptSymbolId.value = symbolId
  await alerts.loadConditions(token, _scriptId.value, symbolId, _scriptTimeframe.value)
  const conditions = alerts.conditions ?? []
  const only = conditions.length === 1 ? conditions[0] : undefined
  if (only) {
    _conditionTitle.value = only.title
  } else if (!conditions.some((condition) => condition.title === _conditionTitle.value)) {
    _conditionTitle.value = ""
  }
}

async function createScriptAlert(): Promise<void> {
  const token = auth.accessToken
  const symbolId = _scriptSymbolId.value.trim().toUpperCase()
  if (!token || _scriptId.value === "" || symbolId.length === 0 || _conditionTitle.value === "") {
    return
  }
  await alerts.createScriptAlert(token, {
    scriptId: _scriptId.value,
    symbolId,
    timeframe: _scriptTimeframe.value,
    conditionTitle: _conditionTitle.value,
  })
}

function scriptStateLabel(alert: ScriptAlertView): string {
  return alert.active ? t("alerts.state.active") : t("alerts.state.paused")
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
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="alerts-view"
    :aria-label="t('alerts.title')"
  >
    <div class="flex w-full flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhBell :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-base font-semibold">{{ t("alerts.title") }}</h2>
        <span class="text-xs text-muted">{{ t("alerts.subtitle") }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('alerts.closeTooltip')"
          testid="alerts-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="alerts.error" class="text-sm text-danger" role="alert">{{ alerts.error }}</p>
      <section
        v-if="!auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-guest-section"
        :aria-label="t('alerts.guest.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhBell :size="16" aria-hidden="true" /> {{ t("alerts.guest.heading") }}
        </h3>
        <p class="text-[13px] text-muted">
          {{ t("alerts.guest.body") }}
        </p>
        <p class="text-[13px] text-muted">
          {{ t("alerts.guest.scriptNote") }}
        </p>
        <div class="flex flex-wrap gap-2">
          <AppButton
            :icon="PhUserPlus"
            :label="t('alerts.guest.createAccount')"
            variant="primary"
            testid="alert-guest-signup"
            @click="auth.requestAuthScreen('register')"
          />
          <AppButton
            :icon="PhSignIn"
            :label="t('alerts.guest.logIn')"
            variant="ghost"
            testid="alert-guest-login"
            @click="auth.requestAuthScreen('sign-in')"
          />
        </div>
      </section>
      <section
        v-if="auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-create-section"
        :aria-label="t('alerts.create.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhPlus :size="16" aria-hidden="true" /> {{ t("alerts.create.heading") }}
        </h3>
        <p class="text-[11px] text-muted">
          {{ t("alerts.create.note") }}
        </p>
        <div class="flex flex-wrap gap-2">
          <label class="flex min-w-32 flex-1 flex-col gap-1 text-[13px]">
            <span class="text-muted">{{ t("alerts.create.symbol") }}</span>
            <input
              v-model="_symbolId"
              type="text"
              maxlength="15"
              class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg uppercase outline-none focus:border-accent"
              data-testid="alert-symbol"
              :aria-label="t('alerts.create.symbol')"
              placeholder="BTCUSDT"
            />
          </label>
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">{{ t("alerts.create.timeframe") }}</span>
            <select
              v-model="_timeframe"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              data-testid="alert-timeframe"
              :aria-label="t('alerts.create.timeframe')"
            >
              <option v-for="timeframe in CRYPTO_TIMEFRAMES" :key="timeframe" :value="timeframe">
                {{ timeframe }}
              </option>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">{{ t("alerts.create.condition") }}</span>
            <select
              v-model="_condition"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              data-testid="alert-condition"
              :aria-label="t('alerts.create.condition')"
            >
              <option value="crosses_above">{{ t("alerts.condition.crossesAbove") }}</option>
              <option value="crosses_below">{{ t("alerts.condition.crossesBelow") }}</option>
            </select>
          </label>
          <label class="flex min-w-32 flex-1 flex-col gap-1 text-[13px]">
            <span class="text-muted">{{ t("alerts.create.level") }}</span>
            <input
              v-model="_level"
              type="number"
              step="any"
              min="0"
              class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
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
        v-if="auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-list-section"
        :aria-label="t('alerts.list.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhBell :size="16" aria-hidden="true" /> {{ t("alerts.list.heading") }}
          <span class="flex-1" />
          <AppButton
            :icon="PhArrowClockwise"
            :tooltip="t('alerts.list.refreshTooltip')"
            variant="ghost"
            testid="alerts-refresh"
            @click="refresh"
          />
        </h3>
        <p v-if="alerts.alerts.length === 0" class="text-[13px] text-muted">
          {{ t("alerts.list.empty") }}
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
                  ·
                  {{ t("alerts.list.created", { date: formatEpochSeconds(alert.createdAt) }) }}
                  <template v-if="alert.lastTriggeredAt">
                    ·
                    {{
                      t("alerts.list.triggered", {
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
                class="text-[11px] text-muted"
              >
                {{ t("alerts.list.noTriggers") }}
              </li>
              <li
                v-for="trigger in alerts.triggers.get(alert.id) ?? []"
                :key="trigger.id"
                class="text-[11px] text-muted"
              >
                {{
                  t("alerts.list.triggeredAtPrefix", {
                    date: formatEpochSeconds(trigger.triggeredAt),
                  })
                }}
                <span class="numeric text-fg">{{ formatLevel(trigger.price) }}</span>
              </li>
            </ul>
          </li>
        </ul>
      </section>
      <section
        v-if="auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="script-alert-create-section"
        :aria-label="t('alerts.script.createAriaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhCode :size="16" aria-hidden="true" /> {{ t("alerts.script.heading") }}
          <span class="flex-1" />
          <span class="text-[11px] font-normal text-muted">
            {{
              t("alerts.script.activeCount", {
                active: _activeScriptCount,
                max: MAX_ACTIVE_SCRIPT_ALERTS,
              })
            }}
          </span>
        </h3>
        <p class="text-[11px] text-muted">
          {{ t("alerts.script.note", { max: MAX_ACTIVE_SCRIPT_ALERTS }) }}
        </p>
        <p v-if="alerts.savedScripts.length === 0" class="text-[13px] text-muted">
          {{ t("alerts.script.noScripts") }}
        </p>
        <template v-else>
          <div class="flex flex-wrap gap-2">
            <label class="flex min-w-40 flex-1 flex-col gap-1 text-[13px]">
              <span class="text-muted">{{ t("alerts.script.script") }}</span>
              <select
                v-model="_scriptId"
                class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
                data-testid="script-alert-script"
                :aria-label="t('alerts.script.script')"
              >
                <option v-for="script in alerts.savedScripts" :key="script.id" :value="script.id">
                  {{ script.name }}
                </option>
              </select>
            </label>
            <label class="flex min-w-32 flex-1 flex-col gap-1 text-[13px]">
              <span class="text-muted">{{ t("alerts.script.symbol") }}</span>
              <input
                v-model="_scriptSymbolId"
                type="text"
                maxlength="15"
                class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg uppercase outline-none focus:border-accent"
                data-testid="script-alert-symbol"
                :aria-label="t('alerts.script.symbol')"
                placeholder="BTCUSDT"
              />
            </label>
            <label class="flex flex-col gap-1 text-[13px]">
              <span class="text-muted">{{ t("alerts.script.timeframe") }}</span>
              <select
                v-model="_scriptTimeframe"
                class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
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
            class="text-[13px] text-muted"
            data-testid="script-alert-no-conditions"
          >
            {{ t("alerts.script.noConditions") }}
          </p>
          <label
            v-if="alerts.conditions !== undefined && alerts.conditions.length > 0"
            class="flex flex-col gap-1 text-[13px]"
          >
            <span class="text-muted">{{ t("alerts.script.condition") }}</span>
            <select
              v-model="_conditionTitle"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              data-testid="script-alert-condition"
              :aria-label="t('alerts.script.condition')"
            >
              <option value="" disabled>{{ t("alerts.script.condition") }}</option>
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
        v-if="auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="script-alert-list-section"
        :aria-label="t('alerts.script.listAriaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhCode :size="16" aria-hidden="true" /> {{ t("alerts.script.listHeading") }}
        </h3>
        <p v-if="alerts.scriptAlerts.length === 0" class="text-[13px] text-muted">
          {{ t("alerts.script.empty") }}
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
                <span class="block truncate text-[13px]">
                  {{ alert.scriptName }} · {{ alert.symbolId }} · {{ alert.timeframe }} ·
                  {{ alert.conditionTitle }}
                </span>
                <span class="block truncate text-[11px] text-muted">
                  <span class="font-semibold" :class="alert.active ? 'text-accent' : 'text-muted'">
                    {{ scriptStateLabel(alert) }}
                  </span>
                  ·
                  {{ t("alerts.list.created", { date: formatEpochSeconds(alert.createdAt) }) }}
                  <template v-if="alert.lastTriggeredAt">
                    ·
                    {{
                      t("alerts.script.lastTriggered", {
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
                class="text-[11px] text-muted"
              >
                {{ t("alerts.list.noTriggers") }}
              </li>
              <li
                v-for="trigger in alerts.scriptTriggers.get(alert.id) ?? []"
                :key="trigger.id"
                class="text-[11px] text-muted"
              >
                <span class="text-fg">{{ trigger.title }}</span>
                <template v-if="trigger.message && trigger.message !== trigger.title">
                  · {{ trigger.message }}
                </template>
                <br />
                {{
                  t("alerts.script.triggerMeta", {
                    date: formatLocaleTimeMs(trigger.barTimeMs),
                    price: formatLevel(trigger.price),
                  })
                }}
              </li>
            </ul>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
