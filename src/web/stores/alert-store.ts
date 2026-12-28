import { defineStore } from "pinia"
import { computed, ref } from "vue"

import type { AlertCondition } from "../../shared/alert.js"
import {
  alertListResponseSchema,
  alertTriggerListResponseSchema,
  alertViewSchema,
  type AlertTriggerView,
  type AlertView,
} from "../../shared/api-types.js"
import { deleteJson, getJson, patchJson, postJson } from "../api/http-client"

export interface NewAlertInput {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}

export const useAlertStore = defineStore("alerts", () => {
  const _alerts = ref<readonly AlertView[]>([])
  const _triggers = ref<ReadonlyMap<string, readonly AlertTriggerView[]>>(new Map())
  const _error = ref<string | undefined>(undefined)

  const alerts = computed(() => _alerts.value)
  const triggers = computed(() => _triggers.value)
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

  return { alerts, triggers, error, load, create, setActive, remove, loadTriggers }
})
