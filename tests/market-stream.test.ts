import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { PaneState } from '../packages/shared/src/layout.js'
import { useMarketStore } from '../apps/web/src/stores/market-store.js'
import { symbolStreamStatus } from '../apps/web/src/utils/market/stream-freshness.js'

type Listener = (event: { data: string }) => void

class FakeWebSocket {
  static readonly OPEN = 1
  static instances: FakeWebSocket[] = []

  readonly url: string
  readyState = FakeWebSocket.OPEN
  readonly sent: string[] = []
  private readonly _listeners = new Map<string, Listener[]>()

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const listeners = this._listeners.get(type) ?? []
    listeners.push(listener)
    this._listeners.set(type, listeners)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = 3
  }

  emitMessage(candle: Candle): void {
    const event = { data: JSON.stringify({ type: 'candle', candle }) }
    for (const listener of this._listeners.get('message') ?? []) {
      listener(event)
    }
  }
}

function pane(symbolId: string): PaneState {
  return { symbolId, source: 'bybit', timeframe: '4h', chartType: 'candles' }
}

function candle(symbolId: string): Candle {
  return {
    timeMs: 1_700_000_000_000,
    open: 100,
    high: 101,
    low: 99,
    close: 100.5,
    volume: 12,
    symbolId,
    timeframe: '4h',
    source: 'bybit',
  }
}

const BTC_PANE = pane('BTCUSDT')
const ETH_PANE = pane('ETHUSDT')

describe('market store tick freshness', () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
    setActivePinia(createPinia())
    vi.stubGlobal('window', { location: { protocol: 'http:', host: 'localhost:5173' } })
    vi.stubGlobal('WebSocket', FakeWebSocket)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('records a tick only for the symbol that ticked', () => {
    const market = useMarketStore()
    market.connectStream('token')
    const socket = FakeWebSocket.instances[0]
    expect(socket).toBeDefined()
    if (!socket) return

    socket.emitMessage(candle('BTCUSDT'))

    expect(market.streamState).toBe('live')
    const btcTick = market.lastTickAtFor(BTC_PANE)
    expect(btcTick).toBeDefined()
    expect(market.lastTickAtFor(ETH_PANE)).toBeUndefined()
    expect(symbolStreamStatus(market.streamState, btcTick, Date.now())).toBe('live')
    expect(symbolStreamStatus(market.streamState, market.lastTickAtFor(ETH_PANE), Date.now())).toBe(
      'stale',
    )
  })

  it("keeps the first symbol's tick time when a second symbol ticks", () => {
    const market = useMarketStore()
    market.connectStream('token')
    const socket = FakeWebSocket.instances[0]
    expect(socket).toBeDefined()
    if (!socket) return

    socket.emitMessage(candle('BTCUSDT'))
    const btcTick = market.lastTickAtFor(BTC_PANE)
    socket.emitMessage(candle('ETHUSDT'))

    expect(market.lastTickAtFor(ETH_PANE)).toBeDefined()
    expect(market.lastTickAtFor(BTC_PANE)).toBe(btcTick)
  })

  it('reports no tick for a non-Bybit pane', () => {
    const market = useMarketStore()
    market.connectStream('token')
    const socket = FakeWebSocket.instances[0]
    expect(socket).toBeDefined()
    if (!socket) return

    socket.emitMessage(candle('BTCUSDT'))

    const stockPane: PaneState = { ...BTC_PANE, source: 'yahoo' }
    expect(market.lastTickAtFor(stockPane)).toBeUndefined()
  })
})
