// Market data state (Pinia): candle series for the two Phase 1 panels and
// the live BTCUSDT stream. The WebSocket itself is imperative (like the chart)
// and lives outside reactivity; only its messages enter the store.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { CandleSeriesResponse, StreamServerMessage } from "../../shared/api-types.js";
import type { Candle } from "../../shared/candle.js";
import { getJson } from "../api/http-client";

export type StreamState = "idle" | "connecting" | "live" | "closed";

const CRYPTO_SYMBOL = "BTCUSDT";
const CRYPTO_TIMEFRAME = "1m";
const STOCK_SYMBOL = "AAPL";

export const useMarketStore = defineStore("market", () => {
  const _cryptoCandles = ref<readonly Candle[]>([]);
  const _stockCandles = ref<readonly Candle[]>([]);
  const _liveCandle = ref<Candle | undefined>(undefined);
  const _streamState = ref<StreamState>("idle");
  const _error = ref<string | undefined>(undefined);

  let _socket: WebSocket | undefined;

  const cryptoCandles = computed(() => _cryptoCandles.value);
  const stockCandles = computed(() => _stockCandles.value);
  const liveCandle = computed(() => _liveCandle.value);
  const streamState = computed(() => _streamState.value);
  const error = computed(() => _error.value);

  async function loadCrypto(token: string): Promise<void> {
    const path = `/api/candles/crypto?symbolId=${CRYPTO_SYMBOL}&timeframe=${CRYPTO_TIMEFRAME}&limit=500`;
    const result = await getJson<CandleSeriesResponse>(path, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _cryptoCandles.value = result.value.candles;
  }

  async function loadStock(token: string): Promise<void> {
    const result = await getJson<CandleSeriesResponse>(
      `/api/candles/stock?symbolId=${STOCK_SYMBOL}`,
      token,
    );
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _stockCandles.value = result.value.candles;
  }

  function connectStream(token: string): void {
    disconnectStream();
    _streamState.value = "connecting";
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/stream?token=${encodeURIComponent(token)}`,
    );
    _socket = socket;
    socket.addEventListener("open", () => {
      socket.send(
        JSON.stringify({ type: "subscribe", symbolId: CRYPTO_SYMBOL, timeframe: CRYPTO_TIMEFRAME }),
      );
    });
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      try {
        const message = JSON.parse(event.data) as StreamServerMessage;
        if (message.type === "candle") {
          _liveCandle.value = message.candle;
          _streamState.value = "live";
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
    _streamState.value = "idle";
  }

  return {
    cryptoCandles,
    stockCandles,
    liveCandle,
    streamState,
    error,
    loadCrypto,
    loadStock,
    connectStream,
    disconnectStream,
  };
});
