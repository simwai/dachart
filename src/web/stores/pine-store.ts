import { defineStore } from "pinia"
import { from } from "super-result"
import { computed, ref } from "vue"
import { z } from "zod"

import {
  scriptListResponseSchema,
  scriptViewSchema,
  type SaveScriptRequest,
  type ScriptView,
} from "../../shared/api-types.js"
import type {
  PineCandle,
  PineDebugHaltView,
  PineDebugRequest,
  PineDebugResult,
  PineInputValue,
  PineInputView,
  PineRunRequest,
  PineRunResult,
} from "../../shared/pine.js"
import { deleteJson, getJson, postJson, putJson } from "../api/http-client"
import { PineClient } from "../pine/pine-client"

export type PineRunStatus = "idle" | "running" | "done" | "failed"

export type PineDebugStatus = "idle" | "running" | "halted" | "done" | "failed"

const BREAKPOINTS_STORAGE_KEY = "dachart.debug.breakpoints.v1"

// A corrupt entry degrades to an empty list for that key instead of
// discarding every script's breakpoints with it.
const breakpointMapSchema = z.record(z.string(), z.array(z.number()).catch([]))

export function parseBreakpointMap(raw: string | null): Record<string, number[]> {
  if (!raw) {
    return {}
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return {}
  }
  const result = breakpointMapSchema.safeParse(parsed.value)
  return result.success ? result.data : {}
}

function loadBreakpointMap(): Record<string, number[]> {
  const stored = from(() => localStorage.getItem(BREAKPOINTS_STORAGE_KEY))
  return parseBreakpointMap(stored.ok ? stored.value : null)
}

