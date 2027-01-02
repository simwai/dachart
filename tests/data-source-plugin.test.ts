import { ok, type Result } from 'super-result'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { CandleSource } from '../packages/shared/src/candle-schemas.js'
import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import {
  credentialHint,
  decryptCredential,
  encryptCredential,
} from '../apps/server/src/data/credential-cipher.js'
import type { DataSourcePlugin } from '../apps/server/src/data/data-source-plugin.interface.js'
import { DataSourceRegistry } from '../apps/server/src/data/data-source-registry.js'
import type { MarketDataAdapter } from '../apps/server/src/data/market-data-adapter.interface.js'
import {
  OANDA_INSTRUMENTS,
  oandaInstrument,
  oandaLabel,
  oandaSymbolId,
} from '../apps/server/src/data/oanda-instruments.js'
import { createOandaPlugin, oandaHost } from '../apps/server/src/data/oanda-plugin.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
import { DataSourceConnectionService } from '../apps/server/src/workspace/data-source-connection-service.js'

class FakeAdapter implements MarketDataAdapter {
  readonly source: CandleSource
  private readonly _hits: readonly SymbolHit[]

  constructor(source: CandleSource, hits: readonly SymbolHit[] = []) {
    this.source = source
    this._hits = hits
  }

  async searchSymbols(): Promise<Result<readonly SymbolHit[], Error>> {
    return ok(this._hits)
  }

  async fetchCandles(): Promise<Result<readonly Candle[], Error>> {
    return ok([])
  }
}

function plugin(source: CandleSource, searchOrder: number, withAdapter: boolean): DataSourcePlugin {
  return {
    source,
    displayName: source,
    serves: 'candles',
    searchOrder,
    searchLimit: 5,
    adapter: withAdapter ? new FakeAdapter(source) : undefined,
  }
}

describe('DataSourceRegistry', () => {
  it('routes lookups by source and keeps adapter-less plugins out of search', () => {
    const registry = new DataSourceRegistry()
    registry.register(plugin('zzzfeed', 30, true))
    registry.register(plugin('oanda', 25, false))
    registry.register(plugin('bybit', 10, true))
    expect(registry.pluginFor('oanda')?.displayName).toBe('oanda')
    expect(registry.adapterFor('oanda')).toBeUndefined()
    expect(registry.adapterFor('bybit')).toBeDefined()
    expect(registry.searchablePlugins().map((entry) => entry.source)).toEqual(['bybit', 'zzzfeed'])
  })

  it('ignores a second registration for the same source', () => {
    const registry = new DataSourceRegistry()
    registry.register(plugin('bybit', 10, true))
    registry.register(plugin('bybit', 99, true))
    expect(registry.plugins()).toHaveLength(1)
    expect(registry.pluginFor('bybit')?.searchOrder).toBe(10)
  })
})

describe('OANDA plugin declaration', () => {
  it('declares the BYOK credential and an adapter that stays silent without a credential', async () => {
    const oanda = createOandaPlugin()
    expect(oanda.source).toBe('oanda')
    expect(oanda.displayName).toBe('OANDA')
    expect(oanda.adapter).toBeDefined()
    // No credential provider in this composition: the adapter must
    // answer search with silence and candles with a refusal, never
    // with data (the option-B adapter behaviour itself is covered in
    // oanda-adapter.test.ts).
    const hits = await oanda.adapter?.searchSymbols('XAU', 6, 42)
    expect(hits?.ok && hits.value).toEqual([])
    const candles = await oanda.adapter?.fetchCandles('XAU/USD', '1h', 10, 42)
    expect(candles?.ok).toBe(false)
    const fields = oanda.credential?.fields ?? []
    const environment = fields.find((field) => field.key === 'environment')
    const token = fields.find((field) => field.key === 'token')
    expect(environment?.kind).toBe('select')
    expect(environment?.options.map((option) => option.id)).toEqual(['practice', 'live'])
    expect(token?.kind).toBe('secret')
    expect(oandaHost('practice')).toBe('api-fxpractice.oanda.com')
    expect(oandaHost('live')).toBe('api-fxtrade.oanda.com')
  })

  it('maps between house symbol ids and v20 instruments', () => {
    expect(OANDA_INSTRUMENTS).toContain('XAU_USD')
    expect(OANDA_INSTRUMENTS).toContain('XAG_USD')
    expect(oandaSymbolId('XAU_USD')).toBe('XAU/USD')
    expect(oandaInstrument('XAU/USD')).toBe('XAU_USD')
    expect(oandaLabel('XAU/USD')).toBe('XAU / USD · OANDA')
    for (const instrument of OANDA_INSTRUMENTS) {
      expect(oandaInstrument(oandaSymbolId(instrument))).toBe(instrument)
    }
  })
})

