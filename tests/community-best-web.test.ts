// Community Best, client side (Scheibe 3): the run upload fills
// the community contract fields from the record and the market
// mapping, a walk-forward run sends its stitched OOS score, the
// champion rescore rides along only when a champion existed and
// its re-evaluation succeeded — and never endangers the upload —
// the public read path loads champions for guests too, a miss is
// a silent fallback, and a champion becomes an applied set whose
// origin the label and the modified hint understand.

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type CommunityBestView } from '../packages/shared/src/community-best-view.interface.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'
import { withChampionRescore } from '../apps/web/src/pine/community-best-upload.js'
import {
  appliedFromCommunityBest,
  paramRunFromRecord,
  paramSetDeviations,
} from '../apps/web/src/pine/param-set-history.js'
import { type PineInputView } from '../packages/shared/src/pine-input-view.interface.js'
import { useAuthStore } from '../apps/web/src/stores/auth-store.js'
import { useParamSetsStore } from '../apps/web/src/stores/param-sets-store.js'

const SCRIPT_KEY = 'a'.repeat(64)

function fixtureRecord(overrides: Record<string, unknown> = {}): WfoRunRecord {
  return {
    configHash: 'cfg',
    createdAtMs: 1_767_225_600_000,
    strategyTitle: 'QQE Strategy',
    scriptSourceHash: SCRIPT_KEY,
    symbol: 'BTCUSDT',
    timeframe: '60',
    dataSource: 'bybit',
    dataStartMs: 1_700_000_000_000,
    dataEndMs: 1_767_225_600_000,
    barCount: 4_000,
    coverage: 'complete',
    foldsTotal: 1,
    config: { score: 'stern', validation: 'single-window', search: 'bayesian' },
    baseInputs: { rsiLen: 14, qqeFactor: 5 },
    stitched: {
      netProfit: 120,
      netProfitPct: 12.5,
      grossProfit: 300,
      grossLoss: 180,
      profitFactor: 1.6,
      closedTrades: 61,
      winRatePct: 55,
      maxDrawdown: 40,
      maxDrawdownPct: 4.5,
      stern: 33.3,
      calmar: 2.1,
    },
    folds: [
      {
        index: 0,
        winnerInputs: { rsiLen: 21, qqeFactor: 4.2 },
        winnerVaried: { rsiLen: 21 },
        trainScore: 42.3,
        trials: [
          {
            varied: { rsiLen: 21 },
            score: 42.3,
            metrics: {
              netProfit: 200,
              netProfitPct: 20.5,
              grossProfit: 320,
              grossLoss: 120,
              profitFactor: 2.6,
              closedTrades: 57,
              winRatePct: 60,
              maxDrawdown: 25,
              maxDrawdownPct: 2.5,
              stern: 42.3,
              calmar: 3.1,
            },
          },
        ],
      },
    ],
    ...overrides,
  } as unknown as WfoRunRecord
}

describe('paramRunFromRecord community fields', () => {
  it('fills the market, window and winner metrics from the record', () => {
    const request = paramRunFromRecord(fixtureRecord())
    expect(request?.exchange).toBe('bybit')
    expect(request?.symbolId).toBe('BTCUSDT')
    // The stored symbol string itself stays exactly as before.
    expect(request?.symbol).toBe('BTCUSDT')
    expect(request?.windowFirstBarMs).toBe(1_700_000_000_000)
    expect(request?.windowLastBarMs).toBe(1_767_225_600_000)
    expect(request?.barCount).toBe(4_000)
    // The winner trial's own metrics win over the stitched ones.
    expect(request?.netProfitPct).toBe(20.5)
    expect(request?.maxDrawdownPct).toBe(2.5)
    // A single-window run has no out-of-sample score to send.
    expect(request?.oosScore).toBeUndefined()
    expect(request?.championRescore).toBeUndefined()
  })

  it('prefers the caller’s market mapping over the record’s source', () => {
    const request = paramRunFromRecord(fixtureRecord({ dataSource: '' }), {
      exchange: 'kraken',
      symbolId: 'XBTUSD',
    })
    expect(request?.exchange).toBe('kraken')
    expect(request?.symbolId).toBe('XBTUSD')
  })

  it('omits the exchange when neither mapping nor record names one', () => {
    const request = paramRunFromRecord(fixtureRecord({ dataSource: '' }))
    expect(request?.exchange).toBeUndefined()
    expect(request?.symbolId).toBe('BTCUSDT')
  })

  it('sends the stitched OOS window STERN for a walk-forward run and keeps the fold score', () => {
    const record = fixtureRecord({
      config: { score: 'stern', validation: 'walk-forward', search: 'bayesian' },
      folds: [
        {
          index: 0,
          winnerInputs: { rsiLen: 10 },
          winnerVaried: { rsiLen: 10 },
          trainScore: 5,
          trials: undefined,
        },
        {
          index: 1,
          winnerInputs: { rsiLen: 34 },
          winnerVaried: { rsiLen: 34 },
          trainScore: 12.5,
          trials: undefined,
        },
      ],
    })
    const request = paramRunFromRecord(record)
    expect(request?.runType).toBe('walk-forward')
    // score stays the final fold's train score (the personal
    // history's stand); oosScore is the stitched OOS window STERN.
    expect(request?.score).toBe(12.5)
    expect(request?.oosScore).toBe(33.3)
    // No retained winner trial: the stitched metrics stand in.
    expect(request?.netProfitPct).toBe(12.5)
    expect(request?.maxDrawdownPct).toBe(4.5)
  })
})

