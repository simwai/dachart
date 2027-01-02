import { inject, injectable } from 'tsyringe'
import { BYBIT_ADAPTER, CCXT_ADAPTERS, STREAMING_ADAPTER_RESOLVER } from '../composition-tokens.js'
import type { WebSocket } from 'ws'

import { type StreamServerMessage } from '@dachart/shared/stream-server-message.type.js'

import { CRYPTO_TIMEFRAMES, sourceDisplayName, streamKey } from '@dachart/shared/candle-helpers.js'
import { SYMBOL_ID_PATTERN, type CandleSource } from '@dachart/shared/candle-schemas.js'

import { delay } from './async-helpers.js'

import { toUnifiedSymbol, watchedRowToCandle, type BybitAdapter } from './bybit-adapter.js'

import { ccxtRowToCandle, type CcxtAdapter } from './ccxt-adapter.js'

const RECONNECT_DELAY_MS = 2_000

interface RunningStream {
  readonly sockets: Set<WebSocket>
  running: boolean
}

@injectable()
export class LiveStream {
  private readonly _bybit: BybitAdapter
  private readonly _ccxt: Map<CandleSource, CcxtAdapter>
  private readonly _streamingResolver:
    ((source: CandleSource) => CcxtAdapter | undefined) | undefined
  private readonly _streams = new Map<string, RunningStream>()
  private readonly _socketKeys = new Map<WebSocket, Set<string>>()

  constructor(
    @inject(BYBIT_ADAPTER) bybit: BybitAdapter,
    @inject(CCXT_ADAPTERS) ccxtAdapters: readonly CcxtAdapter[] = [],
    // Resolves streaming adapters beyond the explicitly wired venues —
    // the exchange registry's on-demand adapters. An exchange without
    // a CCXT pro class resolves to undefined and keeps the honest
    // "not available" answer below.
    @inject(STREAMING_ADAPTER_RESOLVER)
    streamingResolver?: (source: CandleSource) => CcxtAdapter | undefined,
  ) {
    this._bybit = bybit
    this._ccxt = new Map(ccxtAdapters.map((adapter) => [adapter.source, adapter]))
    this._streamingResolver = streamingResolver
  }

  subscribe(
    socket: WebSocket,
    symbolId: string,
    timeframe: string,
    source: CandleSource = 'bybit',
  ): boolean {
    if (!SYMBOL_ID_PATTERN.test(symbolId) || !CRYPTO_TIMEFRAMES.includes(timeframe)) {
      const message: StreamServerMessage = {
        type: 'error',
        detail: `Cannot stream ${symbolId} ${timeframe}.`,
      }
      socket.send(JSON.stringify(message))
      return false
    }
    if (source !== 'bybit' && !this._ccxt.has(source)) {
      const resolved = this._streamingResolver?.(source)
      if (resolved !== undefined) {
        this._ccxt.set(source, resolved)
      }
    }
    if (source !== 'bybit' && !this._ccxt.has(source)) {
      const message: StreamServerMessage = {
        type: 'error',
        detail: `Live streaming is not available for ${sourceDisplayName(source)}.`,
      }
      socket.send(JSON.stringify(message))
      return false
    }
    const key = streamKey(source, symbolId, timeframe)
    let stream = this._streams.get(key)
    if (!stream) {
      stream = { sockets: new Set(), running: false }
      this._streams.set(key, stream)
    }
    stream.sockets.add(socket)
    let keys = this._socketKeys.get(socket)
    if (!keys) {
      keys = new Set()
      this._socketKeys.set(socket, keys)
      socket.on('close', () => {
        this._detach(socket)
      })
    }
    keys.add(key)
    if (!stream.running) {
      stream.running = true
      void this._watchLoop(key, source, symbolId, timeframe, stream)
    }
    return true
  }

  unsubscribe(
    socket: WebSocket,
    symbolId: string,
    timeframe: string,
    source: CandleSource = 'bybit',
  ): void {
    const key = streamKey(source, symbolId, timeframe)
    const stream = this._streams.get(key)
    if (stream) {
      stream.sockets.delete(socket)
      if (stream.sockets.size === 0 && !stream.running) {
        this._streams.delete(key)
      }
    }
    this._socketKeys.get(socket)?.delete(key)
  }

