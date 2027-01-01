import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'

import { candleSeriesResponseSchema, parseStreamServerMessage } from '@dachart/shared/api-types.js'
import { parseCandleSource, streamKey, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import type { PaneState } from '@dachart/shared/layout.js'
import { apiUrl, getJson } from '../api/http-client'
import { fetchFullHistory } from '../pine/tester-full-history'
import { type FullHistoryResult } from '../pine/full-history-result.interface.js'
import { recordTickAt } from '../utils/market/stream-freshness'

export type StreamState = 'idle' | 'connecting' | 'live' | 'closed'

// A series' first-load state, tracked per series key: the chart must
// be able to tell "still fetching" apart from "the fetch settled and
// there is nothing" -- an unset series is not an empty market, and
// only a settled fetch (an empty answer, or a failure) may be shown
// to the visitor as "No data".
export type SeriesLoadState = 'idle' | 'loading' | 'loaded' | 'empty' | 'failed'

// The candles endpoint's own cap. A pane loads this much history so
// slow strategies (a 200-length EMA needs its warmup plus room for
// signals after it) still produce a readable tester run; at 500 bars
// the built-in EMA 50/200 example found no cross at all in its window.
const HISTORY_LIMIT = 1000

// Backfill stops here: two years at 1h is 17,520 bars, so the cap
// leaves headroom at the timeframe that needs it most; lower
// timeframes simply reach as far back as the cap allows, and a series
// listed later than the cap reaches stops at its listing start first.
export const MAX_SERIES_BARS = 20_000

/**
 * Merge one older page in front of a loaded series. The page may
 * repeat the boundary bar (it is anchored at the oldest loaded bar's
 * end), so only strictly older bars join; the result stays ascending
 * and duplicate-free.
 */
export function mergeOlderPage(
  existing: readonly Candle[],
  page: readonly Candle[],
): { merged: readonly Candle[]; added: number } {
  const first = existing[0]
  if (first === undefined) {
    return { merged: page, added: page.length }
  }
  const older = page.filter((candle) => candle.timeMs < first.timeMs)
  if (older.length === 0) {
    return { merged: existing, added: 0 }
  }
  return { merged: [...older, ...existing], added: older.length }
}

// The same pair name exists on several exchanges, so the source is
// part of every stream key: a Binance bar must never land in a Bybit
// pane's live slot.
function seriesKey(pane: PaneState): string {
  return streamKey(pane.source, pane.symbolId, pane.timeframe)
}

function parseStreamKey(
  key: string,
): { source: CandleSource; symbolId: string; timeframe: string } | undefined {
  const [rawSource, symbolId, timeframe] = key.split('|')
  const source = parseCandleSource(rawSource)
  if (source === undefined || symbolId === undefined || timeframe === undefined) {
    return undefined
  }
  return { source, symbolId, timeframe }
}

export const useMarketStore = defineStore('market', () => {
  const _series = ref<ReadonlyMap<string, readonly Candle[]>>(new Map())
  const _loadStates = ref<ReadonlyMap<string, SeriesLoadState>>(new Map())
  const _fullSeries = ref<ReadonlyMap<string, FullHistoryResult>>(new Map())
  const _live = ref<ReadonlyMap<string, Candle>>(new Map())
  const _lastTickAt = ref<ReadonlyMap<string, number>>(new Map())
  const _streamState = ref<StreamState>('idle')
  const _error = ref<string | undefined>(undefined)

  let _socket: WebSocket | undefined
  const _wantedStreams = new Set<string>()
  const _olderLoading = new Set<string>()
  const _olderExhausted = new Set<string>()
  const _seriesLoading = new Map<string, Promise<void>>()
  const _fullSeriesLoading = new Map<string, Promise<FullHistoryResult | undefined>>()

  const streamState = computed(() => _streamState.value)
  const error = computed(() => _error.value)

  function seriesFor(pane: PaneState): readonly Candle[] {
    return _series.value.get(seriesKey(pane)) ?? []
  }

  function loadStateFor(pane: PaneState): SeriesLoadState {
    const key = seriesKey(pane)
    const state = _loadStates.value.get(key)
    if (state !== undefined) {
      return state
    }
    return _series.value.has(key) ? 'loaded' : 'idle'
  }

  function setLoadState(key: string, state: SeriesLoadState): void {
    const next = new Map(_loadStates.value)
    next.set(key, state)
    _loadStates.value = next
  }

  function liveFor(pane: PaneState): Candle | undefined {
    if (pane.source === 'yahoo') {
      return undefined
    }
    return _live.value.get(streamKey(pane.source, pane.symbolId, pane.timeframe))
  }

  function lastTickAtFor(pane: PaneState): number | undefined {
    if (pane.source === 'yahoo') {
      return undefined
    }
    return _lastTickAt.value.get(streamKey(pane.source, pane.symbolId, pane.timeframe))
  }

  async function loadSeries(token: string | undefined, pane: PaneState): Promise<void> {
    const key = seriesKey(pane)
    if (_series.value.has(key)) {
      setLoadState(key, _series.value.get(key)?.length === 0 ? 'empty' : 'loaded')
      return
    }
    // Two panes (or a pane and a study restore) can ask for the same
    // series in the same tick; they share one fetch instead of
    // doubling the visitor's first-load wait.
    const inFlight = _seriesLoading.get(key)
    if (inFlight !== undefined) {
      return inFlight
    }
    const task = (async (): Promise<void> => {
      setLoadState(key, 'loading')
      const path =
        pane.source !== 'yahoo'
          ? `/candles/crypto?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}&source=${pane.source}`
          : `/candles/stock?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}`
      const result = await getJson(path, candleSeriesResponseSchema, token)
      if (!result.ok) {
        _error.value = result.error.message
        setLoadState(key, 'failed')
        return
      }
      const next = new Map(_series.value)
      next.set(key, result.value.candles)
      _series.value = next
      setLoadState(key, result.value.candles.length === 0 ? 'empty' : 'loaded')
    })()
    _seriesLoading.set(key, task)
    try {
      await task
    } finally {
      _seriesLoading.delete(key)
    }
  }

  // One older page per scroll-to-the-edge gesture: the in-flight set
  // keeps a range-event burst from stacking requests, and the
  // exhausted set remembers a listing start (or the series cap) so a
  // user parked at the left edge does not refetch an empty page
  // forever. Yahoo panes page the same way, bounded by the window
  // Yahoo holds for the timeframe (days for 1m, years for 1d): a
  // short page at the window's edge marks the series exhausted.
  async function loadOlderSeries(token: string | undefined, pane: PaneState): Promise<void> {
    const key = seriesKey(pane)
    const existing = _series.value.get(key)
    if (existing === undefined || existing.length === 0) {
      return
    }
    if (_olderLoading.has(key) || _olderExhausted.has(key)) {
      return
    }
    if (existing.length >= MAX_SERIES_BARS) {
      _olderExhausted.add(key)
      return
    }
    const step = timeframeMs(pane.timeframe)
    const oldest = existing[0]
    if (step === undefined || oldest === undefined) {
      return
    }
    _olderLoading.add(key)
    try {
      const path =
        pane.source !== 'yahoo'
          ? `/candles/crypto?symbolId=${encodeURIComponent(pane.symbolId)}` +
            `&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}&source=${pane.source}` +
            `&end=${oldest.timeMs + step}`
          : `/candles/stock?symbolId=${encodeURIComponent(pane.symbolId)}` +
            `&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}` +
            `&end=${oldest.timeMs + step}`
      const result = await getJson(path, candleSeriesResponseSchema, token)
      if (!result.ok) {
        _error.value = result.error.message
        return
      }
      // The series may have been replaced while the page was in
      // flight; merging into anything but the series we set out from
      // would splice two markets together.
      const current = _series.value.get(key)
      if (current === undefined || current[0]?.timeMs !== oldest.timeMs) {
        return
      }
      const { merged, added } = mergeOlderPage(current, result.value.candles)
      if (added === 0 || result.value.candles.length < HISTORY_LIMIT) {
        _olderExhausted.add(key)
      }
      if (added > 0) {
        const next = new Map(_series.value)
        next.set(key, merged)
        _series.value = next
      }
    } finally {
      _olderLoading.delete(key)
    }
  }

  /**
   * The Strategy Tester's history: the full series for a pane,
   * loaded page by page from the same candles endpoint the chart
   * backfill uses, but into a cache of its own -- a tester run must
   * measure the same bars no matter how far the chart was scrolled,
   * so it never reads (or mutates) the chart's series. A cached
   * result is reused while it covers the requested start, or the
   * source already ran out, or the cap already stopped the walk.
   */
  async function loadFullSeries(
    token: string | undefined,
    pane: PaneState,
    targetStartMs: number | undefined,
  ): Promise<FullHistoryResult | undefined> {
    const key = seriesKey(pane)
    // A caller whose target the cache already covers never waits.
    // A caller who arrives while a walk for this series is running
    // shares that walk instead of starting a second, overlapping
    // one from the newest page: when the shared walk lands and
    // still falls short of this caller's deeper target, the loop
    // starts one more walk seeded with the bars already loaded, so
    // only the missing prefix is fetched. The loop therefore runs
    // at most one walk per caller, and walks for one series never
    // overlap.
    while (true) {
      const cached = _fullSeries.value.get(key)
      if (
        cached !== undefined &&
        (cached.exhausted ||
          cached.hitCap ||
          targetStartMs === undefined ||
          (cached.candles[0] !== undefined && cached.candles[0].timeMs <= targetStartMs))
      ) {
        return cached
      }
      const inFlight = _fullSeriesLoading.get(key)
      if (inFlight !== undefined) {
        await inFlight
        continue
      }
      const step = timeframeMs(pane.timeframe)
      if (step === undefined) {
        return undefined
      }
      const fetchPage = async (endMs: number | undefined): Promise<readonly Candle[]> => {
        const base =
          pane.source !== 'yahoo'
            ? `/candles/crypto?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}&source=${pane.source}`
            : `/candles/stock?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}`
        const result = await getJson(
          endMs === undefined ? base : `${base}&end=${endMs}`,
          candleSeriesResponseSchema,
          token,
        )
        if (!result.ok) {
          _error.value = result.error.message
          return []
        }
        return result.value.candles
      }
      const task = (async (): Promise<FullHistoryResult | undefined> => {
        const loaded = await fetchFullHistory(fetchPage, {
          pageSize: HISTORY_LIMIT,
          stepMs: step,
          targetStartMs,
          maxBars: MAX_SERIES_BARS,
          seedCandles: cached?.candles,
        })
        if (loaded.candles.length === 0) {
          return cached
        }
        const next = new Map(_fullSeries.value)
        next.set(key, loaded)
        _fullSeries.value = next
        return loaded
      })()
      _fullSeriesLoading.set(key, task)
      try {
        return await task
      } finally {
        _fullSeriesLoading.delete(key)
      }
    }
  }

  function connectStream(token: string | undefined): void {
    disconnectStream()
    _streamState.value = 'connecting'
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    // A guest connects without a credential: the stream carries
    // public market data only, and the server accepts the upgrade
    // without a token for exactly that reason.
    const query = token !== undefined ? `?token=${encodeURIComponent(token)}` : ''
    // The socket needs an absolute ws(s) URL: a same-origin API base
    // takes this page's host, an absolute base just swaps its scheme.
    const streamUrl = apiUrl(`/stream${query}`)
    const socket = new WebSocket(
      streamUrl.startsWith('/')
        ? `${protocol}//${window.location.host}${streamUrl}`
        : streamUrl.replace(/^http/, 'ws'),
    )
    _socket = socket
    socket.addEventListener('open', () => {
      for (const key of _wantedStreams) {
        _sendSubscribe(socket, key)
      }
    })
    socket.addEventListener('message', (event: MessageEvent<string>) => {
      // A malformed frame is ignored; the stream stays up.
      const raw = from((): unknown => JSON.parse(event.data))
      if (!raw.ok) {
        return
      }
      const message = parseStreamServerMessage(raw.value)
      if (!message) {
        return
      }
      if (message.type === 'candle') {
        const key = streamKey(
          message.candle.source,
          message.candle.symbolId,
          message.candle.timeframe,
        )
        const next = new Map(_live.value)
        next.set(key, message.candle)
        _live.value = next
        _lastTickAt.value = recordTickAt(_lastTickAt.value, key, Date.now())
        _streamState.value = 'live'
      } else {
        _error.value = message.detail
      }
    })
    socket.addEventListener('close', () => {
      if (_socket === socket) {
        _streamState.value = 'closed'
      }
    })
  }

  function disconnectStream(): void {
    if (_socket) {
      _socket.close()
      _socket = undefined
    }
    if (_streamState.value !== 'idle') {
      _streamState.value = 'idle'
    }
  }

  function syncStreams(panes: readonly PaneState[]): void {
    const wanted = new Set<string>()
    for (const pane of panes) {
      if (pane.source !== 'yahoo') {
        wanted.add(streamKey(pane.source, pane.symbolId, pane.timeframe))
        // A Renko pane displays bricks built from the 1m series, so
        // that stream is wanted even on a coarser pane timeframe.
        if (pane.chartType === 'renko' && pane.timeframe !== '1m') {
          wanted.add(streamKey(pane.source, pane.symbolId, '1m'))
        }
      }
    }
    for (const key of wanted) {
      if (!_wantedStreams.has(key) && _socket?.readyState === WebSocket.OPEN) {
        _sendSubscribe(_socket, key)
      }
    }
    for (const key of _wantedStreams) {
      if (!wanted.has(key) && _socket?.readyState === WebSocket.OPEN) {
        const parsed = parseStreamKey(key)
        if (parsed) {
          _socket.send(JSON.stringify({ type: 'unsubscribe', ...parsed }))
        }
      }
    }
    _wantedStreams.clear()
    for (const key of wanted) {
      _wantedStreams.add(key)
    }
  }

  function _sendSubscribe(socket: WebSocket, key: string): void {
    const parsed = parseStreamKey(key)
    if (parsed) {
      socket.send(JSON.stringify({ type: 'subscribe', ...parsed }))
    }
  }

  return {
    streamState,
    error,
    seriesFor,
    loadStateFor,
    liveFor,
    lastTickAtFor,
    loadSeries,
    loadOlderSeries,
    loadFullSeries,
    connectStream,
    disconnectStream,
    syncStreams,
  }
})
