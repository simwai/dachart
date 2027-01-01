import { defineStore } from 'pinia'
import { ref } from 'vue'

import { stockFundamentalsResponseSchema } from '@dachart/shared/api-types.js'
import { type StockFundamentalsResponse } from '@dachart/shared/stock-fundamentals-response.interface.js'
import { getJson } from '../api/http-client'

// One entry per symbol for the session: the server already caches a
// retrieval for a quarter hour, and fundamentals move slowly enough
// that a symbol the user returns to should render instantly instead
// of paying a second round trip. Failures are remembered too, so a
// down source is not re-asked on every pane switch -- but they are
// kept apart from the data, so the panel can say "unavailable"
// instead of rendering an empty block.
export const useFundamentalsStore = defineStore('fundamentals', () => {
  const _bySymbol = ref<ReadonlyMap<string, StockFundamentalsResponse>>(new Map())
  const _failed = ref<ReadonlySet<string>>(new Set())
  const _inFlight = new Set<string>()

  function forSymbol(symbolId: string | undefined): StockFundamentalsResponse | undefined {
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
        `/fundamentals/stock?symbolId=${encodeURIComponent(symbolId)}`,
        stockFundamentalsResponseSchema,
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
