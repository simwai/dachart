import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { hiddenStrategyKeys } from "../pine/tester-visibility"

const NO_HIDDEN_KEYS: ReadonlySet<string> = new Set()

/**
 * The bottom panel's tester selection, carried as shared state so
 * the chart can follow it. The panel stays the owner: it resolves
 * the pick (and persists it per layout), then publishes the resolved
 * answer here — which layout it belongs to, the strategy keys it
 * governs, and the active one. The store interprets nothing.
 */
export const useTesterSelectionStore = defineStore("tester-selection", () => {
  const _layoutId = ref<string | undefined>(undefined)
  const _strategyKeys = ref<readonly string[]>([])
  const _activeStrategyKey = ref<string | undefined>(undefined)

  const layoutId = computed(() => _layoutId.value)
  const strategyKeys = computed(() => _strategyKeys.value)
  const activeStrategyKey = computed(() => _activeStrategyKey.value)

  function publish(
    nextLayoutId: string | undefined,
    nextStrategyKeys: readonly string[],
    nextActiveStrategyKey: string | undefined,
  ): void {
    _layoutId.value = nextLayoutId
    _strategyKeys.value = nextStrategyKeys
    _activeStrategyKey.value = nextActiveStrategyKey
  }

  function clear(): void {
    publish(undefined, [], undefined)
  }

  /**
   * The governed keys the selection hides on one layout. A selection
   * published for another layout governs nothing here: layouts can
   * reuse pane indexes and legacy instance ids, so a stale pick must
   * never hide a strategy the current layout's panel never listed.
   */
  function hiddenKeysFor(forLayoutId: string | undefined): ReadonlySet<string> {
    if (_layoutId.value !== forLayoutId) {
      return NO_HIDDEN_KEYS
    }
    return hiddenStrategyKeys({
      strategyKeys: _strategyKeys.value,
      activeStrategyKey: _activeStrategyKey.value,
    })
  }

  return {
    layoutId,
    strategyKeys,
    activeStrategyKey,
    publish,
    clear,
    hiddenKeysFor,
  }
})
