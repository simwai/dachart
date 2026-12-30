import { defineStore } from "pinia"
import { from, type Result } from "super-result"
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
import type { TesterProperties } from "../../shared/tester-properties.js"
import { deleteJson, getJson, postJson, putJson } from "../api/http-client"
import { i18n } from "../i18n"
import {
  deleteGuestScript,
  guestTimestamp,
  loadGuestWorkspace,
  newGuestId,
  upsertGuestScript,
} from "../guest/guest-workspace"
import { PineClient } from "../pine/pine-client"
import { fetchPineHostData } from "../pine/pine-host-fetch"
import { EMA_CROSS_EXAMPLE } from "../pine/sample-scripts"
import { useAuthStore } from "./auth-store"

export type PineRunStatus = "idle" | "running" | "done" | "failed"

/** One applied study instance on a pane, keyed by its layout instance id. */
export interface AppliedStudy {
  readonly id: string
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
}

export type PineDebugStatus = "idle" | "running" | "halted" | "done" | "failed"

const BREAKPOINTS_STORAGE_KEY = "dachart.debug.breakpoints.v1"

// A corrupt entry degrades to an empty list for that key instead of
// discarding every script's breakpoints with it.
const breakpointMapSchema = z.record(z.string(), z.array(z.number()).catch([]))

const MAX_SCRIPT_NAME_LENGTH = 60

const EDITOR_SESSION_STORAGE_KEY = "dachart.pine.editorSession.v1"

export interface PineEditorCursor {
  readonly line: number
  readonly col: number
}

export interface PineEditorSession {
  readonly activeId?: string | undefined
  readonly name: string
  readonly source: string
  readonly savedName?: string | undefined
  readonly savedSource?: string | undefined
  readonly cursor: PineEditorCursor
}

const editorSessionSchema = z.object({
  activeId: z.string().min(1).optional(),
  name: z.string(),
  source: z.string(),
  savedName: z.string().optional(),
  savedSource: z.string().optional(),
  cursor: z.object({
    line: z.number().int().positive(),
    col: z.number().int().positive(),
  }),
})

export function parseEditorSession(raw: string | null): PineEditorSession | undefined {
  if (!raw) {
    return undefined
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return undefined
  }
  const result = editorSessionSchema.safeParse(parsed.value)
  return result.success ? result.data : undefined
}

export function serializeEditorSession(session: PineEditorSession): string {
  return JSON.stringify(session)
}

function loadEditorSession(): PineEditorSession | undefined {
  const stored = from(() => localStorage.getItem(EDITOR_SESSION_STORAGE_KEY))
  return parseEditorSession(stored.ok ? stored.value : null)
}

/**
 * Resolve the buffer a new store opens with. A restored session is
 * the visitor's own work whenever it names a saved script, carries a
 * saved baseline, has a non-default name, or contains any source; it
 * is returned exactly as stored. Only the absence of a session, or a
 * default empty draft, earns the starting example, so opening a study
 * or restoring a layout can replace the example but the example can
 * never replace a visitor's content.
 */
export function startingEditorSession(restored: PineEditorSession | undefined): PineEditorSession {
  const untitled = i18n.global.t("pine.editor.untitledScript")
  const untouched =
    restored === undefined ||
    (restored.activeId === undefined &&
      restored.savedSource === undefined &&
      restored.source.trim().length === 0 &&
      (restored.name === untitled || restored.name === EMA_CROSS_EXAMPLE.name))
  return untouched
    ? {
        name: EMA_CROSS_EXAMPLE.name,
        source: EMA_CROSS_EXAMPLE.source,
        cursor: { line: 1, col: 1 },
      }
    : restored
}

export interface PineStudyEditorSource {
  readonly name: string
  readonly source: string
  readonly scriptId?: string | undefined
}

export type PineStudyEditorLoad =
  | { readonly kind: "script"; readonly id: string }
  | { readonly kind: "draft"; readonly name: string; readonly source: string }

export function editorLoadForStudy(
  study: PineStudyEditorSource,
  scripts: readonly ScriptView[],
): PineStudyEditorLoad {
  const script = study.scriptId ? scripts.find((entry) => entry.id === study.scriptId) : undefined
  if (script && script.name === study.name && script.source === study.source) {
    return { kind: "script", id: script.id }
  }
  return { kind: "draft", name: study.name, source: study.source }
}