  private _detach(socket: WebSocket): void {
    const keys = this._socketKeys.get(socket)
    if (!keys) {
      return
    }
    for (const key of keys) {
      const stream = this._streams.get(key)
      if (stream) {
        stream.sockets.delete(socket)
        if (stream.sockets.size === 0 && !stream.running) {
          this._streams.delete(key)
        }
      }
    }
    this._socketKeys.delete(socket)
  }

  private _broadcast(stream: RunningStream, message: StreamServerMessage): void {
    const payload = JSON.stringify(message)
    for (const socket of stream.sockets) {
      if (socket.readyState === socket.OPEN) {
        socket.send(payload)
      }
    }
  }

  private async _watchLoop(
    key: string,
    source: CandleSource,
    symbolId: string,
    timeframe: string,
    stream: RunningStream,
  ): Promise<void> {
    if (source === 'bybit') {
      await this._watchBybitLoop(key, symbolId, timeframe, stream)
    } else {
      await this._watchCcxtLoop(key, source, symbolId, timeframe, stream)
    }
  }

  private async _watchBybitLoop(
    key: string,
    symbolId: string,
    timeframe: string,
    stream: RunningStream,
  ): Promise<void> {
    while (stream.sockets.size > 0) {
      const created = await this._bybit.createProExchange()
      if (!created.ok) {
        await delay(RECONNECT_DELAY_MS)
        continue
      }
      const exchange = created.value
      try {
        while (stream.sockets.size > 0) {
          const raw = await exchange.watchOHLCV(toUnifiedSymbol(symbolId), timeframe)
          const last = raw[raw.length - 1]
          if (last) {
            this._broadcast(stream, {
              type: 'candle',
              candle: watchedRowToCandle(last, symbolId, timeframe),
            })
          }
        }
      } catch {
        // A dropped stream reconnects below; subscribers keep their sockets.
        await delay(RECONNECT_DELAY_MS)
      } finally {
        await exchange.close().catch(() => undefined)
      }
    }
    this._windDown(key, stream, () => this._watchBybitLoop(key, symbolId, timeframe, stream))
  }

  private async _watchCcxtLoop(
    key: string,
    source: CandleSource,
    symbolId: string,
    timeframe: string,
    stream: RunningStream,
  ): Promise<void> {
    const adapter = this._ccxt.get(source)
    if (adapter === undefined) {
      this._windDown(key, stream, () =>
        this._watchCcxtLoop(key, source, symbolId, timeframe, stream),
      )
      return
    }
    while (stream.sockets.size > 0) {
      const created = await adapter.createProExchange()
      if (!created.ok) {
        await delay(RECONNECT_DELAY_MS)
        continue
      }
      const exchange = created.value
      // Streaming is an optional CCXT capability: an exchange with
      // neither a native candle watch nor a trade watch to aggregate
      // candles from gets one honest error instead of an endless
      // reconnect loop, and its panes keep refreshing through REST
      // history.
      if (!adapter.supportsWatch(exchange)) {
        this._broadcast(stream, {
          type: 'error',
          detail: `Live streaming is not available for ${sourceDisplayName(source)}.`,
        })
        await exchange.close().catch(() => undefined)
        break
      }
      try {
        while (stream.sockets.size > 0) {
          const raw = await adapter.watchCandleUpdates(exchange, symbolId, timeframe)
          const last = raw[raw.length - 1]
          if (last) {
            this._broadcast(stream, {
              type: 'candle',
              candle: ccxtRowToCandle(last, symbolId, timeframe, source),
            })
          }
        }
      } catch {
        await delay(RECONNECT_DELAY_MS)
      } finally {
        await exchange.close().catch(() => undefined)
      }
    }
    this._windDown(key, stream, () => this._watchCcxtLoop(key, source, symbolId, timeframe, stream))
  }

  private _windDown(key: string, stream: RunningStream, restart: () => Promise<void>): void {
    stream.running = false
    if (stream.sockets.size === 0) {
      if (this._streams.get(key) === stream) {
        this._streams.delete(key)
      }
    } else {
      // A subscriber arrived while this loop was winding down (the
      // exchange close above suspends): take over for it instead of
      // stranding it.
      stream.running = true
      void restart()
    }
  }
}
