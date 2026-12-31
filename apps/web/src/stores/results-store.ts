// Mutations go to the server first; only a success changes what the
// view shows (no optimistic updates), matching the other stores.
import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { candleSeriesResponseSchema, listResponseSchema } from "@dachart/shared/api-types.js"
import type { Candle } from "@dachart/shared/candle.js"
import {
  resultDetailViewSchema,
  resultSummaryViewSchema,
  seriesPlotViewSchema,
} from "@dachart/shared/results.js"
import { type ResultDetailView } from "@dachart/shared/result-detail-view.js"
import { type ResultSummaryView } from "@dachart/shared/result-summary-view.js"
import { type SeriesPlotView } from "@dachart/shared/series-plot-view.js"
import { deleteJson, getJson } from "../api/http-client"

const resultListSchema = listResponseSchema(resultSummaryViewSchema)
const plotListSchema = listResponseSchema(seriesPlotViewSchema)

export const useResultsStore = defineStore("results", () => {
  const _items = ref<readonly ResultSummaryView[]>([])
  const _detail = ref<ResultDetailView | undefined>(undefined)
  const _plots = ref<readonly SeriesPlotView[]>([])
  const _candles = ref<readonly Candle[]>([])
  const _error = ref<string | undefined>(undefined)
  const _busy = ref(false)

  const items = computed(() => _items.value)
  const detail = computed(() => _detail.value)
  const plots = computed(() => _plots.value)
  const candles = computed(() => _candles.value)
  const error = computed(() => _error.value)
  const busy = computed(() => _busy.value)

  async function loadList(token: string | undefined): Promise<void> {
    // Results are records pushed into an account from outside (the
    // MCP API); a guest has none and the list simply stays empty.
    if (token === undefined) {
      _items.value = []
      return
    }
    _busy.value = true
    const result = await getJson("/api/v1/results?limit=100", resultListSchema, token)
    _busy.value = false
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _items.value = result.value.data
  }

  async function openResult(token: string, resultId: string): Promise<void> {
    _busy.value = true
    _detail.value = undefined
    _plots.value = []
    _candles.value = []
    const detailResult = await getJson(`/api/v1/results/${resultId}`, resultDetailViewSchema, token)
    if (!detailResult.ok) {
      _busy.value = false
      _error.value = detailResult.error.message
      return
    }
    _detail.value = detailResult.value
    const run = detailResult.value
    const plotsResult = await getJson(
      `/api/v1/series-plots?resultId=${run.id}&limit=100`,
      plotListSchema,
      token,
    )
    if (plotsResult.ok) {
      _plots.value = plotsResult.value.data
    }
    // The price chart behind the trades is the market's own history for
    // the run's symbol and timeframe, fetched like any other pane.
    const path =
      run.source !== "yahoo"
        ? `/api/v1/candles/crypto?symbolId=${encodeURIComponent(run.symbolId)}&timeframe=${run.timeframe}&limit=1000&source=${run.source}`
        : `/api/v1/candles/stock?symbolId=${encodeURIComponent(run.symbolId)}&timeframe=${run.timeframe}&limit=1000`
    const candlesResult = await getJson(path, candleSeriesResponseSchema, token)
    _busy.value = false
    if (candlesResult.ok) {
      _candles.value = candlesResult.value.candles
    } else {
      // Trades and metrics still render; only the price backdrop is missing.
      _error.value = `Price history unavailable: ${candlesResult.error.message}`
    }
  }

  async function removeResult(token: string, resultId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/results/${resultId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _items.value = _items.value.filter((entry) => entry.id !== resultId)
    if (_detail.value?.id === resultId) {
      _detail.value = undefined
      _plots.value = []
      _candles.value = []
    }
  }

  function closeDetail(): void {
    _detail.value = undefined
    _plots.value = []
    _candles.value = []
  }

  return {
    items,
    detail,
    plots,
    candles,
    error,
    busy,
    loadList,
    openResult,
    removeResult,
    closeDetail,
  }
})