export function nextCopyName(existingNames: readonly string[], baseName: string): string {
  const taken = new Set(existingNames)
  const first = `${baseName} copy`.slice(0, MAX_SCRIPT_NAME_LENGTH)
  if (!taken.has(first)) {
    return first
  }
  for (let index = 2; index < 1000; index += 1) {
    const suffix = ` copy ${index}`
    const candidate = `${baseName.slice(0, MAX_SCRIPT_NAME_LENGTH - suffix.length)}${suffix}`
    if (!taken.has(candidate)) {
      return candidate
    }
  }
  return first
}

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
  const _restoredSession = startingEditorSession(loadEditorSession())
  const _scripts = ref<readonly ScriptView[]>([])
  const _activeId = ref<string | undefined>(_restoredSession.activeId)
  const _name = ref(_restoredSession.name)
  const _source = ref(_restoredSession.source)
  const _savedSource = ref<string | undefined>(_restoredSession.savedSource)
  const _savedName = ref<string | undefined>(_restoredSession.savedName)
  const _editorCursor = ref<PineEditorCursor>(_restoredSession.cursor)
  const _editorLoadRevision = ref(0)
  const _status = ref<PineRunStatus>("idle")
  const _result = ref<PineRunResult | undefined>(undefined)
  const _inputValues = ref<Readonly<Record<string, PineInputValue>>>({})
  // Tester property overrides for the editor's own runs, held for
  // the session only: a layout instance's overrides are loaded here
  // when its settings open, so an editor re-run or a debug run of
  // that instance measures the same strategy the chart shows. The
  // layout entry stays the durable home; this is its session copy.
  const _sessionTesterProperties = ref<TesterProperties | undefined>(undefined)
  const _error = ref<string | undefined>(undefined)
  const _targetPane = ref(-1)
  const _resultPane = ref(-1)
  const _resultInstanceId = ref<string | undefined>(undefined)
  const _applied = ref<ReadonlyMap<number, readonly AppliedStudy[]>>(new Map())
  /** Pane whose latest run was refused by the indicator-pane cap. */
  const _capRefusedPane = ref<number | undefined>(undefined)
  const _runCandles = ref<readonly PineCandle[]>([])
  /** Breakpoint lines (1-based) of the current script, sorted ascending. */
  const _breakpoints = ref<readonly number[]>([])
  const _debugStatus = ref<PineDebugStatus>("idle")
  const _debugResult = ref<PineDebugResult | undefined>(undefined)
  const _debugPane = ref(-1)
  const _debugCandles = ref<readonly PineCandle[]>([])

  const _client = new PineClient()

  // Local mode mirrors the other stores': without a token the script
  // library is the guest workspace in local storage.
  let _local = false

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

  function _persistEditorSession(): void {
    const session: PineEditorSession = {
      ...(_activeId.value !== undefined ? { activeId: _activeId.value } : {}),
      name: _name.value,
      source: _source.value,
      ...(_savedName.value !== undefined ? { savedName: _savedName.value } : {}),
      ...(_savedSource.value !== undefined ? { savedSource: _savedSource.value } : {}),
      cursor: _editorCursor.value,
    }
    // Storage full/blocked: the editor state stays in memory for the session.
    void from(() => {
      localStorage.setItem(EDITOR_SESSION_STORAGE_KEY, serializeEditorSession(session))
    })
  }

  function _beginEditorLoad(): void {
    _editorCursor.value = { line: 1, col: 1 }
    _editorLoadRevision.value += 1
    _persistEditorSession()
  }

  const scripts = computed(() => _scripts.value)
  const activeId = computed(() => _activeId.value)
  const name = computed(() => _name.value)
  const source = computed(() => _source.value)
  const status = computed(() => _status.value)
  const result = computed(() => _result.value)
  const inputValues = computed(() => _inputValues.value)
  const sessionTesterProperties = computed(() => _sessionTesterProperties.value)
  const error = computed(() => _error.value)
  const targetPane = computed(() => _targetPane.value)
  const resultPane = computed(() => _resultPane.value)
  const capRefusedPane = computed(() => _capRefusedPane.value)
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
  const editorCursor = computed(() => _editorCursor.value)
  const editorLoadRevision = computed(() => _editorLoadRevision.value)

  async function load(token: string | undefined): Promise<void> {
    _local = token === undefined
    if (_local) {
      _scripts.value = loadGuestWorkspace().scripts
      _reconcileEditorSession()
      return
    }
    const result = await getJson("/api/v1/scripts", scriptListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _scripts.value = result.value.data
    _reconcileEditorSession()
  }

  // The editor buffer outlives the library listing: after a (re)load
  // the active id is matched against the fresh list, exactly as the
  // server path always did.
  function _reconcileEditorSession(): void {
    if (_activeId.value !== undefined) {
      const script = _scripts.value.find((entry) => entry.id === _activeId.value)
      if (!script) {
        // The buffer outlives a deleted script as a draft, because
        // dropping it would discard work the user never saved elsewhere.
        _activeId.value = undefined
        _savedName.value = undefined
        _savedSource.value = undefined
      } else if (!dirty.value) {
        _name.value = script.name
        _source.value = script.source
        _savedName.value = script.name
        _savedSource.value = script.source
        _loadBreakpoints()
      } else {
        _savedName.value = script.name
        _savedSource.value = script.source
      }
      _persistEditorSession()
    }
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
    _beginEditorLoad()
  }

  function newDraft(source = "", name = i18n.global.t("pine.editor.untitledScript")): void {
    _activeId.value = undefined
    _name.value = name
    _source.value = source
    _savedName.value = undefined
    _savedSource.value = undefined
    _resetRun()
    _loadBreakpoints()
    _beginEditorLoad()
  }

  function openStudyInEditor(study: PineStudyEditorSource): void {
    const load = editorLoadForStudy(study, _scripts.value)
    if (load.kind === "script") {
      selectScript(load.id)
    } else {
      newDraft(load.source, load.name)
    }
  }

  function setEditorCursor(line: number, col: number): void {
    if (
      !Number.isInteger(line) ||
      !Number.isInteger(col) ||
      line < 1 ||
      col < 1 ||
      (_editorCursor.value.line === line && _editorCursor.value.col === col)
    ) {
      return
    }
    _editorCursor.value = { line, col }
    _persistEditorSession()
  }

  function setName(name: string): void {
    _name.value = name
    _persistEditorSession()
  }

  function setSource(source: string): void {
    _source.value = source
    _persistEditorSession()
  }

  async function save(token: string | undefined): Promise<void> {
    if (_local) {
      const now = guestTimestamp()
      const existing = _scripts.value.find((entry) => entry.id === _activeId.value)
      const view: ScriptView = {
        id: _activeId.value ?? newGuestId(),
        name: _name.value,
        source: _source.value,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      upsertGuestScript(view)
      _error.value = undefined
      _activeId.value = view.id
      _savedName.value = view.name
      _savedSource.value = view.source
      _persistEditorSession()
      await load(token)
      return
    }
    if (token === undefined) {
      return
    }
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
    _persistEditorSession()
    await load(token)
  }

  async function saveAs(token: string | undefined): Promise<void> {
    if (_local) {
      const now = guestTimestamp()
      const view: ScriptView = {
        id: newGuestId(),
        name: nextCopyName(
          _scripts.value.map((script) => script.name),
          _name.value,
        ),
        source: _source.value,
        createdAt: now,
        updatedAt: now,
      }
      upsertGuestScript(view)
      _error.value = undefined
      _activeId.value = view.id
      _name.value = view.name
      _savedName.value = view.name
      _savedSource.value = view.source
      _loadBreakpoints()
      _persistEditorSession()
      await load(token)
      return
    }
    if (token === undefined) {
      return
    }
    const body: SaveScriptRequest = {
      name: nextCopyName(
        _scripts.value.map((script) => script.name),
        _name.value,
      ),
      source: _source.value,
    }
    const result = await postJson("/api/v1/scripts", body, scriptViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _activeId.value = result.value.id
    _name.value = result.value.name
    _savedName.value = result.value.name
    _savedSource.value = result.value.source
    _loadBreakpoints()
    _persistEditorSession()
    await load(token)
  }

  async function remove(token: string | undefined): Promise<void> {
    if (_activeId.value === undefined) {
      return
    }
    if (_local) {
      deleteGuestScript(_activeId.value)
      _error.value = undefined
      newDraft()
      await load(token)
      return
    }
    if (token === undefined) {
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

  function setSessionTesterProperties(properties: TesterProperties | undefined): void {
    _sessionTesterProperties.value = properties
  }

  function setTargetPane(index: number): void {
    _targetPane.value = index
  }

  /** The pane's applied instances, in the order they were applied. */
  function appliedFor(index: number): readonly AppliedStudy[] {
    return _applied.value.get(index) ?? []
  }

  function appliedInstance(index: number, instanceId: string): AppliedStudy | undefined {
    return appliedFor(index).find((entry) => entry.id === instanceId)
  }

  function clearApplied(): void {
    _applied.value = new Map()
  }

  function clearAppliedFor(index: number): void {
    if (!_applied.value.has(index)) {
      return
    }
    const next = new Map(_applied.value)
    next.delete(index)
    _applied.value = next
  }

  function removeAppliedInstance(index: number, instanceId: string): void {
    const current = _applied.value.get(index)
    if (!current) {
      return
    }
    const next = new Map(_applied.value)
    next.set(
      index,
      current.filter((entry) => entry.id !== instanceId),
    )
    _applied.value = next
  }

  function markRunPane(index: number): void {
    _resultPane.value = index
    _resultInstanceId.value = undefined
  }

  /** The next successful run applies as this instance on the pane:
   * it replaces that instance's previous result, or appends it. */
  function markRunInstance(index: number, instanceId: string): void {
    _resultPane.value = index
    _resultInstanceId.value = instanceId
  }

  function noteCapRefusal(index: number): void {
    _capRefusedPane.value = index
  }

  function clearCapRefusal(): void {
    _capRefusedPane.value = undefined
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

  /**
   * Stop the worker outright, failing every run still parked in it.
   * A superseded pass cannot cancel the job it already posted — the
   * worker would chew through it (and every stale job queued behind
   * it) before the current pass's runs start, which reads to the user
   * as the study loading again and again. Terminating ends the stale
   * job now; its caller observes the failure and, in a pane pass,
   * exits through its generation check.
   */
  function terminateWorker(): void {
    _client.terminate()
  }

  /**
   * One run, plus the host-data second pass when the first run names
   * security series it was never supplied: fetch exactly those
   * through the candles API and re-run with them, so a script
   * reading another symbol computes on data instead of na. A script
   * that asks for nothing external costs the one run it always cost.
   */
  async function runWithHostData(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    const first = await _client.run(request)
    if (!first.ok) {
      return first
    }
    const auth = useAuthStore()
    const hostData = await fetchPineHostData(request, first.value.warnings, auth.accessToken)
    if (hostData.securities === undefined || hostData.securities.length === 0) {
      return first
    }
    return _client.run({ ...request, hostData })
  }

  async function run(request: PineRunRequest): Promise<void> {
    _status.value = "running"
    _error.value = undefined
    _runCandles.value = request.candles
    const outcome = await runWithHostData(request)
    if (!outcome.ok) {
      _status.value = "failed"
      _error.value = outcome.error.message
      return
    }
    _result.value = outcome.value
    _status.value = "done"
    // A successful run applies to the targeted pane as the marked
    // instance (a fresh run without an instance mark lands under a
    // one-off id the layout never references, so it renders nowhere
    // until the caller persists it as an instance).
    if (_resultPane.value >= 0) {
      const paneIndex = _resultPane.value
      const instanceId = _resultInstanceId.value ?? `run-${Date.now()}`
      const entry: AppliedStudy = {
        id: instanceId,
        result: outcome.value,
        candles: _runCandles.value,
      }
      const current = _applied.value.get(paneIndex) ?? []
      const next = new Map(_applied.value)
      next.set(
        paneIndex,
        current.some((item) => item.id === instanceId)
          ? current.map((item) => (item.id === instanceId ? entry : item))
          : [...current, entry],
      )
      _applied.value = next
    }
    const seeded: Record<string, PineInputValue> = {}
    for (const input of outcome.value.inputs) {
      seeded[input.id] = _inputValues.value[input.id] ?? input.currentValue
    }
    _inputValues.value = seeded
  }

  /**
   * A run that applies nowhere: the Strategy Tester's full-history
   * run executes on its own loaded series and its result belongs to
   * the tester alone -- routing it through run() would overwrite the
   * pane's applied chart run (and its plots and markers) with a run
   * the chart never showed.
   */
  async function runDetached(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    return runWithHostData(request)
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
    _resultInstanceId.value = undefined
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
    sessionTesterProperties,
    setSessionTesterProperties,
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
    editorCursor,
    editorLoadRevision,
    load,
    selectScript,
    newDraft,
    openStudyInEditor,
    setEditorCursor,
    setName,
    setSource,
    save,
    saveAs,
    remove,
    setInputValue,
    setTargetPane,
    appliedFor,
    appliedInstance,
    clearApplied,
    clearAppliedFor,
    removeAppliedInstance,
    markRunPane,
    markRunInstance,
    noteCapRefusal,
    clearCapRefusal,
    capRefusedPane,
    overridesFor,
    run,
    runDetached,
    terminateWorker,
    toggleBreakpoint,
    debug,
    stopDebug,
  }
})
