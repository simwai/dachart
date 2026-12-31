import { defineStore } from "pinia"

import { from } from "super-result"

import { ref } from "vue"

import {
  activeStrategyStorageKey,
  parseActiveStrategyPick,
  serializeActiveStrategyPick,
} from "../pine/active-strategy"

import { panelSelectionStorageKey, parsePanelSelection } from "../pine/bottom-panel-sections"

/**
 * The one home of "which strategy is active" (Simon, 2026-12-31):
 * the Strategy Tester's pick, kept per layout. The tester writes
 * it when a name is chosen in its heading menu, the add flows write
 * it when a run applies a new strategy (a freshly added strategy
 * becomes the active one), and the chart panes read the resolved
 * key to decide whose labels draw. Before this store the pick lived
 * inside the bottom panel alone, so the chart could not answer to
 * it and every applied strategy labelled the chart at once.
 *
 * Picks persist per layout in their own storage record. The pick
 * used to ride inside the panel selection record; a layout that
 * only has that legacy record adopts its strategy key on first
 * read, so an existing pick survives the move.
 */
export const useActiveStrategyStore = defineStore("active-strategy", () => {
  const _picks = ref<ReadonlyMap<string, string>>(new Map())
  const _loaded = new Set<string>()
  // A layout without an id (a fresh, unsaved one) has nowhere to
  // persist to; its pick is session-only, like the panel selection
  // of such a layout always was.
  const _draftPick = ref<string | undefined>(undefined)

  function _load(layoutId: string): string | undefined {
    if (_loaded.has(layoutId)) {
      return _picks.value.get(layoutId)
    }
    _loaded.add(layoutId)
    const stored = from(() => localStorage.getItem(activeStrategyStorageKey(layoutId)))
    let pick = parseActiveStrategyPick(stored.ok ? stored.value : null)
    if (pick === undefined) {
      const legacy = from(() => localStorage.getItem(panelSelectionStorageKey(layoutId)))
      pick = parsePanelSelection(legacy.ok ? legacy.value : null).strategyKey
    }
    if (pick !== undefined) {
      const next = new Map(_picks.value)
      next.set(layoutId, pick)
      _picks.value = next
    }
    return pick
  }

  function pickFor(layoutId: string | undefined): string | undefined {
    return layoutId === undefined ? _draftPick.value : _load(layoutId)
  }

  function setPick(layoutId: string | undefined, strategyKey: string | undefined): void {
    if (layoutId === undefined) {
      _draftPick.value = strategyKey
      return
    }
    _loaded.add(layoutId)
    const next = new Map(_picks.value)
    if (strategyKey === undefined) {
      next.delete(layoutId)
    } else {
      next.set(layoutId, strategyKey)
    }
    _picks.value = next
    // Storage full/blocked: the pick stays in memory for the session.
    void from(() => {
      if (strategyKey === undefined) {
        localStorage.removeItem(activeStrategyStorageKey(layoutId))
      } else {
        localStorage.setItem(
          activeStrategyStorageKey(layoutId),
          serializeActiveStrategyPick(strategyKey),
        )
      }
    })
  }

  return {
    pickFor,
    setPick,
  }
})
