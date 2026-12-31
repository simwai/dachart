// Signed in, mutations go to the server first and only a success
// changes what the panel shows (no optimistic updates). A guest's
// watchlist lives in the local guest workspace instead, with the same
// view shape, so the panel cannot tell the two apart.
import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { watchlistItemViewSchema, watchlistResponseSchema } from "@dachart/shared/api-types.js"
import { type WatchlistItemView } from "@dachart/shared/watchlist-item-view.js"
import type { SymbolRef } from "@dachart/shared/candle-schemas.js"
import { deleteJson, getJson, postJson } from "../api/http-client"
import {
  addGuestWatchlistItem,
  guestTimestamp,
  loadGuestWorkspace,
  newGuestId,
  removeGuestWatchlistItem,
} from "../guest/guest-workspace-helpers"

export const useWatchlistStore = defineStore("watchlist", () => {
  const _items = ref<readonly WatchlistItemView[]>([])
  const _error = ref<string | undefined>(undefined)

  let _local = false

  const items = computed(() => _items.value)
  const error = computed(() => _error.value)

  async function load(token: string | undefined): Promise<void> {
    _local = token === undefined
    if (_local) {
      _items.value = loadGuestWorkspace().watchlist
      return
    }
    const result = await getJson("/api/v1/watchlist", watchlistResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _items.value = result.value.data
  }

  async function add(token: string | undefined, ref: SymbolRef): Promise<void> {
    if (_local) {
      const item: WatchlistItemView = {
        id: newGuestId(),
        symbolId: ref.symbolId,
        source: ref.source,
        createdAt: guestTimestamp(),
      }
      addGuestWatchlistItem(item)
      _error.value = undefined
      _items.value = [..._items.value, item]
      return
    }
    if (token === undefined) {
      return
    }
    const result = await postJson("/api/v1/watchlist", ref, watchlistItemViewSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _items.value = [..._items.value, result.value]
  }

  async function remove(token: string | undefined, itemId: string): Promise<void> {
    if (_local) {
      removeGuestWatchlistItem(itemId)
      _items.value = _items.value.filter((entry) => entry.id !== itemId)
      return
    }
    if (token === undefined) {
      return
    }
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