describe('credential cipher', () => {
  it('round-trips and never contains the plaintext', () => {
    const stored = encryptCredential('my-secret-token-1234', 'app-secret')
    expect(stored).not.toContain('my-secret-token-1234')
    const decrypted = decryptCredential(stored, 'app-secret')
    expect(decrypted.ok && decrypted.value).toBe('my-secret-token-1234')
  })

  it('fails on tampering and on the wrong app secret', () => {
    const stored = encryptCredential('token-abcd', 'app-secret')
    const tampered = `${stored.slice(0, -2)}xx`
    expect(decryptCredential(tampered, 'app-secret').ok).toBe(false)
    expect(decryptCredential(stored, 'other-secret').ok).toBe(false)
    expect(decryptCredential('not-a-credential', 'app-secret').ok).toBe(false)
  })

  it('masks the hint to the last four characters', () => {
    expect(credentialHint('my-secret-token-1234')).toBe('····1234')
  })
})

describe('registry routing in the consumers', () => {
  let db: Database

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
  })

  it('searches a plugin-registered adapter and serves its candles by source', async () => {
    const bybit = new FakeAdapter('bybit')
    const yahoo = new FakeAdapter('yahoo')
    const extra = new FakeAdapter('zzzfeed', [
      { symbolId: 'ZZZ/USD', source: 'zzzfeed', label: 'ZZZ / USD' },
    ])
    const extraPlugin: DataSourcePlugin = {
      source: 'zzzfeed',
      displayName: 'ZZZ Feed',
      serves: 'candles',
      searchOrder: 25,
      searchLimit: 5,
      adapter: extra,
    }
    const search = new SymbolSearchService(bybit, yahoo, [], undefined, [extraPlugin])
    const found = await search.search('ZZZ')
    expect(found.ok).toBe(true)
    if (found.ok) {
      expect(found.value.map((hit) => hit.source)).toContain('zzzfeed')
    }
    const store = new CandleStore(db, bybit, yahoo, [], undefined, [extraPlugin])
    const candles = await store.cryptoHistory('ZZZ/USD', '1h', 10, 'zzzfeed')
    expect(candles.ok).toBe(true)
  })
})

describe('DataSourceConnectionService', () => {
  let userId = 0
  let db: Database
  let service: DataSourceConnectionService

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    // Credentials carry a real FK to user since the 1799280000000
    // repair, so the account must exist before a credential can.
    const now = String(Math.floor(Date.now() / 1000))
    const user = await db.getRepository(UserEntity).save({
      email: 'datasource@example.com',
      passwordHash: 'x',
      createdAt: now,
      updatedAt: now,
    })
    userId = user.id
    const registry = new DataSourceRegistry()
    registry.register(createOandaPlugin())
    registry.register({
      source: 'bybit',
      displayName: 'Bybit',
      serves: 'candles',
      searchOrder: 10,
      searchLimit: 8,
    })
    service = new DataSourceConnectionService(db, registry, 'test-secret')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists the OANDA connection as not connected, with its declared fields', async () => {
    const views = await service.list(userId)
    const oanda = views.find((view) => view.source === 'oanda')
    expect(oanda?.requiresCredential).toBe(true)
    expect(oanda?.connected).toBe(false)
    expect(oanda?.credentialHint).toBeNull()
    expect(oanda?.credentialFields.map((field) => field.key)).toEqual(['environment', 'token'])
  })

  it('rejects saves for unknown sources, credential-less sources and bad values', async () => {
    const unknown = await service.save(userId, 'nosuch', { token: 'x' })
    expect(unknown.ok).toBe(false)
    const bybit = await service.save(userId, 'bybit', { token: 'x' })
    expect(bybit.ok).toBe(false)
    const badEnvironment = await service.save(userId, 'oanda', {
      environment: 'moon',
      token: 'abc',
    })
    expect(badEnvironment.ok).toBe(false)
    const missing = await service.save(userId, 'oanda', { environment: 'practice' })
    expect(missing.ok).toBe(false)
  })

  it('saves encrypted, reports only the masked hint, and stores no plaintext', async () => {
    const saved = await service.save(userId, 'oanda', {
      environment: 'practice',
      token: 'oanda-token-9876',
    })
    expect(saved.ok).toBe(true)
    if (saved.ok) {
      expect(saved.value.connected).toBe(true)
      expect(saved.value.environment).toBe('practice')
      expect(saved.value.credentialHint).toBe('····9876')
      expect(JSON.stringify(saved.value)).not.toContain('oanda-token-9876')
    }
    const rows = await db.query('SELECT secret_ciphertext FROM data_source_credential')
    expect(JSON.stringify(rows)).not.toContain('oanda-token-9876')
  })

  it('tests the stored token against OANDA and reports both outcomes honestly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ accounts: [{ id: '101-001-1-001' }] }),
      })),
    )
    const accepted = await service.testConnection(userId, 'oanda')
    expect(accepted.ok && accepted.value.ok).toBe(true)
    if (accepted.ok) {
      expect(accepted.value.message).toContain('1 account')
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })),
    )
    const rejected = await service.testConnection(userId, 'oanda')
    expect(rejected.ok && rejected.value.ok).toBe(false)
    if (rejected.ok) {
      expect(rejected.value.message).toContain('rejected the token')
    }
  })

  it('disconnects and reports the source as not connected again', async () => {
    const removed = await service.disconnect(userId, 'oanda')
    expect(removed.ok).toBe(true)
    const views = await service.list(userId)
    expect(views.find((view) => view.source === 'oanda')?.connected).toBe(false)
    const test = await service.testConnection(userId, 'oanda')
    expect(test.ok && test.value.ok).toBe(false)
  })
})
