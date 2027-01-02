// Share links and script grants, exercised at the service layer over
// an in-memory database. The security contract under test: a resolved
// share never carries script source, a snapshot must describe the
// layout it is published under, revocation is immediate, and grants
// separate usage from source access.

import { beforeAll, describe, expect, it } from 'vitest'

import type { LayoutState } from '../packages/shared/src/layout-state.interface.js'
import {
  resolveShareBaseUrl,
  type PublishShareSnapshotRequest,
} from '../packages/shared/src/share.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'

const SOURCE = '//@version=5\nindicator("Secret Sauce")\nsecretLength = 42\nplot(close)\n'

const LAYOUT_STATE: LayoutState = {
  panes: [
    {
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
      chartType: 'candles',
      studies: [{ name: 'Secret Sauce', source: SOURCE, id: 'study-1' }],
    },
  ],
}

function snapshotFor(symbolId = 'BTCUSDT'): PublishShareSnapshotRequest {
  return {
    panes: [
      {
        symbolId,
        source: 'bybit',
        timeframe: '4h',
        chartType: 'candles',
        studies: [
          {
            instanceId: 'study-1',
            name: 'Secret Sauce',
            inputs: [{ id: 'in_0', title: 'Length', type: 'integer', currentValue: 42 }],
            series: [
              {
                id: 'plot_0',
                title: 'Close',
                type: 'line',
                pane: 'main',
                data: [{ value: 100 }, { value: 101 }],
              },
            ],
            fills: [],
            drawings: [],
            tables: [],
            trades: [],
            candles: [
              { time: 1_700_000_000_000, open: 1, high: 2, low: 1, close: 2, volume: 3 },
              { time: 1_700_014_400_000, open: 2, high: 3, low: 2, close: 3, volume: 4 },
            ],
          },
        ],
      },
    ],
  }
}

let db: Database
let shares: ShareService
let grants: ScriptGrantService
let ownerId = 0
let otherId = 0
let layoutId = 0
let scriptId = 0

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({
      email: 'owner@example.com',
      passwordHash: 'x',
      createdAt: now,
      updatedAt: now,
    }),
    users.create({
      email: 'other@example.com',
      passwordHash: 'x',
      createdAt: now,
      updatedAt: now,
    }),
  ])
  ownerId = inserted[0]?.id ?? 0
  otherId = inserted[1]?.id ?? 0

  const layouts = new LayoutService(db)
  shares = new ShareService(db, layouts)
  grants = new ScriptGrantService(db)
  const created = await layouts.create(ownerId, 'Shared Layout', LAYOUT_STATE)
  if (!created.ok) {
    throw new Error('layout setup failed')
  }
  layoutId = created.value.id

  const scripts = new ScriptService(db)
  const script = await scripts.create(ownerId, 'Secret Sauce', SOURCE)
  if (!script.ok) {
    throw new Error('script setup failed')
  }
  scriptId = script.value.id
})

describe('share links', () => {
  it('resolves an unpublished layout with study names and no source', async () => {
    const created = await shares.create(ownerId, layoutId)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const resolved = await shares.resolve(created.value.token)
    expect(resolved?.layoutName).toBe('Shared Layout')
    expect(resolved?.panes[0]?.studies[0]?.name).toBe('Secret Sauce')
    expect(resolved?.panes[0]?.studies[0]?.series).toEqual([])
    expect(JSON.stringify(resolved)).not.toContain('secretLength')
    expect(JSON.stringify(resolved)).not.toContain('plot(close)')
  })

  it('serves published outputs and still no source', async () => {
    const created = await shares.create(ownerId, layoutId)
    if (!created.ok) {
      throw new Error('share setup failed')
    }
    const published = await shares.publish(ownerId, layoutId, snapshotFor())
    expect(published.ok).toBe(true)
    const resolved = await shares.resolve(created.value.token)
    expect(resolved?.panes[0]?.studies[0]?.series).toHaveLength(1)
    expect(resolved?.panes[0]?.studies[0]?.candles).toHaveLength(2)
    expect(JSON.stringify(resolved)).not.toContain('secretLength')
    expect(JSON.stringify(resolved)).not.toContain('plot(close)')
  })

  it('rejects a snapshot that does not describe the layout', async () => {
    const wrongSymbol = await shares.publish(ownerId, layoutId, snapshotFor('ETHUSDT'))
    expect(wrongSymbol.ok).toBe(false)
    const foreign = snapshotFor()
    const pane = foreign.panes[0]
    if (pane) {
      pane.studies = pane.studies.map((study) => ({ ...study, instanceId: 'not-a-study' }))
    }
    const wrongStudy = await shares.publish(ownerId, layoutId, foreign)
    expect(wrongStudy.ok).toBe(false)
  })

  it('keeps other accounts out of share management', async () => {
    const created = await shares.create(otherId, layoutId)
    expect(created.ok).toBe(false)
    const listed = await shares.list(otherId, layoutId)
    expect(listed.ok).toBe(false)
    const published = await shares.publish(otherId, layoutId, snapshotFor())
    expect(published.ok).toBe(false)
  })

  it('revocation kills the link immediately', async () => {
    const created = await shares.create(ownerId, layoutId)
    if (!created.ok) {
      throw new Error('share setup failed')
    }
    const before = await shares.resolve(created.value.token)
    expect(before).toBeDefined()
    const revoked = await shares.revoke(ownerId, layoutId, created.value.record.id)
    expect(revoked.ok).toBe(true)
    expect(await shares.resolve(created.value.token)).toBeUndefined()
    expect(await shares.resolvePanes(created.value.token)).toBeUndefined()
  })

  it('answers unknown tokens with nothing', async () => {
    expect(await shares.resolve('dcs_doesnotexistdoesnotexist')).toBeUndefined()
    expect(await shares.resolve('not-a-token')).toBeUndefined()
  })
})