const CHAMPION: CommunityBestView = {
  scriptKey: SCRIPT_KEY,
  exchange: 'bybit',
  symbolId: 'BTCUSDT',
  timeframe: '1h',
  inputs: { rsiLen: 18, qqeFactor: 3.9 },
  scoreKind: 'stern',
  score: 51.2,
  oosScore: null,
  netProfitPct: 25.1,
  maxDrawdownPct: 3.2,
  closedTrades: 84,
  windowFirstBarMs: 1_699_000_000_000,
  windowLastBarMs: 1_767_000_000_000,
  barCount: 3_900,
  runType: 'optimisation',
  contributorCount: 2,
  challengeCount: 5,
  runAtMs: 1_767_100_000_000,
}

describe('withChampionRescore', () => {
  it('carries the rescore when a champion existed and evaluated cleanly', async () => {
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    const seenKeys: unknown[] = []
    const enriched = await withChampionRescore(request, {
      fetchChampion: async (key) => {
        seenKeys.push(key)
        return CHAMPION
      },
      evaluate: async (inputs) => {
        expect(inputs).toEqual(CHAMPION.inputs)
        return 47.9
      },
    })
    expect(seenKeys).toEqual([
      { scriptKey: SCRIPT_KEY, exchange: 'bybit', symbolId: 'BTCUSDT', timeframe: '1h' },
    ])
    expect(enriched.championRescore).toBe(47.9)
    expect(enriched.runKey).toBe(request.runKey)
  })

  it('uploads unchanged when there is no champion', async () => {
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    const enriched = await withChampionRescore(request, {
      fetchChampion: async () => undefined,
      evaluate: async () => 1,
    })
    expect(enriched).toBe(request)
  })

  it('uploads unchanged when the champion fetch fails', async () => {
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    const enriched = await withChampionRescore(request, {
      fetchChampion: async () => {
        throw new Error('network down')
      },
      evaluate: async () => 1,
    })
    expect(enriched.championRescore).toBeUndefined()
    expect(enriched.runKey).toBe(request.runKey)
  })

  it('uploads unchanged when the champion evaluation fails', async () => {
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    const enriched = await withChampionRescore(request, {
      fetchChampion: async () => CHAMPION,
      evaluate: async () => {
        throw new Error('engine failed')
      },
    })
    expect(enriched.championRescore).toBeUndefined()
  })

  it('never asks for a champion when the request carries no market key', async () => {
    const request = paramRunFromRecord(fixtureRecord({ dataSource: '' }))
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    let asked = false
    const enriched = await withChampionRescore(request, {
      fetchChampion: async () => {
        asked = true
        return CHAMPION
      },
      evaluate: async () => 1,
    })
    expect(asked).toBe(false)
    expect(enriched.championRescore).toBeUndefined()
  })
})

describe('appliedFromCommunityBest', () => {
  it('builds a community stand carrying the label facts', () => {
    const applied = appliedFromCommunityBest(CHAMPION)
    expect(applied.kind).toBe('community')
    expect(applied.symbol).toBe('BTCUSDT')
    expect(applied.timeframe).toBe('1h')
    expect(applied.scoreKind).toBe('stern')
    expect(applied.score).toBe(51.2)
    expect(applied.closedTrades).toBe(84)
    expect(applied.windowLastBarMs).toBe(1_767_000_000_000)
    expect(applied.runAtMs).toBe(1_767_100_000_000)
    expect(applied.inputs).toEqual(CHAMPION.inputs)
  })

  it('feeds the modified hint like any other applied set', () => {
    const applied = appliedFromCommunityBest(CHAMPION)
    const declared = [
      { id: 'rsiLen', title: 'RSI', type: 'int', currentValue: 18, defval: 14 },
      { id: 'qqeFactor', title: 'QQE', type: 'float', currentValue: 3.9, defval: 5 },
    ] as unknown as readonly PineInputView[]
    expect(paramSetDeviations(applied.inputs, { rsiLen: 18, qqeFactor: 3.9 }, declared)).toEqual([])
    expect(paramSetDeviations(applied.inputs, { rsiLen: 19, qqeFactor: 3.9 }, declared)).toEqual([
      'rsiLen',
    ])
  })
})

