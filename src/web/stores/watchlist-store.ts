// Watchlist state (Pinia): the account's watched symbols, persisted through
// the API. Mirrors the server list; every mutation goes to the server first
// and only a success changes what the panel shows.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { WatchlistItemView, WatchlistResponse } from "../../shared/api-types.js";
import type { SymbolRef } from "../../shared/candle.js";
import { deleteJson, getJson, postJson } from "../api/http-client";

export const useWatchlistStore = defineStore("watchlist", () => {
  const _items = ref<readonly WatchlistItemView[]>([]);
  const _error = ref<string | undefined>(undefined);

  const items = computed(() => _items.value);
  const error = computed(() => _error.value);

  async function load(token: string): Promise<void> {
    const result = await getJson<WatchlistResponse>("/api/v1/watchlist", token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _items.value = result.value.data;
  }

  async function add(token: string, ref: SymbolRef): Promise<void> {
    const result = await postJson<WatchlistItemView>("/api/v1/watchlist", ref, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _error.value = undefined;
    _items.value = [..._items.value, result.value];
  }

  async function remove(token: string, itemId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/watchlist/${itemId}`, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _items.value = _items.value.filter((entry) => entry.id !== itemId);
  }

  function has(ref: SymbolRef): boolean {
    return _items.value.some(
      (entry) => entry.symbolId === ref.symbolId && entry.source === ref.source,
    );
  }

  return { items, error, load, add, remove, has };
});
