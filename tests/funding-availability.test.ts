import { err, ok } from 'super-result'
import { type Context } from 'hono'
import { describe, expect, it } from 'vitest'

import { readFundingRange } from '../apps/server/src/api/request-readers.js'
import { walkFundingPages } from '../apps/server/src/data/funding-walk.js'
import { type FundingRatePoint } from '../packages/shared/src/api-types.js'

const YEAR_MS = 365.25 * 86_400_000

function contextWith(params: Record<string, string>): Context {
  return {
    req: {
      query: (name: string) => params[name],
    },
  } as unknown as Context
}

// Simon's report (2027-01-02): on Bybit futures symbols the tester
// showed "Funding not available" even though Bybit funding is the
// tester's home feed. Mechanism: the endpoint rejected every range
// longer than five years, and the tester asks for exactly its trade
// span — over five years on any full-history Bybit backtest — so
// the request always failed and the tester honestly reported the
// failure as unavailable. These tests pin the widened bound.
describe('readFundingRange span bound (job 10)', () => {
  const since = Date.UTC(2020, 0, 1)

  it('accepts a seven-year span, the full listed history of the oldest Bybit perpetuals', () => {
    const result = readFundingRange(
      contextWith({ sinceMs: String(since), untilMs: String(since + 7 * YEAR_MS) }),
    )
    expect(result.ok).toBe(true)
  })

  it('still rejects a span beyond twelve years', () => {
    const result = readFundingRange(
      contextWith({ sinceMs: String(since), untilMs: String(since + 13 * YEAR_MS) }),
    )
    expect(result.ok).toBe(false)
  })

  it('still rejects an inverted range', () => {
    const result = readFundingRange(
      contextWith({ sinceMs: String(since + YEAR_MS), untilMs: String(since) }),
    )
    expect(result.ok).toBe(false)
  })
})

describe('walkFundingPages (job 10)', () => {
  const point = (timeMs: number): FundingRatePoint => ({ timeMs, rate: 0.0001 })

  it('collects every page in order until the exchange runs dry', async () => {
    const pages = new Map<number, FundingRatePoint[]>([
      [0, [point(0), point(10)]],
      [11, [point(20), point(30)]],
      [31, [point(40)]],
    ])
    const result = await walkFundingPages(
      async (cursor) => ok(pages.get(cursor) ?? []),
      0,
      100,
      2,
      10,
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((entry) => entry.timeMs)).toEqual([0, 10, 20, 30, 40])
    }
  })

  it('stops at the range end without another fetch', async () => {
    let fetches = 0
    const result = await walkFundingPages(
      async () => {
        fetches += 1
        return ok([point(0), point(50)])
      },
      0,
      50,
      2,
      10,
    )
    expect(result.ok).toBe(true)
    expect(fetches).toBe(1)
  })

  it('errors instead of returning a truncated series when the page budget runs out mid-range', async () => {
    // Every page comes back full and the range never ends: the old
    // inline walks returned whatever they had (a silently
    // understated series); the walk must refuse it.
    const result = await walkFundingPages(
      async (cursor) => ok([point(cursor), point(cursor + 10)]),
      0,
      Number.MAX_SAFE_INTEGER - 100,
      2,
      3,
    )
    expect(result.ok).toBe(false)
  })

  it('propagates an upstream failure', async () => {
    const result = await walkFundingPages(
      async () => err(new Error('upstream down')),
      0,
      100,
      2,
      10,
    )
    expect(result.ok).toBe(false)
  })

  it('an empty first page is a clean, empty history', async () => {
    const result = await walkFundingPages(async () => ok([]), 0, 100, 2, 10)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([])
    }
  })
})
