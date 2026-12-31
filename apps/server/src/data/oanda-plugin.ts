import { err, from, ok, type Result } from 'super-result'
import { z } from 'zod'

import type { DataSourcePlugin } from './data-source-plugin.js'

const accountsResponseSchema = z.object({
  accounts: z.array(z.object({ id: z.string() })),
})

// The connection probe: one authenticated read of the account list.
// This is credential validation, not a data client -- it exists so a
// user can prove a token works before any candle path depends on it,
// and it is the only v20 call the platform makes until the client
// decision lands.
async function testOandaConnection(
  values: Readonly<Record<string, string>>,
): Promise<Result<string, Error>> {
  const token = values['token']
  const environment = values['environment'] ?? 'practice'
  if (token === undefined || token.length === 0) {
    return err(new Error('No OANDA token is stored.'))
  }
  const response = await from(() =>
    fetch(`https://${oandaHost(environment)}/v3/accounts`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  )
  if (!response.ok) {
    return err(new Error('OANDA could not be reached. Check the connection and try again.'))
  }
  if (response.value.status === 401 || response.value.status === 403) {
    return err(
      new Error(
        `OANDA rejected the token for the ${environment} environment. Check the token and that it was created for ${environment}, not the other environment.`,
      ),
    )
  }
  if (!response.value.ok) {
    return err(new Error(`OANDA answered with status ${response.value.status}.`))
  }
  const payload = await from(() => response.value.json())
  if (!payload.ok) {
    return err(new Error('OANDA answered with an unreadable response.'))
  }
  const parsed = accountsResponseSchema.safeParse(payload.value)
  if (!parsed.success) {
    return err(new Error('OANDA answered with an unexpected response shape.'))
  }
  const count = parsed.data.accounts.length
  return ok(
    count === 1
      ? 'Connected: OANDA accepted the token and returned 1 account.'
      : `Connected: OANDA accepted the token and returned ${count} accounts.`,
  )
}

// The OANDA plugin: the first datasource plugin, and the first
// bring-your-own-token source. OANDA's data is licensed per account,
// so there is no shared feed to wire up: each user connects their own
// v20 personal access token (a free practice account is enough), and
// the platform stores it encrypted per user.
//
// The plugin is registered WITHOUT an adapter today, on purpose. The
// library survey of 2026-12-31 found no OANDA v20 client that passes
// the house adoption rules (the official @oanda/v20 is untyped and
// unmaintained since 2021; the typed community clients are types-only
// or abandoned), and Simon's ruling is that we do not hand-roll and
// maintain our own v20 API structure without his explicit exception.
// Until he decides, the plugin declares its credential so users can
// connect and test a token, and stays silent in search and candles --
// a registered source that cannot answer must never degrade the
// merged results. The adapter, once approved, is one new file plus
// the `adapter` field below; the candle semantics it must keep
// (completed candles only, timeframe mapping, mid pricing) are house
// rules recorded in the job brief, not upstream behaviour.
export function createOandaPlugin(): DataSourcePlugin {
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
    testConnection: testOandaConnection,
  }
}

export function oandaHost(environment: string): string {
  return environment === 'live' ? 'api-fxtrade.oanda.com' : 'api-fxpractice.oanda.com'
}