describe('script grants', () => {
  it('separates usage from source and honours revocation', async () => {
    expect(await grants.accessLevel(scriptId, ownerId)).toBe('source')
    expect(await grants.accessLevel(scriptId, otherId)).toBe('none')

    const usage = await grants.grant(ownerId, scriptId, 'other@example.com', 'usage')
    expect(usage.ok).toBe(true)
    expect(await grants.accessLevel(scriptId, otherId)).toBe('usage')

    const raised = await grants.grant(ownerId, scriptId, 'other@example.com', 'source')
    expect(raised.ok).toBe(true)
    expect(await grants.accessLevel(scriptId, otherId)).toBe('source')

    if (raised.ok) {
      const revoked = await grants.revoke(ownerId, scriptId, Number(raised.value.id))
      expect(revoked.ok).toBe(true)
    }
    expect(await grants.accessLevel(scriptId, otherId)).toBe('none')
  })

  it('rejects grants to unknown accounts and to the owner', async () => {
    const unknown = await grants.grant(ownerId, scriptId, 'ghost@example.com', 'usage')
    expect(unknown.ok).toBe(false)
    const self = await grants.grant(ownerId, scriptId, 'owner@example.com', 'usage')
    expect(self.ok).toBe(false)
    const foreign = await grants.grant(otherId, scriptId, 'owner@example.com', 'usage')
    expect(foreign.ok).toBe(false)
  })
})

describe('deletion with share data attached', () => {
  it('deletes a shared layout and a granted script', async () => {
    const layouts = new LayoutService(db)
    const created = await layouts.create(ownerId, 'Disposable', LAYOUT_STATE)
    if (!created.ok) {
      throw new Error('layout setup failed')
    }
    const disposableId = created.value.id
    const share = await shares.create(ownerId, disposableId)
    expect(share.ok).toBe(true)
    await shares.publish(ownerId, disposableId, snapshotFor())
    const removedLayout = await layouts.remove(ownerId, disposableId)
    expect(removedLayout.ok).toBe(true)
    if (share.ok) {
      expect(await shares.resolve(share.value.token)).toBeUndefined()
    }

    const scripts = new ScriptService(db)
    const script = await scripts.create(ownerId, 'Disposable Script', SOURCE)
    if (!script.ok) {
      throw new Error('script setup failed')
    }
    const granted = await grants.grant(ownerId, script.value.id, 'other@example.com', 'usage')
    expect(granted.ok).toBe(true)
    const removedScript = await scripts.remove(ownerId, script.value.id)
    expect(removedScript.ok).toBe(true)
    expect(await grants.accessLevel(script.value.id, otherId)).toBe('none')
  })
})

describe('share base url', () => {
  it('prefers the configured public base and trims trailing slashes', () => {
    expect(
      resolveShareBaseUrl({
        publicBaseUrl: 'https://dachart.investomatico.com/',
        origin: 'http://localhost:5173',
      }),
    ).toBe('https://dachart.investomatico.com')
  })

  it('falls back to the request origin, then to forwarded host', () => {
    expect(resolveShareBaseUrl({ origin: 'https://abc.pinggy.link/' })).toBe(
      'https://abc.pinggy.link',
    )
    expect(resolveShareBaseUrl({ forwardedProto: 'https', host: 'dachart.example.com' })).toBe(
      'https://dachart.example.com',
    )
    expect(resolveShareBaseUrl({})).toBeUndefined()
  })
})
