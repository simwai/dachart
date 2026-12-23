// Market data state (Pinia): candle series per pane and the live crypto
// streams. Series are cached by (source, symbol, timeframe); the WebSocket
// itself is imperative (like the chart) and lives outside reactivity -- only
// its messages enter the store. Phase 2 generalised the Phase 1 two-panel
// store to any set of layout panes.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { CandleSeriesResponse, StreamServerMessage } from "../../shared/api-types.js";
import type { Candle } from "../../shared/candle.js";
import type { PaneState } from "../../shared/layout.js";
import { getJson } from "../api/http-client";

export type StreamState = "idle" | "connecting" | "live" | "closed";

const HISTORY_LIMIT = 500;

function seriesKey(pane: PaneState): string {
  return `${pane.source}|${pane.symbolId}|${pane.timeframe}`;
}

function streamKey(symbolId: string, timeframe: string): string {
  return `${symbolId}|${timeframe}`;
}

export const useMarketStore = defineStore("market", () => {
  const _series = ref<ReadonlyMap<string, readonly Candle[]>>(new Map());
  const _live = ref<ReadonlyMap<string, Candle>>(new Map());
  const _streamState = ref<StreamState>("idle");
  const _error = ref<string | undefined>(undefined);

  let _socket: WebSocket | undefined;
  const _wantedStreams = new Set<string>();

  const streamState = computed(() => _streamState.value);
  const error = computed(() => _error.value);

  function seriesFor(pane: PaneState): readonly Candle[] {
    return _series.value.get(seriesKey(pane)) ?? [];
  }

  function liveFor(pane: PaneState): Candle | undefined {
    if (pane.source !== "bybit") {
      return undefined;
    }
    return _live.value.get(streamKey(pane.symbolId, pane.timeframe));
  }

  /** Fetch (once) and cache the history series a pane displays. */
  async function loadSeries(token: string, pane: PaneState): Promise<void> {
    const key = seriesKey(pane);
    if (_series.value.has(key)) {
      return;
    }
    const path =
      pane.source === "bybit"
        ? `/api/v1/candles/crypto?symbolId=${encodeURIComponent(pane.symbolId)}&timeframe=${pane.timeframe}&limit=${HISTORY_LIMIT}`
        : `/api/v1/candles/stock?symbolId=${encodeURIComponent(pane.symbolId)}`;
    const result = await getJson<CandleSeriesResponse>(path, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    const next = new Map(_series.value);
    next.set(key, result.value.candles);
    _series.value = next;
  }

  function connectStream(token: string): void {
    disconnectStream();
    _streamState.value = "connecting";
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/v1/stream?token=${encodeURIComponent(token)}`,
    );
    _socket = socket;
    socket.addEventListener("open", () => {
      for (const key of _wantedStreams) {
        _sendSubscribe(socket, key);
      }
    });
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      try {
        const message = JSON.parse(event.data) as StreamServerMessage;
        if (message.type === "candle") {
          const next = new Map(_live.value);
          next.set(streamKey(message.candle.symbolId, message.candle.timeframe), message.candle);
          _live.value = next;
          _streamState.value = "live";
        } else {
          _error.value = message.detail;
        }
      } catch {
        // A malformed frame is ignored; the stream stays up.
      }
    });
    socket.addEventListener("close", () => {
      if (_socket === socket) {
        _streamState.value = "closed";
      }
    });
  }

  function disconnectStream(): void {
    if (_socket) {
      _socket.close();
      _socket = undefined;
    }
    if (_streamState.value !== "idle") {
      _streamState.value = "idle";
    }
  }

  /**
   * Align the socket's subscriptions with the crypto panes on screen:
   * subscribe what is new, unsubscribe what no pane needs anymore.
   */
  function syncStreams(panes: readonly PaneState[]): void {
    const wanted = new Set<string>();
    for (const pane of panes) {
      if (pane.source === "bybit") {
        wanted.add(streamKey(pane.symbolId, pane.timeframe));
      }
    }
    for (const key of wanted) {
      if (!_wantedStreams.has(key) && _socket?.readyState === WebSocket.OPEN) {
        _sendSubscribe(_socket, key);
      }
    }
    for (const key of _wantedStreams) {
      if (!wanted.has(key) && _socket?.readyState === WebSocket.OPEN) {
        const [symbolId, timeframe] = key.split("|") as [string, string];
        _socket.send(JSON.stringify({ type: "unsubscribe", symbolId, timeframe }));
      }
    }
    _wantedStreams.clear();
    for (const key of wanted) {
      _wantedStreams.add(key);
    }
  }

  function _sendSubscribe(socket: WebSocket, key: string): void {
    const [symbolId, timeframe] = key.split("|") as [string, string];
    socket.send(JSON.stringify({ type: "subscribe", symbolId, timeframe }));
  }

  return {
    streamState,
    error,
    seriesFor,
    liveFor,
    loadSeries,
    connectStream,
    disconnectStream,
    syncStreams,
  };
});