export const usePineStore = defineStore("pine", () => {
  const _scripts = ref<readonly ScriptView[]>([])
  const _activeId = ref<string | undefined>(undefined)
  const _name = ref("Untitled script")
  const _source = ref("")
  const _savedSource = ref<string | undefined>(undefined)
  const _savedName = ref<string | undefined>(undefined)
  const _status = ref<PineRunStatus>("idle")
  const _result = ref<PineRunResult | undefined>(undefined)
  const _inputValues = ref<Readonly<Record<string, PineInputValue>>>({})
  const _error = ref<string | undefined>(undefined)
  const _targetPane = ref(-1)
  const _resultPane = ref(-1)
  const _runCandles = ref<readonly PineCandle[]>([])
  /** Breakpoint lines (1-based) of the current script, sorted ascending. */
  const _breakpoints = ref<readonly number[]>([])
  const _debugStatus = ref<PineDebugStatus>("idle")
  const _debugResult = ref<PineDebugResult | undefined>(undefined)
  const _debugPane = ref(-1)
  const _debugCandles = ref<readonly PineCandle[]>([])

  const _client = new PineClient()

  function _scriptKey(): string {
    return _activeId.value !== undefined ? `id:${_activeId.value}` : `draft:${_name.value}`
  }

  function _loadBreakpoints(): void {
    const map = loadBreakpointMap()
    _breakpoints.value = [...(map[_scriptKey()] ?? [])].sort((a, b) => a - b)
  }

  function _persistBreakpoints(): void {
    const map = loadBreakpointMap()
    map[_scriptKey()] = [..._breakpoints.value]
    // Storage full/blocked: breakpoints stay in memory for the session.
    void from(() => {
      localStorage.setItem(BREAKPOINTS_STORAGE_KEY, JSON.stringify(map))
    })
  }

  const scripts = computed(() => _scripts.value)
  const activeId = computed(() => _activeId.value)
  const name = computed(() => _name.value)
  const source = computed(() => _source.value)
  const status = computed(() => _status.value)
  const result = computed(() => _result.value)
  const inputValues = computed(() => _inputValues.value)
  const error = computed(() => _error.value)
  const targetPane = computed(() => _targetPane.value)
  const resultPane = computed(() => _resultPane.value)
  const runCandles = computed(() => _runCandles.value)
  const breakpoints = computed(() => _breakpoints.value)
  const debugStatus = computed(() => _debugStatus.value)
  const debugResult = computed(() => _debugResult.value)
  const debugHalt = computed<PineDebugHaltView | undefined>(
    () => _debugResult.value?.halt ?? undefined,
  )
  const debugPane = computed(() => _debugPane.value)
  const debugCandles = computed(() => _debugCandles.value)
  const dirty = computed(() =>
    _savedSource.value === undefined
      ? _source.value.length > 0
      : _source.value !== _savedSource.value || _name.value !== _savedName.value,
  )
  const inputs = computed<readonly PineInputView[]>(() => _result.value?.inputs ?? [])

  async function load(token: string): Promise<void> {
    const result = await getJson("/api/v1/scripts", scriptListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _scripts.value = result.value.data
  }

  function selectScript(id: string): void {
    const script = _scripts.value.find((entry) => entry.id === id)
    if (!script) {
      return
    }
    _activeId.value = script.id
    _name.value = script.name
    _source.value = script.source
    _savedName.value = script.name
    _savedSource.value = script.source
    _resetRun()
    _loadBreakpoints()
  }

  function newDraft(source = "", name = "Untitled script"): void {
    _activeId.value = undefined
    _name.value = name
    _source.value = source
    _savedName.value = undefined
    _savedSource.value = undefined
    _resetRun()
    _loadBreakpoints()
  }

  function setName(name: string): void {
    _name.value = name
  }

  function setSource(source: string): void {
    _source.value = source
  }

  async function save(token: string): Promise<void> {
    const body: SaveScriptRequest = { name: _name.value, source: _source.value }
    const result =
      _activeId.value === undefined
        ? await postJson("/api/v1/scripts", body, scriptViewSchema, token)
        : await putJson(`/api/v1/scripts/${_activeId.value}`, body, scriptViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _activeId.value = result.value.id
    _savedName.value = result.value.name
    _savedSource.value = result.value.source
    await load(token)
  }

  async function remove(token: string): Promise<void> {
    if (_activeId.value === undefined) {
      return
    }
    const result = await deleteJson(`/api/v1/scripts/${_activeId.value}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    newDraft()
    await load(token)
  }

  function setInputValue(id: string, value: PineInputValue): void {
    _inputValues.value = { ..._inputValues.value, [id]: value }
  }

  function setTargetPane(index: number): void {
    _targetPane.value = index
  }

  function markRunPane(index: number): void {
    _resultPane.value = index
  }

  /**
   * Build the override set for a run: only values the user actually
   * changed, and never `source` inputs -- engine 0.2.2 has no host
   * override for them (a numeric override constant-folds the series, a
   * string nulls it; the scripted default is the only correct value).
   */
  function overridesFor(resultInputs: readonly PineInputView[]): Record<string, PineInputValue> {
    const overrides: Record<string, PineInputValue> = {}
    for (const input of resultInputs) {
      if (input.type === "source") {
        continue
      }
      const value = _inputValues.value[input.id]
      if (value !== undefined && value !== input.defaultValue) {
        overrides[input.id] = value
      }
    }
    return overrides
  }

  async function run(request: PineRunRequest): Promise<void> {
    _status.value = "running"
    _error.value = undefined
    _runCandles.value = request.candles
    const outcome = await _client.run(request)
    if (!outcome.ok) {
      _status.value = "failed"
      _error.value = outcome.error.message
      return
    }
    _result.value = outcome.value
    _status.value = "done"
    const seeded: Record<string, PineInputValue> = {}
    for (const input of outcome.value.inputs) {
      seeded[input.id] = _inputValues.value[input.id] ?? input.currentValue
    }
    _inputValues.value = seeded
  }

  function toggleBreakpoint(line: number): void {
    const next = new Set(_breakpoints.value)
    if (next.has(line)) {
      next.delete(line)
    } else {
      next.add(line)
    }
    _breakpoints.value = [...next].sort((a, b) => a - b)
    _persistBreakpoints()
  }

  async function debug(request: PineDebugRequest, paneIndex: number): Promise<void> {
    _debugStatus.value = "running"
    _error.value = undefined
    _debugPane.value = paneIndex
    _debugCandles.value = request.run.candles
    // The breakpoints array handed in can be this store's reactive
    // array; a Worker postMessage cannot structured-clone a Vue proxy,
    // so the request crosses the seam with a plain copy.
    const outcome = await _client.debug({
      ...request,
      breakpoints: [...request.breakpoints],
    })
    if (!outcome.ok) {
      _debugStatus.value = "failed"
      _error.value = outcome.error.message
      return
    }
    _debugResult.value = outcome.value
    _debugStatus.value = outcome.value.halt ? "halted" : "done"
  }

  function stopDebug(): void {
    _debugStatus.value = "idle"
    _debugResult.value = undefined
    _debugPane.value = -1
    _debugCandles.value = []
  }

  function _resetRun(): void {
    _status.value = "idle"
    _result.value = undefined
    _inputValues.value = {}
    _error.value = undefined
    _runCandles.value = []
    _resultPane.value = -1
    stopDebug()
  }

  return {
    scripts,
    activeId,
    name,
    source,
    status,
    result,
    inputValues,
    inputs,
    error,
    targetPane,
    resultPane,
    runCandles,
    breakpoints,
    debugStatus,
    debugResult,
    debugHalt,
    debugPane,
    debugCandles,
    dirty,
    load,
    selectScript,
    newDraft,
    setName,
    setSource,
    save,
    remove,
    setInputValue,
    setTargetPane,
    markRunPane,
    overridesFor,
    run,
    toggleBreakpoint,
    debug,
    stopDebug,
  }
})
