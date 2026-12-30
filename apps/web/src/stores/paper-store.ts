import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { scriptListResponseSchema } from "@dachart/shared/api-types.js"
import {
  paperDetailResponseSchema,
  paperInstanceViewSchema,
  paperListResponseSchema,
  type CreatePaperInstanceRequest,
  type PaperAggregates,
  type PaperDetailResponse,
  type PaperInstanceView,
  type UpdatePaperInstanceRequest,
} from "@dachart/shared/paper.js"
import { deleteJson, getJson, getText, patchJson, postJson } from "../api/http-client"
import { downloadTesterExport } from "../pine/tester-export"

export interface PaperScriptOption {
  readonly id: string
  readonly name: string
}

export const usePaperStore = defineStore("paper", () => {
  const _instances = ref<readonly PaperInstanceView[]>([])
  const _aggregates = ref<PaperAggregates | undefined>(undefined)
  const _serviceSinceMs = ref<number | undefined>(undefined)
  const _savedScripts = ref<readonly PaperScriptOption[]>([])
  const _detail = ref<PaperDetailResponse | undefined>(undefined)
  const _error = ref<string | undefined>(undefined)

  const instances = computed(() => _instances.value)
  const aggregates = computed(() => _aggregates.value)
  const serviceSinceMs = computed(() => _serviceSinceMs.value)
  const savedScripts = computed(() => _savedScripts.value)
  const detail = computed(() => _detail.value)
  const error = computed(() => _error.value)
  const runningCount = computed(
    () =>
      _instances.value.filter(
        (instance) => instance.status === "running" || instance.status === "stopping",
      ).length,
  )

  async function load(token: string): Promise<void> {
    const result = await getJson("/api/v1/paper/instances", paperListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _instances.value = result.value.data
    _aggregates.value = result.value.aggregates
    _serviceSinceMs.value = result.value.service.sinceMs ?? undefined
    _error.value = undefined
  }

  async function loadSavedScripts(token: string): Promise<void> {
    const result = await getJson("/api/v1/scripts", scriptListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _savedScripts.value = result.value.data.map((script) => ({ id: script.id, name: script.name }))
  }

  async function create(
    token: string,
    input: CreatePaperInstanceRequest,
  ): Promise<PaperInstanceView | undefined> {
    const result = await postJson("/api/v1/paper/instances", input, paperInstanceViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return undefined
    }
    _error.value = undefined
    await load(token)
    return result.value
  }

  async function _action(
    token: string,
    id: string,
    action: "start" | "pause" | "resume" | "stop",
  ): Promise<boolean> {
    const result = await postJson(
      `/api/v1/paper/instances/${id}/${action}`,
      {},
      paperInstanceViewSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    await load(token)
    return true
  }

  function start(token: string, id: string): Promise<boolean> {
    return _action(token, id, "start")
  }

  function pause(token: string, id: string): Promise<boolean> {
    return _action(token, id, "pause")
  }

  function resume(token: string, id: string): Promise<boolean> {
    return _action(token, id, "resume")
  }

  function stop(token: string, id: string): Promise<boolean> {
    return _action(token, id, "stop")
  }

  async function remove(token: string, id: string): Promise<boolean> {
    const result = await deleteJson(`/api/v1/paper/instances/${id}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    if (_detail.value?.instance.id === id) {
      _detail.value = undefined
    }
    await load(token)
    return true
  }

  async function loadDetail(token: string, id: string): Promise<void> {
    const result = await getJson(`/api/v1/paper/instances/${id}`, paperDetailResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _detail.value = result.value
    _error.value = undefined
  }

  function clearDetail(): void {
    _detail.value = undefined
  }

  async function exportCsv(token: string, id: string): Promise<boolean> {
    const result = await getText(`/api/v1/paper/instances/${id}/export.csv`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    downloadTesterExport(
      new Blob([result.value.text], { type: "text/csv;charset=utf-8" }),
      result.value.filename ?? `dachart-paper-${id}.csv`,
    )
    return true
  }

  async function updateSettings(
    token: string,
    id: string,
    input: UpdatePaperInstanceRequest,
  ): Promise<boolean> {
    const result = await patchJson(
      `/api/v1/paper/instances/${id}`,
      input,
      paperInstanceViewSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    await load(token)
    await loadDetail(token, id)
    return true
  }

  return {
    instances,
    aggregates,
    serviceSinceMs,
    savedScripts,
    detail,
    error,
    runningCount,
    load,
    loadSavedScripts,
    create,
    start,
    pause,
    resume,
    stop,
    remove,
    loadDetail,
    clearDetail,
    exportCsv,
    updateSettings,
  }
})
