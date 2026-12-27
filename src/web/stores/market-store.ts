import { defineStore } from "pinia"
import { from } from "super-result"
import { computed, ref } from "vue"

import { candleSeriesResponseSchema, parseStreamServerMessage } from "../../shared/api-types.js"
import { parseCandleSource, type Candle, type CandleSource } from "../../shared/candle.js"
import type { PaneState } from "../../shared/layout.js"
import { getJson } from "../api/http-client"
import { recordTickAt } from "../stream-freshness"

export type StreamState = "idle" | "connecting" | "live" | "closed"

const HISTORY_LIMIT = 500

function seriesKey(pane: PaneState): string {
  return `${pane.source}|${pane.symbolId}|${pane.timeframe}`
}

// The same pair name exists on several exchanges, so the source is
// part of every stream key: a Binance bar must never land in a Bybit
// pane's live slot.
function streamKey(source: CandleSource, symbolId: string, timeframe: string): string {
  return `${source}|${symbolId}|${timeframe}`
}

function parseStreamKey(
  key: string,
): { source: CandleSource; symbolId: string; timeframe: string } | undefined {
  const [rawSource, symbolId, timeframe] = key.split("|")
  const source = parseCandleSource(rawSource)
  if (source === undefined || symbolId === undefined || timeframe === undefined) {
    return undefined
  }
  return { source, symbolId, timeframe }
}

export const useMarketStore = defineStore("market", () => {
  const _series = ref<ReadonlyMap<string, readonly Candle[]>>(new Map())
  const _live = ref<ReadonlyMap<string, Candle>>(new Map())
  const _lastTickAt = ref<ReadonlyMap<string, number>>(new Map())
  const _streamState = ref<StreamState>("idle")
  const _error = ref<string | undefined>(undefined)

  let _socket: WebSocket | undefined
  const _wantedStreams = new Set<string>()

  const streamState = computed(() => _streamState.value)
  const error = computed(() => _error.value)

  function seriesFor(pane: PaneState): readonly Candle[] {
    return _series.value.get(seriesKey(pane)) ?? []
  }

  function liveFor(pane: PaneState): Candle | undefined {
    if (pane.source === "yahoo") {
      return undefined
    }
    return _live.value.get(streamKey(pane.source, pane.symbolId, pane.timeframe))
  }

  function lastTickAtFor(pane: PaneState): number | undefined {
    if (pane.source === "yahoo") {
      return undefined
    }
    return _lastTickAt.value.get(streamKey(pane.source, pane.symbolId, pane.timeframe))
  }

  async function loadSeries(token: string, pane: PaneState): Promise<void> {
    const key = seriesKey(pane)
    if (_series.value.has(key)) {
      return
    }
    const path =
      pane.source !== "yahoo"
        ? `/api/v1/candles/crypto?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}&source=${pane.source}`
        : `/api/v1/candles/stock?symbolId=${encodeURIComponent(pane.symbolId)}`
    const result = await getJson(path, candleSeriesResponseSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    const next = new Map(_series.value)
    next.set(key, result.value.candles)
    _series.value = next
  }

  function connectStream(token: string): void {
    disconnectStream()
    _streamState.value = "connecting"
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/v1/stream?token=${encodeURIComponent(token)}`,
    )
    _socket = socket
    socket.addEventListener("open", () => {
      for (const key of _wantedStreams) {
        _sendSubscribe(socket, key)
      }
    })
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      // A malformed frame is ignored; the stream stays up.
      const raw = from((): unknown => JSON.parse(event.data))
      if (!raw.ok) {
        return
      }
      const message = parseStreamServerMessage(raw.value)
      if (!message) {
        return
      }
      if (message.type === "candle") {
        const key = streamKey(
          message.candle.source,
          message.candle.symbolId,
          message.candle.timeframe,
        )
        const next = new Map(_live.value)
        next.set(key, message.candle)
        _live.value = next
        _lastTickAt.value = recordTickAt(_lastTickAt.value, key, Date.now())
        _streamState.value = "live"
      } else {
        _error.value = message.detail
      }
    })
    socket.addEventListener("close", () => {
      if (_socket === socket) {
        _streamState.value = "closed"
      }
    })
  }

  function disconnectStream(): void {
    if (_socket) {
      _socket.close()
      _socket = undefined
    }
    if (_streamState.value !== "idle") {
      _streamState.value = "idle"
    }
  }

  function syncStreams(panes: readonly PaneState[]): void {
    const wanted = new Set<string>()
    for (const pane of panes) {
      if (pane.source !== "yahoo") {
        wanted.add(streamKey(pane.source, pane.symbolId, pane.timeframe))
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
          _socket.send(JSON.stringify({ type: "unsubscribe", ...parsed }))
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
      socket.send(JSON.stringify({ type: "subscribe", ...parsed }))
    }
  }

  return {
    streamState,
    error,
    seriesFor,
    liveFor,
    lastTickAtFor,
    loadSeries,
    connectStream,
    disconnectStream,
    syncStreams,
  }
})
