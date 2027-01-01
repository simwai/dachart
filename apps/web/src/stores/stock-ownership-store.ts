import { defineStore } from 'pinia'
import { ref } from 'vue'

import { stockOwnershipResponseSchema } from '@dachart/shared/api-types.js'
import { type StockOwnershipResponse } from '@dachart/shared/stock-ownership-response.interface.js'
import { getJson } from '../api/http-client'

// Session caching follows the fundamentals store's reasoning: the
// server already caches a retrieval for a quarter hour, and filing
// data moves slowly enough that a symbol the user returns to should
// render instantly. Failures are remembered apart from the data, so
// the sections can say "unavailable" instead of rendering empty.
export const useStockOwnershipStore = defineStore('stock-ownership', () => {
  const _bySymbol = ref<ReadonlyMap<string, StockOwnershipResponse>>(new Map())
  const _failed = ref<ReadonlySet<string>>(new Set())
  const _inFlight = new Set<string>()

  function forSymbol(symbolId: string | undefined): StockOwnershipResponse | undefined {
    return symbolId === undefined ? undefined : _bySymbol.value.get(symbolId)
  }

  function failedFor(symbolId: string | undefined): boolean {
    return symbolId !== undefined && _failed.value.has(symbolId)
  }

  async function load(token: string | undefined, symbolId: string): Promise<void> {
    if (_bySymbol.value.has(symbolId) || _failed.value.has(symbolId) || _inFlight.has(symbolId)) {
      return
    }
    _inFlight.add(symbolId)
    try {
      const result = await getJson(
        `/fundamentals/stock-ownership?symbolId=${encodeURIComponent(symbolId)}`,
        stockOwnershipResponseSchema,
        token,
      )
      if (!result.ok) {
        const failed = new Set(_failed.value)
        failed.add(symbolId)
        _failed.value = failed
        return
      }
      const next = new Map(_bySymbol.value)
      next.set(symbolId, result.value)
      _bySymbol.value = next
    } finally {
      _inFlight.delete(symbolId)
    }
  }

  return { forSymbol, failedFor, load }
})
