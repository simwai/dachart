import { ref, watch } from 'vue'

import { symbolSearchResponseSchema } from '@dachart/shared/api-types.js'
import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { getJson } from '../api/http-client'

import { type UseSymbolSearch } from './use-symbol-search.interface.js'

const DEBOUNCE_MS = 250
const MIN_QUERY_LENGTH = 1

export function useSymbolSearch(
  token: () => string | undefined,
  preferredSource?: () => string | undefined,
): UseSymbolSearch {
  const query = ref('')
  const results = ref<readonly SymbolHit[]>([])
  const loading = ref(false)
  const error = ref<string | undefined>(undefined)

  let _timer: ReturnType<typeof setTimeout> | undefined
  let _requestId = 0

  async function _run(currentQuery: string, requestId: number): Promise<void> {
    // The search endpoint serves public symbol data, so a guest's
    // undefined token is a valid call, not a reason to stay silent.
    const accessToken = token()
    loading.value = true
    // The pane's own source rides along as a ranking hint: the same
    // pair trades on dozens of exchanges, and the one the user is
    // already on should lead the list.
    const preferred = preferredSource?.()
    const sourceParam = preferred === undefined ? '' : `&source=${encodeURIComponent(preferred)}`
    const result = await getJson(
      `/symbols/search?q=${encodeURIComponent(currentQuery)}${sourceParam}`,
      symbolSearchResponseSchema,
      accessToken,
    )
    if (requestId !== _requestId) {
      return // A newer query superseded this response.
    }
    loading.value = false
    if (!result.ok) {
      error.value = result.error.message
      results.value = []
      return
    }
    error.value = undefined
    results.value = result.value.results
  }

  watch(query, (value) => {
    if (_timer) {
      clearTimeout(_timer)
    }
    const trimmed = value.trim()
    if (trimmed.length < MIN_QUERY_LENGTH) {
      _requestId += 1
      results.value = []
      loading.value = false
      return
    }
    _timer = setTimeout(() => {
      _requestId += 1
      void _run(trimmed, _requestId)
    }, DEBOUNCE_MS)
  })

  return { query, results, loading, error }
}
