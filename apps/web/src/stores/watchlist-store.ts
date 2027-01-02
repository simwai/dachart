// Signed in, mutations go to the server first and only a success
// changes what the panel shows (no optimistic updates). A guest's
// watchlist lives in the local guest workspace instead, with the same
// view shape, so the panel cannot tell the two apart.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { watchlistItemViewSchema, watchlistResponseSchema } from '@dachart/shared/api-types.js'
import { type WatchlistItemView } from '@dachart/shared/watchlist-item-view.interface.js'
import type { SymbolRef } from '@dachart/shared/candle-schemas.js'
import { deleteJson, getJson, postJson } from '../api/http-client'
import {
  addGuestWatchlistItem,
  guestTimestamp,
  loadGuestWorkspace,
  newGuestId,
  removeGuestWatchlistItem,
} from '../guest/guest-workspace-helpers'

export const useWatchlistStore = defineStore('watchlist', () => {
  const _items = ref<readonly WatchlistItemView[]>([])
  const _error = ref<string | undefined>(undefined)

  let _local = false

  const items = computed(() => _items.value)
  const error = computed(() => _error.value)

  // One row per symbol identity (symbolId + source, the same identity
  // has() answers by). Loading collapses duplicates a saved list may
  // already carry, keeping the earliest row of each identity.
  function dedupe(
    list: readonly WatchlistItemView[],
  ): { kept: WatchlistItemView[]; dropped: WatchlistItemView[] } {
    const seen = new Set<string>()
    const kept: WatchlistItemView[] = []
    const dropped: WatchlistItemView[] = []
    for (const entry of list) {
      const key = `${entry.source}:${entry.symbolId}`
      if (seen.has(key)) {
        dropped.push(entry)
      } else {
        seen.add(key)
        kept.push(entry)
      }
    }
    return { kept, dropped }
  }

  async function load(token: string | undefined): Promise<void> {
    _local = token === undefined
    if (_local) {
      const { kept, dropped } = dedupe(loadGuestWorkspace().watchlist)
      _items.value = kept
      // The saved guest list itself is cleaned, not just the view.
      for (const entry of dropped) {
        removeGuestWatchlistItem(entry.id)
      }
      return
    }
    const result = await getJson('/watchlist', watchlistResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    const { kept, dropped } = dedupe(result.value.data)
    _items.value = kept
    // Duplicate rows already saved on the account are deleted through
    // the normal remove path, so the stored list matches the view.
    for (const entry of dropped) {
      void remove(token, entry.id)
    }
  }

  async function add(token: string | undefined, ref: SymbolRef): Promise<void> {
    // Adding a symbol that is already on the list is a no-op: the
    // existing row stays, no second row is created — on every add
    // path, since they all funnel through here. (The server enforces
    // the same rule with a 409; the store keeps it silent and local.)
    if (has(ref)) {
      return
    }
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
    const result = await postJson('/watchlist', ref, watchlistItemViewSchema, token)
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
    const result = await deleteJson(`/watchlist/${itemId}`, token)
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
