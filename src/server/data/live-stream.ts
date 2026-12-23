// Live candle stream: one CCXT Pro watch loop per (symbol, timeframe) key,
// fanned out to the browser sockets subscribed to that key. A loop starts
// with the key's first subscriber and stops when its last one leaves.
// Phase 2 generalised the Phase 1 single-stream (BTCUSDT 1m) version to any
// crypto symbol/timeframe the REST endpoint serves.

import type { WebSocket } from "ws";

import type { StreamServerMessage } from "../../shared/api-types.js";
import { CRYPTO_TIMEFRAMES, SYMBOL_ID_PATTERN } from "../../shared/candle.js";
import { toUnifiedSymbol, watchedRowToCandle, type BybitAdapter } from "./bybit-adapter.js";

const RECONNECT_DELAY_MS = 2_000;

interface RunningStream {
  readonly sockets: Set<WebSocket>;
  running: boolean;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function streamKey(symbolId: string, timeframe: string): string {
  return `${symbolId}|${timeframe}`;
}

export class LiveStream {
  private readonly _adapter: BybitAdapter;
  private readonly _streams = new Map<string, RunningStream>();
  private readonly _socketKeys = new Map<WebSocket, Set<string>>();

  constructor(adapter: BybitAdapter) {
    this._adapter = adapter;
  }

  /** Register a browser socket; returns false for unsupported subscriptions. */
  subscribe(socket: WebSocket, symbolId: string, timeframe: string): boolean {
    if (!SYMBOL_ID_PATTERN.test(symbolId) || !CRYPTO_TIMEFRAMES.includes(timeframe)) {
      const message: StreamServerMessage = {
        type: "error",
        detail: `Cannot stream ${symbolId} ${timeframe}.`,
      };
      socket.send(JSON.stringify(message));
      return false;
    }
    const key = streamKey(symbolId, timeframe);
    let stream = this._streams.get(key);
    if (!stream) {
      stream = { sockets: new Set(), running: false };
      this._streams.set(key, stream);
    }
    stream.sockets.add(socket);
    let keys = this._socketKeys.get(socket);
    if (!keys) {
      keys = new Set();
      this._socketKeys.set(socket, keys);
      socket.on("close", () => {
        this._detach(socket);
      });
    }
    keys.add(key);
    if (!stream.running) {
      stream.running = true;
      void this._watchLoop(key, symbolId, timeframe, stream);
    }
    return true;
  }

  /** Drop one subscription of a socket (the pane changed or closed). */
  unsubscribe(socket: WebSocket, symbolId: string, timeframe: string): void {
    const key = streamKey(symbolId, timeframe);
    const stream = this._streams.get(key);
    if (stream) {
      stream.sockets.delete(socket);
      if (stream.sockets.size === 0 && !stream.running) {
        this._streams.delete(key);
      }
    }
    this._socketKeys.get(socket)?.delete(key);
  }

  private _detach(socket: WebSocket): void {
    const keys = this._socketKeys.get(socket);
    if (!keys) {
      return;
    }
    for (const key of keys) {
      const stream = this._streams.get(key);
      if (stream) {
        stream.sockets.delete(socket);
        if (stream.sockets.size === 0 && !stream.running) {
          this._streams.delete(key);
        }
      }
    }
    this._socketKeys.delete(socket);
  }

  private _broadcast(stream: RunningStream, message: StreamServerMessage): void {
    const payload = JSON.stringify(message);
    for (const socket of stream.sockets) {
      if (socket.readyState === socket.OPEN) {
        socket.send(payload);
      }
    }
  }

  private async _watchLoop(
    key: string,
    symbolId: string,
    timeframe: string,
    stream: RunningStream,
  ): Promise<void> {
    while (stream.sockets.size > 0) {
      const created = await this._adapter.createProExchange();
      if (!created.ok) {
        await delay(RECONNECT_DELAY_MS);
        continue;
      }
      const exchange = created.value;
      try {
        while (stream.sockets.size > 0) {
          const raw = await exchange.watchOHLCV(toUnifiedSymbol(symbolId), timeframe);
          const last = raw[raw.length - 1];
          if (last) {
            this._broadcast(stream, {
              type: "candle",
              candle: watchedRowToCandle(last, symbolId, timeframe),
            });
          }
        }
      } catch {
        // A dropped stream reconnects below; subscribers keep their sockets.
        await delay(RECONNECT_DELAY_MS);
      } finally {
        await exchange.close().catch(() => undefined);
      }
    }
    stream.running = false;
    if (stream.sockets.size === 0) {
      if (this._streams.get(key) === stream) {
        this._streams.delete(key);
      }
    } else {
      // A subscriber arrived while this loop was winding down (the exchange
      // close above suspends): take over for it instead of stranding it.
      stream.running = true;
      void this._watchLoop(key, symbolId, timeframe, stream);
    }
  }
}
