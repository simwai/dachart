// Symbol search behaviour for the search box: debounced queries against
// /api/v1/symbols/search, stale responses dropped by request order. Stateless
// per component instance -- each search box owns its own composable.

import { ref, watch } from "vue";

import type { SymbolHit, SymbolSearchResponse } from "../../shared/api-types.js";
import { getJson } from "../api/http-client";

const DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 1;

export function useSymbolSearch(token: () => string | undefined) {
  const query = ref("");
  const results = ref<readonly SymbolHit[]>([]);
  const loading = ref(false);
  const error = ref<string | undefined>(undefined);

  let _timer: ReturnType<typeof setTimeout> | undefined;
  let _requestId = 0;

  async function _run(currentQuery: string, requestId: number): Promise<void> {
    const accessToken = token();
    if (accessToken === undefined) {
      return;
    }
    loading.value = true;
    const result = await getJson<SymbolSearchResponse>(
      `/api/v1/symbols/search?q=${encodeURIComponent(currentQuery)}`,
      accessToken,
    );
    if (requestId !== _requestId) {
      return; // A newer query superseded this response.
    }
    loading.value = false;
    if (!result.ok) {
      error.value = result.error.message;
      results.value = [];
      return;
    }
    error.value = undefined;
    results.value = result.value.results;
  }

  watch(query, (value) => {
    if (_timer) {
      clearTimeout(_timer);
    }
    const trimmed = value.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      _requestId += 1;
      results.value = [];
      loading.value = false;
      return;
    }
    _timer = setTimeout(() => {
      _requestId += 1;
      void _run(trimmed, _requestId);
    }, DEBOUNCE_MS);
  });

  return { query, results, loading, error };
}
