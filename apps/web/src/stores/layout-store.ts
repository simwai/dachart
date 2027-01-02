import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { layoutListResponseSchema, layoutViewSchema } from '@dachart/shared/api-types.js'
import { type LayoutView } from '@dachart/shared/layout-view.interface.js'
import { type SaveLayoutRequest } from '@dachart/shared/save-layout-request.interface.js'
import { STOCK_TIMEFRAME, STOCK_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import { type SymbolRef } from '@dachart/shared/candle-schemas.js'
import {
  dedupeStudies,
  defaultLayoutState,
  defaultPaneState,
  MAX_PANES,
  studiesOfPane,
  type PaneScale,
  type PaneState,
} from '@dachart/shared/layout.js'
import { type LayoutState } from '@dachart/shared/layout-state.interface.js'
import { deleteJson, getJson, postJson, putJson } from '../api/http-client'
import { resolveScaleSettings } from '../utils/chart/chart-scale'
import { type ResolvedScaleSettings } from '../utils/chart/resolved-scale-settings.interface.js'
import { EXAMPLE_LAYOUTS } from '../utils/examples/example-layouts'
import { isFirstRun, markFirstRunSeen } from '../first-run'
import { i18n } from '../i18n'
import type { ExampleLayout } from '../utils/examples/example-layout.interface'
import {
  deleteGuestLayout,
  guestTimestamp,
  loadGuestWorkspace,
  newGuestId,
  upsertGuestLayout,
} from '../guest/guest-workspace-helpers'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

export const SAVE_DEBOUNCE_MS = 700

const RESOLVED_SCALE_KEYS: readonly (keyof ResolvedScaleSettings)[] = [
  'mode',
  'auto',
  'inverted',
  'side',
  'timeZone',
  'countdown',
  'lastValue',
  'highLow',
  'weekday',
  'dateFormat',
  'timeFormat',
]

// Scale states compare by what they resolve to, not by which fields
// happen to be stored: an unset mode and an explicit "regular" are
// the same setting, so selecting it again must not count as a change.
function _scaleEquals(a: PaneScale | undefined, b: PaneScale | undefined): boolean {
  if (a === b) {
    return true
  }
  const resolvedA = resolveScaleSettings(a)
  const resolvedB = resolveScaleSettings(b)
  return RESOLVED_SCALE_KEYS.every((key) => resolvedA[key] === resolvedB[key])
}

function _listEquals(
  a: readonly unknown[] | undefined,
  b: readonly unknown[] | undefined,
): boolean {
  if (a === b) {
    return true
  }
  if (a === undefined || b === undefined || a.length !== b.length) {
    return false
  }
  return a.every((item, index) => item === b[index])
}

function _heightsEquals(
  a: Readonly<Record<string, number>> | undefined,
  b: Readonly<Record<string, number>> | undefined,
): boolean {
  if (a === b) {
    return true
  }
  if (a === undefined || b === undefined) {
    return false
  }
  const aKeys = Object.keys(a)
  return aKeys.length === Object.keys(b).length && aKeys.every((key) => a[key] === b[key])
}

// A patch that lands on the pane's current values is not a change.
// Emitting it would hand every consumer a fresh pane object, and the
// chart subtree answers a fresh object with a full re-apply (scale
// settings, plot series, a layout save) -- the visible flicker of
// "changing" a setting to what it already is. The study fields
// compare by reference on purpose: the study flows only ever pass a
// list they actually rebuilt, so a shared reference means untouched.
function _paneEquals(a: PaneState, b: PaneState): boolean {
  return (
    a.symbolId === b.symbolId &&
    a.source === b.source &&
    a.timeframe === b.timeframe &&
    a.chartType === b.chartType &&
    a.renkoBoxSize === b.renkoBoxSize &&
    a.subPaneFirst === b.subPaneFirst &&
    a.study === b.study &&
    _listEquals(a.studies, b.studies) &&
    _listEquals(a.stackOrder, b.stackOrder) &&
    _heightsEquals(a.stackHeights, b.stackHeights) &&
    _scaleEquals(a.scale, b.scale)
  )
}

export const useLayoutStore = defineStore('layout', () => {
  const _layouts = ref<readonly LayoutView[]>([])
  const _activeId = ref<string | undefined>(undefined)
  const _name = ref(i18n.global.t('layout.defaultName'))
  const _panes = ref<readonly PaneState[]>(defaultLayoutState().panes)
  const _saveState = ref<SaveState>('idle')
  const _error = ref<string | undefined>(undefined)

  let _token: string | undefined
  // Local mode is the guest workspace: load() without a token binds
  // the store to the browser's local storage instead of the API, with
  // the same view shapes on both sides.
  let _local = false
  let _saveTimer: ReturnType<typeof setTimeout> | undefined

  const layouts = computed(() => _layouts.value)
  const activeId = computed(() => _activeId.value)
  const name = computed(() => _name.value)
  const panes = computed(() => _panes.value)
  const saveState = computed(() => _saveState.value)
  const error = computed(() => _error.value)

  /**
   * Retire the legacy singular study shape in memory: every pane
   * works with the instance list (ids resolved), so the next save of
   * the layout writes the list shape and the singular field is gone
   * for good. Lossless -- the one legacy study becomes one instance.
   *
   * The same pass reconciles exact duplicates: a pane that carries
   * one configuration twice (the apply flows stacked it before they
   * learned to refuse) keeps the first instance and drops the later
   * twins, so the list the layout holds is the set the chart can
   * actually show -- the dropped twins drew the survivor's output
   * and nothing of their own. The next save writes the reconciled
   * list back, so the stored layout converges too.
   */
  function _normalizePane(pane: PaneState): PaneState {
    const resolved = studiesOfPane(pane)
    const studies = dedupeStudies(resolved)
    if (
      pane.study === undefined &&
      pane.studies !== undefined &&
      studies.length === resolved.length
    ) {
      return pane
    }
    return { ...pane, study: undefined, studies: [...studies] }
  }

  function _activate(view: LayoutView): void {
    _activeId.value = view.id
    _name.value = view.name
    _panes.value = view.state.panes.map(_normalizePane)
  }

  function _seedDefault(): void {
    _activeId.value = undefined
    _name.value = i18n.global.t('layout.defaultName')
    _panes.value = defaultLayoutState().panes
  }

  /**
   * The first screen of a first visit in this browser: the built-in
   * example layout, with its strategy already applied, so the chart
   * opens showing what the product does — plots, entry markers and
   * the strategy tester's results below — instead of two bare price
   * charts. It lands exactly like a manually loaded example: the
   * active, unsaved layout, and the first edit saves it as the
   * visitor's own copy. Only a browser that has never been seeded
   * (and an account or guest workspace with no saved layout) earns
   * it; after that the plain default is the seed, so the example
   * never resurrects itself over a workspace the user emptied.
   */
  function _seedFirstRunOrDefault(): void {
    const example = EXAMPLE_LAYOUTS[0]
    if (example === undefined || !isFirstRun()) {
      _seedDefault()
      return
    }
    markFirstRunSeen()
    loadExample(example)
  }

  async function load(token: string | undefined): Promise<void> {
    _token = token
    _local = token === undefined
    if (_local) {
      _layouts.value = loadGuestWorkspace().layouts
      const first = _layouts.value[0]
      if (first) {
        _activate(first)
      } else {
        // A new guest starts on the first screen; the first edit saves it.
        _seedFirstRunOrDefault()
      }
      return
    }
    const result = await getJson('/layouts', layoutListResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      _seedDefault()
      return
    }
    _layouts.value = result.value.data
    const first = result.value.data[0]
    if (first) {
      _activate(first)
    } else {
      // A new account starts on the first screen; the first edit saves it.
      _seedFirstRunOrDefault()
    }
  }

  function activate(id: string): void {
    // Re-selecting the layout already on screen is not a switch: the
    // full pane replacement would reload every chart for nothing.
    if (id === _activeId.value) {
      return
    }
    const view = _layouts.value.find((entry) => entry.id === id)
    if (view) {
      _activate(view)
      _saveState.value = 'idle'
    }
  }

  /**
   * Load a built-in example into the workspace without persisting
   * it: the example becomes the active, unsaved layout, and the
   * first edit saves it as the user's own copy under the example's
   * name -- the layout twin of loading a sample script.
   */
  function loadExample(example: ExampleLayout): void {
    _activeId.value = undefined
    _name.value = example.name
    _panes.value = example.state.panes.map(_normalizePane)
    _saveState.value = 'idle'
  }

  function startNew(): void {
    const taken = new Set(_layouts.value.map((entry) => entry.name))
    let candidate = i18n.global.t('layout.newLayout')
    let counter = 2
    while (taken.has(candidate)) {
      candidate = i18n.global.t('layout.newLayoutNumbered', { count: counter })
      counter += 1
    }
    _activeId.value = undefined
    _name.value = candidate
    _panes.value = defaultLayoutState().panes
    _scheduleSave()
  }

  async function removeActive(): Promise<void> {
    const id = _activeId.value
    if (id === undefined) {
      return
    }
    if (_local) {
      deleteGuestLayout(id)
      _layouts.value = _layouts.value.filter((entry) => entry.id !== id)
      const first = _layouts.value[0]
      if (first) {
        _activate(first)
      } else {
        _seedDefault()
      }
      return
    }
    const token = _token
    if (token === undefined) {
      return
    }
    const result = await deleteJson(`/layouts/${id}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _layouts.value = _layouts.value.filter((entry) => entry.id !== id)
    const first = _layouts.value[0]
    if (first) {
      _activate(first)
    } else {
      _seedDefault()
    }
  }

  function rename(nextName: string): void {
    _name.value = nextName
    _scheduleSave()
  }

  function updatePane(index: number, patch: Partial<PaneState>): void {
    const current = _panes.value[index]
    if (!current) {
      return
    }
    const merged: PaneState = { ...current, ...patch }
    // A stock pane keeps any timeframe Yahoo serves; one it does not
    // serve (a 4h carried over from a crypto pane, say) falls back to
    // daily instead of stranding the pane on a series that can never
    // load.
    const consistent: PaneState =
      merged.source === 'yahoo' && !STOCK_TIMEFRAMES.includes(merged.timeframe)
        ? { ...merged, timeframe: STOCK_TIMEFRAME }
        : merged
    if (_paneEquals(current, consistent)) {
      return
    }
    const next = [..._panes.value]
    next[index] = consistent
    _panes.value = next
    _scheduleSave()
  }

  function setPaneCount(count: number): void {
    const target = Math.max(1, Math.min(MAX_PANES, count))
    if (target === _panes.value.length) {
      return
    }
    if (target < _panes.value.length) {
      _panes.value = _panes.value.slice(0, target)
    } else {
      const next = [..._panes.value]
      while (next.length < target) {
        next.push(defaultPaneState())
      }
      _panes.value = next
    }
    _scheduleSave()
  }

  /**
   * Append a pane carrying the chosen symbol (the header ticker
   * row's add flow) and return its index, or -1 at the pane cap.
   * The pane starts from the default state so it behaves exactly
   * like one added by the pane-count buttons; a stock inherits the
   * looked-at timeframe when Yahoo serves it and starts daily
   * otherwise, a crypto pane may inherit the timeframe of the pane
   * the user was looking at.
   */
  function addPane(ref: SymbolRef, timeframe?: string): number {
    if (_panes.value.length >= MAX_PANES) {
      return -1
    }
    const base = defaultPaneState()
    const pane: PaneState = {
      ...base,
      symbolId: ref.symbolId,
      source: ref.source,
      timeframe:
        ref.source === 'yahoo'
          ? timeframe !== undefined && STOCK_TIMEFRAMES.includes(timeframe)
            ? timeframe
            : STOCK_TIMEFRAME
          : (timeframe ?? base.timeframe),
    }
    _panes.value = [..._panes.value, pane]
    _scheduleSave()
    return _panes.value.length - 1
  }

  function removePane(index: number): void {
    if (_panes.value.length <= 1) {
      return
    }
    _panes.value = _panes.value.filter((_, i) => i !== index)
    _scheduleSave()
  }

  function _scheduleSave(): void {
    _saveState.value = 'saving'
    if (_saveTimer) {
      clearTimeout(_saveTimer)
    }
    _saveTimer = setTimeout(() => {
      void _save()
    }, SAVE_DEBOUNCE_MS)
  }

  async function _save(): Promise<void> {
    if (_local) {
      const now = guestTimestamp()
      const existing = _layouts.value.find((entry) => entry.id === _activeId.value)
      const view: LayoutView = {
        id: _activeId.value ?? newGuestId(),
        name: _name.value,
        state: { panes: _panes.value },
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      upsertGuestLayout(view)
      _activeId.value = view.id
      _layouts.value = [view, ..._layouts.value.filter((entry) => entry.id !== view.id)]
      _saveState.value = 'saved'
      return
    }
    const token = _token
    if (token === undefined) {
      return
    }
    const state: LayoutState = { panes: _panes.value }
    const body: SaveLayoutRequest = { name: _name.value, state }
    const result =
      _activeId.value === undefined
        ? await postJson('/layouts', body, layoutViewSchema, token)
        : await putJson(`/layouts/${_activeId.value}`, body, layoutViewSchema, token)
    if (!result.ok) {
      _saveState.value = 'error'
      _error.value = result.error.message
      return
    }
    _activeId.value = result.value.id
    _layouts.value = [
      result.value,
      ..._layouts.value.filter((entry) => entry.id !== result.value.id),
    ]
    _saveState.value = 'saved'
  }

  return {
    layouts,
    activeId,
    name,
    panes,
    saveState,
    error,
    load,
    activate,
    loadExample,
    startNew,
    removeActive,
    rename,
    updatePane,
    setPaneCount,
    addPane,
    removePane,
  }
})
