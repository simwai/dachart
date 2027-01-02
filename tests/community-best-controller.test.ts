// Community Best at the HTTP seam: the read endpoint is public
// (guests read without any session — the design's auth:'none',
// spelled 'public' in this codebase's routing table), a missing
// champion is a 404 problem, a malformed key is a 400 problem, and
// the run upload carries the challenge outcome back to the client.

import { createHash } from 'node:crypto'

import { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ParamSetsController } from '../apps/server/src/api/controllers/param-sets-controller.js'
import { problemResponse } from '../apps/server/src/api/http-problem.js'
import { mountRoutes } from '../apps/server/src/api/routing/mount-routes.js'
import { issueAccessToken } from '../apps/server/src/auth/token.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { PublicationEntity } from '../apps/server/src/db/publication-entity.js'
import { ScriptEntity } from '../apps/server/src/db/script-entity.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { problemFromUnknown } from '../apps/server/src/http/errors.js'
import { CommunityBestService } from '../apps/server/src/workspace/community-best-service.js'
import { ParamSetService } from '../apps/server/src/workspace/param-set-service.js'
import { type CommunityBestView } from '../packages/shared/src/community-best-view.interface.js'
import { type ParamSetRunView } from '../packages/shared/src/param-set-run-view.interface.js'

const DAY_MS = 86_400_000
const NOW = Date.now()
const SOURCE = 'strategy("Community Best HTTP")\nplot(close)'
const SCRIPT_KEY = createHash('sha256').update(SOURCE, 'utf8').digest('hex')
const JWT_SECRET = 'community-best-controller-test-secret'

let db: Database
let app: Hono
let userId = 0
let accessToken = ''

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  const communityBestService = new CommunityBestService(db)
  const paramSetService = new ParamSetService(db)
  const now = epochSecondsNow()
  const user = await db.getRepository(UserEntity).save({
    email: 'http@example.com',
    passwordHash: 'x',
    createdAt: now,
    updatedAt: now,
  })
  userId = user.id
  const script = await db.getRepository(ScriptEntity).save({
    userId,
    name: 'Community Best HTTP',
    kind: null,
    source: SOURCE,
    createdAt: now,
    updatedAt: now,
  })
  await db.getRepository(PublicationEntity).save({
    userId,
    scriptId: script.id,
    title: 'Community Best HTTP',
    description: 'Published for the controller tests.',
    kind: null,
    source: SOURCE,
    symbols: 'BTCUSDT',
    licenceNote: 'MIT',
    originalAuthor: null,
    editorsPick: 0,
    hidden: 0,
    views: 0,
    publishedAt: now,
    updatedAt: now,
  })
  accessToken = await issueAccessToken(JWT_SECRET, userId)
  app = new Hono()
  app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
  mountRoutes(
    app,
    {
      deps: { communityBestService, paramSetService, jwtSecret: JWT_SECRET },
      limiters: {},
    } as never,
    [ParamSetsController],
  )
})

afterAll(async () => {
  await db.destroy()
})

describe('POST /api/v1/param-sets/runs community outcome', () => {
  it('crowns the first uploaded run and reports champion', async () => {
    const response = await app.request('/api/v1/param-sets/runs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        runKey: 'http@1',
        scriptKey: SCRIPT_KEY,
        scriptTitle: 'Community Best HTTP',
        runType: 'optimisation',
        symbol: 'BYBIT:BTCUSDT',
        timeframe: '1h',
        scoreKind: 'stern',
        score: 10,
        closedTrades: 50,
        inputs: { len: 14 },
        runAtMs: NOW,
        exchange: 'bybit',
        symbolId: 'BTCUSDT',
        windowFirstBarMs: NOW - 200 * DAY_MS,
        windowLastBarMs: NOW - DAY_MS,
        barCount: 1000,
      }),
    })
    expect(response.status).toBe(201)
    const body = (await response.json()) as ParamSetRunView
    expect(body.communityOutcome).toBe('champion')
  })

  it('reports none for a re-uploaded run', async () => {
    const response = await app.request('/api/v1/param-sets/runs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        runKey: 'http@1',
        scriptKey: SCRIPT_KEY,
        scriptTitle: 'Community Best HTTP',
        runType: 'optimisation',
        symbol: 'BYBIT:BTCUSDT',
        timeframe: '1h',
        scoreKind: 'stern',
        score: 10,
        closedTrades: 50,
        inputs: { len: 14 },
        runAtMs: NOW,
        exchange: 'bybit',
        symbolId: 'BTCUSDT',
        windowFirstBarMs: NOW - 200 * DAY_MS,
        windowLastBarMs: NOW - DAY_MS,
        barCount: 1000,
      }),
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as ParamSetRunView
    expect(body.communityOutcome).toBe('none')
  })
})

describe('GET /api/v1/param-sets/community-best', () => {
  it('serves the champion to a guest (no session at all)', async () => {
    const response = await app.request(
      `/api/v1/param-sets/community-best?scriptKey=${SCRIPT_KEY}&exchange=bybit&symbolId=BTCUSDT&timeframe=1h`,
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as CommunityBestView
    expect(body.scriptKey).toBe(SCRIPT_KEY)
    expect(body.score).toBe(10)
    expect(body.inputs).toEqual({ len: 14 })
    expect(body.challengeCount).toBe(0)
  })

  it('answers 404 for a key nobody holds', async () => {
    const response = await app.request(
      `/api/v1/param-sets/community-best?scriptKey=${SCRIPT_KEY}&exchange=bybit&symbolId=NOPEUSDT&timeframe=1h`,
    )
    expect(response.status).toBe(404)
  })

  it('answers 400 when a key field is missing', async () => {
    const response = await app.request(
      `/api/v1/param-sets/community-best?scriptKey=${SCRIPT_KEY}&exchange=bybit&timeframe=1h`,
    )
    expect(response.status).toBe(400)
  })
})
