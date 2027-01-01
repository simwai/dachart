import { defineStore } from 'pinia'
import { ref } from 'vue'

import { stockScoreResponseSchema } from '@dachart/shared/api-types.js'
import { type StockScoreResponse } from '@dachart/shared/stock-score-response.interface.js'
import { getJson } from '../api/http-client'

// The fundamentals store's pattern, kept separate because the score
// is a second server retrieval with its own cache and failure state:
// a symbol whose score failed must not mark its fundamentals failed,
// and the panel shows the two blocks' states independently.
export const useStockScoreStore = defineStore('stock-score', () => {
  const _bySymbol = ref<ReadonlyMap<string, StockScoreResponse>>(new Map())
  const _failed = ref<ReadonlySet<string>>(new Set())
  const _inFlight = new Set<string>()

  function forSymbol(symbolId: string | undefined): StockScoreResponse | undefined {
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
        `/fundamentals/stock-score?symbolId=${encodeURIComponent(symbolId)}`,
        stockScoreResponseSchema,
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