// ── Store read path and upload, over a stubbed fetch ─────────────

interface SeenRequest {
  readonly url: string
  readonly method: string
  readonly body: unknown
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function stubApi(handler: (request: SeenRequest) => Response): SeenRequest[] {
  const seen: SeenRequest[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const request: SeenRequest = {
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    }
    seen.push(request)
    return handler(request)
  })
  return seen
}

const KEY = { scriptKey: SCRIPT_KEY, exchange: 'bybit', symbolId: 'BTCUSDT', timeframe: '1h' }

describe('param-sets store community best', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads a champion for a guest (no login) and caches the hit', async () => {
    const seen = stubApi((request) =>
      request.url.includes('/param-sets/community-best')
        ? jsonResponse(200, CHAMPION)
        : jsonResponse(404, { title: 'not found' }),
    )
    const store = useParamSetsStore()
    const auth = useAuthStore()
    expect(auth.isAuthenticated).toBe(false)
    const champion = await store.loadCommunityBest(KEY)
    expect(champion?.score).toBe(51.2)
    expect(store.communityBestFor(KEY)?.closedTrades).toBe(84)
    // The public read carries no authorization and asks once.
    const again = await store.loadCommunityBest(KEY)
    expect(again?.score).toBe(51.2)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.url).toContain('exchange=bybit')
    expect(seen[0]?.url).toContain('symbolId=BTCUSDT')
  })

  it('reads a 404 as no champion: undefined, no throw, cached miss', async () => {
    const seen = stubApi(() => jsonResponse(404, { title: 'not found', detail: 'no champion' }))
    const store = useParamSetsStore()
    await expect(store.loadCommunityBest(KEY)).resolves.toBeUndefined()
    expect(store.communityBestFor(KEY)).toBeUndefined()
    await expect(store.loadCommunityBest(KEY)).resolves.toBeUndefined()
    expect(seen).toHaveLength(1)
  })

  it('reads a failed request as no champion too', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    const store = useParamSetsStore()
    await expect(store.loadCommunityBest(KEY)).resolves.toBeUndefined()
  })

  it('uploads the community payload and resolves the champion outcome', async () => {
    const seen = stubApi((request) => {
      if (request.url.includes('/auth/login')) {
        return jsonResponse(200, {
          accessToken: 'token-1',
          tokenType: 'Bearer',
          expiresIn: 900,
          user: {
            id: '7',
            email: 'a@example.com',
            isAdmin: false,
            communityBestOptOut: false,
          },
        })
      }
      if (request.url.includes('/param-sets/runs')) {
        return jsonResponse(200, {
          id: 'run-1',
          scriptKey: SCRIPT_KEY,
          scriptTitle: 'QQE Strategy',
          runType: 'optimisation',
          symbol: 'BTCUSDT',
          timeframe: '1h',
          scoreKind: 'stern',
          score: 42.3,
          closedTrades: 57,
          inputs: { rsiLen: 21, qqeFactor: 4.2 },
          runAtMs: 1_767_225_600_000,
          communityOutcome: 'champion',
        })
      }
      return jsonResponse(404, { title: 'not found' })
    })
    const auth = useAuthStore()
    await expect(auth.login('a@example.com', 'secret')).resolves.toBe(true)
    const store = useParamSetsStore()
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    const view = await store.recordRun({ ...request, championRescore: 47.9 })
    expect(view?.communityOutcome).toBe('champion')
    const upload = seen.find((entry) => entry.url.includes('/param-sets/runs'))
    expect(upload?.method).toBe('POST')
    expect(upload?.body).toMatchObject({
      exchange: 'bybit',
      symbolId: 'BTCUSDT',
      windowFirstBarMs: 1_700_000_000_000,
      windowLastBarMs: 1_767_225_600_000,
      barCount: 4_000,
      netProfitPct: 20.5,
      maxDrawdownPct: 2.5,
      championRescore: 47.9,
    })
  })

  it('uploads nothing as a guest', async () => {
    const seen = stubApi(() => jsonResponse(200, {}))
    const store = useParamSetsStore()
    const request = paramRunFromRecord(fixtureRecord())
    if (request === undefined) {
      throw new Error('fixture must produce a request')
    }
    await expect(store.recordRun(request)).resolves.toBeUndefined()
    expect(seen).toHaveLength(0)
  })
})
