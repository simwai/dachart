import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { scriptListResponseSchema } from "../../shared/api-types.js"
import {
  paperInstanceViewSchema,
  paperListResponseSchema,
  type CreatePaperInstanceRequest,
  type PaperAggregates,
  type PaperInstanceView,
} from "../../shared/paper.js"
import { deleteJson, getJson, postJson } from "../api/http-client"

export interface PaperScriptOption {
  readonly id: string
  readonly name: string
}

export const usePaperStore = defineStore("paper", () => {
  const _instances = ref<readonly PaperInstanceView[]>([])
  const _aggregates = ref<PaperAggregates | undefined>(undefined)
  const _serviceSinceMs = ref<number | undefined>(undefined)
  const _savedScripts = ref<readonly PaperScriptOption[]>([])
  const _error = ref<string | undefined>(undefined)

  const instances = computed(() => _instances.value)
  const aggregates = computed(() => _aggregates.value)
  const serviceSinceMs = computed(() => _serviceSinceMs.value)
  const savedScripts = computed(() => _savedScripts.value)
  const error = computed(() => _error.value)
  const runningCount = computed(
    () => _instances.value.filter((instance) => instance.status === "running").length,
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
    await load(token)
    return true
  }

  return {
    instances,
    aggregates,
    serviceSinceMs,
    savedScripts,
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
  }
})
