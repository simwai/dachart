import { err, ok, type Result } from 'super-result'

import type { DataSourcePlugin } from './data-source-plugin.interface.js'
import { OandaAdapter } from './oanda-adapter.js'
import type { OandaCredential } from './oanda-credential.interface.js'
import { OandaHttpClient, oandaHost } from './oanda-http-client.js'
import type { OandaPluginOptions } from './oanda-plugin-options.interface.js'
import type { OandaV20Client } from './oanda-v20-client.interface.js'

export { oandaHost }

// The connection probe: one authenticated read of the account list,
// through the same v20 port the adapter uses. It exists so a user can
// prove a token works before any candle path depends on it.
function testOandaConnectionFor(
  client: OandaV20Client,
): (values: Readonly<Record<string, string>>) => Promise<Result<string, Error>> {
  return async (values) => {
    const token = values['token']
    const environment = values['environment'] ?? 'practice'
    if (token === undefined || token.length === 0) {
      return err(new Error('No OANDA token is stored.'))
    }
    const accounts = await client.listAccounts({ token, environment })
    if (!accounts.ok) {
      return accounts
    }
    const count = accounts.value.length
    return ok(
      count === 1
        ? 'Connected: OANDA accepted the token and returned 1 account.'
        : `Connected: OANDA accepted the token and returned ${count} accounts.`,
    )
  }
}

// The OANDA plugin: the first datasource plugin, and the first
// bring-your-own-token source. OANDA's data is licensed per account,
// so there is no shared feed to wire up: each user connects their own
// v20 personal access token (a free practice account is enough), the
// platform stores it encrypted per user, and the adapter resolves the
// requesting user's credential on every call -- a user without one
// gets silence, never another account's data.
//
// The client question is settled (Simon, 2026-12-31, option B): the
// library survey found no OANDA v20 client that passes the house
// adoption rules (the official @oanda/v20 is untyped and unmaintained
// since 2021; the typed community clients are types-only or
// abandoned), so the wire is a thin hand-rolled client behind the
// OandaV20Client port, confined to oanda-http-client.ts. The adapter
// serves the curated instrument catalogue and mid-price candles for
// the granularities v20 has natively; the closed-candle rule (only
// completed bars, verified against the bar's own window) is enforced
// in the adapter, not trusted to the feed.
export function createOandaPlugin(options: OandaPluginOptions = {}): DataSourcePlugin {
  const client = options.client ?? new OandaHttpClient()
  const credentialProvider =
    options.credentialProvider ?? (async (): Promise<OandaCredential | undefined> => undefined)
  return {
    source: 'oanda',
    displayName: 'OANDA',
    serves: 'candles',
    searchOrder: 25,
    searchLimit: 6,
    credential: {
      fields: [
        {
          key: 'environment',
          label: 'Environment',
          kind: 'select',
          options: [
            { id: 'practice', label: 'Practice (free demo account)' },
            { id: 'live', label: 'Live' },
          ],
        },
        {
          key: 'token',
          label: 'Personal access token',
          kind: 'secret',
          options: [],
        },
      ],
    },
    testConnection: testOandaConnectionFor(client),
    adapter: new OandaAdapter({ client, credentialProvider }),
  }
}
