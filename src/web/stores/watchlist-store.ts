// Mutations go to the server first; only a success changes what the panel
// shows (no optimistic updates).
import { defineStore } from "pinia"
import { computed, ref } from "vue"

import {
  watchlistItemViewSchema,
  watchlistResponseSchema,
  type WatchlistItemView,
} from "../../shared/api-types.js"
import type { SymbolRef } from "../../shared/candle.js"
import { deleteJson, getJson, postJson } from "../api/http-client"

export const useWatchlistStore = defineStore("watchlist", () => {
  const _items = ref<readonly WatchlistItemView[]>([])
  const _error = ref<string | undefined>(undefined)

  const items = computed(() => _items.value)
  const error = computed(() => _error.value)

  async function load(token: string): Promise<void> {
    const result = await getJson("/api/v1/watchlist", watchlistResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _items.value = result.value.data
  }

  async function add(token: string, ref: SymbolRef): Promise<void> {
    const result = await postJson("/api/v1/watchlist", ref, watchlistItemViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _items.value = [..._items.value, result.value]
  }

  async function remove(token: string, itemId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/watchlist/${itemId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _items.value = _items.value.filter((entry) => entry.id !== itemId)
  }

  function has(ref: SymbolRef): boolean {
    return _items.value.some(
      (entry) => entry.symbolId === ref.symbolId && entry.source === ref.source,
    )
  }

  return { items, error, load, add, remove, has }
})
