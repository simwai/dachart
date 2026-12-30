import { defineStore } from "pinia"
import { computed, ref } from "vue"

import type { AlertCondition } from "../../shared/alert.js"
import {
  alertListResponseSchema,
  alertTriggerListResponseSchema,
  alertViewSchema,
  scriptAlertConditionsResponseSchema,
  scriptAlertListResponseSchema,
  scriptAlertTriggerListResponseSchema,
  scriptAlertViewSchema,
  scriptListResponseSchema,
} from "../../shared/api-types.js"
import { type AlertTriggerView } from "../../shared/alert-trigger-view.js"
import { type AlertView } from "../../shared/alert-view.js"
import { type ScriptAlertConditionView } from "../../shared/script-alert-condition-view.js"
import { type ScriptAlertTriggerView } from "../../shared/script-alert-trigger-view.js"
import { type ScriptAlertView } from "../../shared/script-alert-view.js"
import { deleteJson, getJson, patchJson, postJson } from "../api/http-client"

export interface NewAlertInput {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}

export interface NewScriptAlertInput {
  readonly scriptId: string
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
}

export interface SavedScriptOption {
  readonly id: string
  readonly name: string
}

export const useAlertStore = defineStore("alerts", () => {
  const _alerts = ref<readonly AlertView[]>([])
  const _triggers = ref<ReadonlyMap<string, readonly AlertTriggerView[]>>(new Map())
  const _scriptAlerts = ref<readonly ScriptAlertView[]>([])
  const _scriptTriggers = ref<ReadonlyMap<string, readonly ScriptAlertTriggerView[]>>(new Map())
  const _conditions = ref<readonly ScriptAlertConditionView[] | undefined>(undefined)
  const _savedScripts = ref<readonly SavedScriptOption[]>([])
  const _error = ref<string | undefined>(undefined)

  const alerts = computed(() => _alerts.value)
  const triggers = computed(() => _triggers.value)
  const scriptAlerts = computed(() => _scriptAlerts.value)
  const scriptTriggers = computed(() => _scriptTriggers.value)
  const conditions = computed(() => _conditions.value)
  const savedScripts = computed(() => _savedScripts.value)
  const error = computed(() => _error.value)

  async function load(token: string): Promise<void> {
    const result = await getJson("/api/v1/alerts", alertListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = result.value.data
  }

  async function create(token: string, input: NewAlertInput): Promise<boolean> {
    const result = await postJson("/api/v1/alerts", input, alertViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    _alerts.value = [..._alerts.value, result.value]
    return true
  }

  async function setActive(token: string, alertId: string, active: boolean): Promise<void> {
    const result = await patchJson(`/api/v1/alerts/${alertId}`, { active }, alertViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = _alerts.value.map((entry) => (entry.id === alertId ? result.value : entry))
  }

  async function remove(token: string, alertId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/alerts/${alertId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = _alerts.value.filter((entry) => entry.id !== alertId)
  }

  async function loadTriggers(token: string, alertId: string): Promise<void> {
    const result = await getJson(
      `/api/v1/alerts/${alertId}/triggers`,
      alertTriggerListResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    const next = new Map(_triggers.value)
    next.set(alertId, result.value.data)
    _triggers.value = next
  }

  async function loadScriptAlerts(token: string): Promise<void> {
    const result = await getJson("/api/v1/script-alerts", scriptAlertListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _scriptAlerts.value = result.value.data
  }

  async function loadSavedScripts(token: string): Promise<void> {
    const result = await getJson("/api/v1/scripts", scriptListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _savedScripts.value = result.value.data.map((script) => ({ id: script.id, name: script.name }))
  }

  async function loadConditions(
    token: string,
    scriptId: string,
    symbolId: string,
    timeframe: string,
  ): Promise<void> {
    _conditions.value = undefined
    const query = new URLSearchParams({ scriptId, symbolId, timeframe }).toString()
    const result = await getJson(
      `/api/v1/script-alerts/conditions?${query}`,
      scriptAlertConditionsResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _conditions.value = result.value.conditions
  }

  async function createScriptAlert(token: string, input: NewScriptAlertInput): Promise<boolean> {
    const result = await postJson("/api/v1/script-alerts", input, scriptAlertViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    _scriptAlerts.value = [..._scriptAlerts.value, result.value]
    return true
  }

  async function setScriptAlertActive(
    token: string,
    alertId: string,
    active: boolean,
  ): Promise<void> {
    const result = await patchJson(
      `/api/v1/script-alerts/${alertId}`,
      { active },
      scriptAlertViewSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _scriptAlerts.value = _scriptAlerts.value.map((entry) =>
      entry.id === alertId ? result.value : entry,
    )
  }

  async function removeScriptAlert(token: string, alertId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/script-alerts/${alertId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _scriptAlerts.value = _scriptAlerts.value.filter((entry) => entry.id !== alertId)
  }

  async function loadScriptTriggers(token: string, alertId: string): Promise<void> {
    const result = await getJson(
      `/api/v1/script-alerts/${alertId}/triggers`,
      scriptAlertTriggerListResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    const next = new Map(_scriptTriggers.value)
    next.set(alertId, result.value.data)
    _scriptTriggers.value = next
  }

  return {
    alerts,
    triggers,
    scriptAlerts,
    scriptTriggers,
    conditions,
    savedScripts,
    error,
    load,
    create,
    setActive,
    remove,
    loadTriggers,
    loadScriptAlerts,
    loadSavedScripts,
    loadConditions,
    createScriptAlert,
    setScriptAlertActive,
    removeScriptAlert,
    loadScriptTriggers,
  }
})
