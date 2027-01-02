import { defineStore } from 'pinia'

import { computed, ref } from 'vue'

import {
  alertListResponseSchema,
  alertTriggerListResponseSchema,
  alertViewSchema,
  scriptAlertConditionsResponseSchema,
  scriptAlertListResponseSchema,
  scriptAlertTriggerListResponseSchema,
  scriptAlertViewSchema,
  scriptListResponseSchema,
} from '@dachart/shared/api-types.js'

import { type AlertTriggerView } from '@dachart/shared/alert-trigger-view.interface.js'

import { type AlertView } from '@dachart/shared/alert-view.interface.js'

import { type ScriptAlertConditionView } from '@dachart/shared/script-alert-condition-view.interface.js'

import { type ScriptAlertTriggerView } from '@dachart/shared/script-alert-trigger-view.interface.js'

import { type ScriptAlertView } from '@dachart/shared/script-alert-view.interface.js'

import { deleteJson, getJson, patchJson, postJson } from '../api/http-client'

import { type SavedScriptOption } from './saved-script-option.interface.js'

import { type NewAlertInput } from './new-alert-input.interface.js'

import { type NewScriptAlertInput } from './new-script-alert-input.interface.js'

export const useAlertStore = defineStore('alerts', () => {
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
    const result = await getJson('/alerts', alertListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = result.value.data
  }

  async function create(token: string, input: NewAlertInput): Promise<boolean> {
    const result = await postJson('/alerts', input, alertViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    _alerts.value = [..._alerts.value, result.value]
    return true
  }

  async function setActive(token: string, alertId: string, active: boolean): Promise<void> {
    const result = await patchJson(`/alerts/${alertId}`, { active }, alertViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = _alerts.value.map((entry) => (entry.id === alertId ? result.value : entry))
  }

  async function remove(token: string, alertId: string): Promise<void> {
    const result = await deleteJson(`/alerts/${alertId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _alerts.value = _alerts.value.filter((entry) => entry.id !== alertId)
  }

  async function loadTriggers(token: string, alertId: string): Promise<void> {
    const result = await getJson(
      `/alerts/${alertId}/triggers`,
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
    const result = await getJson('/script-alerts', scriptAlertListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _scriptAlerts.value = result.value.data
  }

  async function loadSavedScripts(token: string): Promise<void> {
    const result = await getJson('/scripts', scriptListResponseSchema, token)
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
      `/script-alerts/conditions?${query}`,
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
    const result = await postJson('/script-alerts', input, scriptAlertViewSchema, token)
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
      `/script-alerts/${alertId}`,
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
    const result = await deleteJson(`/script-alerts/${alertId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _scriptAlerts.value = _scriptAlerts.value.filter((entry) => entry.id !== alertId)
  }

  async function loadScriptTriggers(token: string, alertId: string): Promise<void> {
    const result = await getJson(
      `/script-alerts/${alertId}/triggers`,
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
