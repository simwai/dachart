import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { drawingsResponseSchema } from "@dachart/shared/api-types.js"
import { type SaveDrawingsRequest } from "@dachart/shared/save-drawings-request.js"
import type { Drawing } from "@dachart/shared/drawing.js"
import { getJson, putJson } from "../api/http-client"
import { createDrawingHistory } from "../drawings/create-drawing-history"
import { type DrawingHistory } from "../drawings/drawing-history"
import { guestDrawingsFor, setGuestDrawings } from "../guest/guest-workspace-helpers"
import { SAVE_DEBOUNCE_MS, type SaveState } from "./layout-store"

export type { SaveState }

export type DrawingTool =
  | "cursor"
  | "trendline"
  | "ray"
  | "extended-line"
  | "horizontal-line"
  | "horizontal-ray"
  | "vertical-line"
  | "parallel-channel"
  | "rectangle"
  | "text"
  | "fib"
  | "position-long"
  | "position-short"
  | "brush"
  | "eraser"

export const useDrawingStore = defineStore("drawing", () => {
  const _layoutId = ref<string | undefined>(undefined)
  const _drawings = ref<readonly Drawing[]>([])
  const _tool = ref<DrawingTool>("cursor")
  const _magnet = ref(true)
  const _selectedId = ref<string | undefined>(undefined)
  const _saveState = ref<SaveState>("idle")
  const _error = ref<string | undefined>(undefined)

  const _history: DrawingHistory = createDrawingHistory()
  // The history's stacks live outside Vue's reactivity, so a tick is
  // bumped on every change and the computeds below read through it.
  const _historyTick = ref(0)

  let _token: string | undefined
  // Local mode mirrors the layout store's: without a token the sets
  // live in the guest workspace instead of on the server.
  let _local = false
  let _saveTimer: ReturnType<typeof setTimeout> | undefined

  const layoutId = computed(() => _layoutId.value)
  const drawings = computed(() => _drawings.value)
  const tool = computed(() => _tool.value)
  const magnet = computed(() => _magnet.value)
  const selectedId = computed(() => _selectedId.value)
  const saveState = computed(() => _saveState.value)
  const error = computed(() => _error.value)
  const canUndo = computed(() => {
    void _historyTick.value
    return _history.canUndo
  })
  const canRedo = computed(() => {
    void _historyTick.value
    return _history.canRedo
  })

  function _touchHistory(): void {
    _historyTick.value += 1
  }

  function _recordStep(): void {
    _history.record(_drawings.value)
    _touchHistory()
  }

  function _resetHistory(): void {
    _history.reset()
    _touchHistory()
  }

  function _adopt(next: readonly Drawing[]): void {
    _drawings.value = next
    // A selection that no longer exists is dropped, never left dangling.
    if (
      _selectedId.value !== undefined &&
      !next.some((drawing) => drawing.id === _selectedId.value)
    ) {
      _selectedId.value = undefined
    }
  }

  async function load(token: string | undefined, nextLayoutId: string): Promise<void> {
    _token = token
    _local = token === undefined
    _layoutId.value = nextLayoutId
    if (_local) {
      _resetHistory()
      _adopt(guestDrawingsFor(nextLayoutId))
      return
    }
    const result = await getJson(
      `/api/v1/layouts/${nextLayoutId}/drawings`,
      drawingsResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    // A loaded set replaces the local one wholesale, so steps recorded
    // against the old set would restore drawings that were never here.
    _resetHistory()
    _adopt(result.value.drawings)
  }

  /**
   * Attach to a layout id, for the unsaved -> saved transition (and for
   * switching layouts): when the server set is empty but drawings were
   * already made in memory (against the not-yet-saved layout), the local
   * set is pushed up instead of being discarded; otherwise the server
   * set wins. Calling it again for the layout already attached is a no-op.
   */
  async function attachLayout(token: string | undefined, nextLayoutId: string): Promise<void> {
    if (_layoutId.value === nextLayoutId && _token === token) {
      return
    }
    _token = token
    _local = token === undefined
    // Set synchronously so a concurrent call for the same layout no-ops.
    _layoutId.value = nextLayoutId
    if (_local) {
      const stored = guestDrawingsFor(nextLayoutId)
      if (stored.length === 0 && _drawings.value.length > 0) {
        // Same rule as the server path: the in-memory set is kept and
        // written back as this layout's set, not replaced by emptiness.
        _scheduleSave()
        return
      }
      _resetHistory()
      _adopt(stored)
      return
    }
    const result = await getJson(
      `/api/v1/layouts/${nextLayoutId}/drawings`,
      drawingsResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    if (result.value.drawings.length === 0 && _drawings.value.length > 0) {
      // The local set (and its history) survives: it is pushed up as
      // this layout's set, not replaced by the server's empty one.
      _scheduleSave()
      return
    }
    _resetHistory()
    _adopt(result.value.drawings)
  }

  function addDrawing(drawing: Drawing): void {
    _recordStep()
    _drawings.value = [..._drawings.value, drawing]
    // The new drawing becomes the selection, so its handles show at once.
    _selectedId.value = drawing.id
    _scheduleSave()
  }

  function updateDrawing(drawing: Drawing): void {
    const existing = _drawings.value.find((entry) => entry.id === drawing.id)
    if (existing === undefined) {
      return
    }
    // A drag that ends where it started emits an equal drawing; without
    // this guard it would burn an undo step on a change that never
    // happened, and the undo after it would appear to do nothing.
    if (JSON.stringify(existing) === JSON.stringify(drawing)) {
      return
    }
    _recordStep()
    _drawings.value = _drawings.value.map((entry) => (entry.id === drawing.id ? drawing : entry))
    _scheduleSave()
  }

  function removeDrawing(id: string): void {
    if (!_drawings.value.some((entry) => entry.id === id)) {
      return
    }
    _recordStep()
    _drawings.value = _drawings.value.filter((entry) => entry.id !== id)
    if (_selectedId.value === id) {
      _selectedId.value = undefined
    }
    _scheduleSave()
  }

  function removeSelected(): void {
    if (_selectedId.value !== undefined) {
      removeDrawing(_selectedId.value)
    }
  }

  function removeAllInPane(paneIndex: number): void {
    const next = _drawings.value.filter((drawing) => drawing.paneIndex !== paneIndex)
    if (next.length === _drawings.value.length) {
      return
    }
    _recordStep()
    // _adopt also drops a selection pointing at a removed drawing.
    _adopt(next)
    _scheduleSave()
  }

  /**
   * Bracket a burst of mutations that is one user action: an eraser
   * stroke removes one drawing per emit, and without the bracket each
   * removal would land as its own undo step. The chart emits the pair
   * around the stroke; the history collapses everything inside.
   */
  function beginDrawingBatch(): void {
    _history.beginGroup()
  }

  function endDrawingBatch(): void {
    _history.endGroup()
    _touchHistory()
  }

  function undo(): void {
    const previous = _history.undo(_drawings.value)
    if (previous === undefined) {
      return
    }
    _touchHistory()
    // _adopt drops a selection the restored set no longer contains.
    _adopt(previous)
    _scheduleSave()
  }

  function redo(): void {
    const next = _history.redo(_drawings.value)
    if (next === undefined) {
      return
    }
    _touchHistory()
    _adopt(next)
    _scheduleSave()
  }

  function select(id: string | undefined): void {
    _selectedId.value = id
  }

  function setTool(next: DrawingTool): void {
    _tool.value = next
  }

  function toggleMagnet(): void {
    _magnet.value = !_magnet.value
  }

  function drawingsForPane(index: number): readonly Drawing[] {
    return _drawings.value.filter((drawing) => drawing.paneIndex === index)
  }

  function _scheduleSave(): void {
    if (_layoutId.value === undefined) {
      return
    }
    _saveState.value = "saving"
    if (_saveTimer) {
      clearTimeout(_saveTimer)
    }
    _saveTimer = setTimeout(() => {
      void _save()
    }, SAVE_DEBOUNCE_MS)
  }

  async function _save(): Promise<void> {
    const targetId = _layoutId.value
    if (targetId === undefined) {
      return
    }
    if (_local) {
      setGuestDrawings(targetId, _drawings.value)
      _saveState.value = "saved"
      return
    }
    const token = _token
    if (token === undefined) {
      return
    }
    const body: SaveDrawingsRequest = { drawings: _drawings.value }
    const result = await putJson(
      `/api/v1/layouts/${targetId}/drawings`,
      body,
      drawingsResponseSchema,
      token,
    )
    if (!result.ok) {
      _saveState.value = "error"
      _error.value = result.error.message
      return
    }
    // The response echoes the set just sent; local state is the newer
    // truth (edits may have landed during the flight), so it is not adopted.
    _saveState.value = "saved"
  }

  return {
    layoutId,
    drawings,
    tool,
    magnet,
    selectedId,
    saveState,
    error,
    canUndo,
    canRedo,
    load,
    attachLayout,
    addDrawing,
    updateDrawing,
    removeDrawing,
    removeSelected,
    removeAllInPane,
    beginDrawingBatch,
    endDrawingBatch,
    undo,
    redo,
    select,
    setTool,
    toggleMagnet,
    drawingsForPane,
  }
})
