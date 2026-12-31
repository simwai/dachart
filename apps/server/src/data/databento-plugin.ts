import { err, ok, type Result } from 'super-result'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import { DatabentoAdapter } from './databento-adapter.js'
import type { DatabentoAdapterConfig } from './databento-adapter-config.js'
import type { DatabentoCredentialField } from './databento-credential-field.js'
import { DATABENTO_DATASET } from './databento-instruments.js'
import type { MarketDataAdapter } from './market-data-adapter.js'

// The Databento plugin descriptor, field-for-field the DataSourcePlugin
// contract of the datasource-plugin branch (data-source-plugin.ts
// there). The interface is restated here because that branch has not
// landed on this one's base yet; when it does, this local type is
// deleted, the factory returns the shared interface unchanged, and
// `createDatabentoPlugin(...)` joins the composition root's plugin
// list as one line -- the registration point marked in
// composition-root.ts.
//
// Databento is a bring-your-own-key source with a licensing edge the
// copy must never blur: historical CME data is billed per record on
// the user's own Databento account, and live CME data carries
// exchange licensing on that account too. The platform stores each
// user's key encrypted, serves that user's data to that user, and
// redistributes nothing. v1 is historical candles only; there is no
// live streaming here, and the plugin claims none.
export interface DatabentoPluginDescriptor {
  readonly source: CandleSource
  readonly displayName: string
  readonly serves: 'candles' | 'stocks'
  readonly searchOrder: number
  readonly searchLimit: number
  readonly credential?: {
    readonly fields: readonly DatabentoCredentialField[]
  }
  readonly testConnection?: (
    values: Readonly<Record<string, string>>,
  ) => Promise<Result<string, Error>>
  readonly adapter?: MarketDataAdapter
}

export function createDatabentoPlugin(config: DatabentoAdapterConfig): DatabentoPluginDescriptor {
  return {
    source: 'databento',
    displayName: 'Databento',
    serves: 'candles',
    searchOrder: 30,
    searchLimit: 3,
    credential: {
      fields: [
        {
          key: 'apiKey',
          label: 'Databento API key',
          kind: 'secret',
          options: [],
        },
      ],
    },
    testConnection: (values) => testDatabentoConnection(config, values),
    adapter: new DatabentoAdapter(config),
  }
}

// The connection probe: one metadata read, which Databento does not
// bill, proving the key authenticates and can see the CME Globex
// dataset. Anything beyond that (a first candle fetch) would spend
// the user's own per-record budget just to say hello, so the probe
// stops here; the adapter's first real request is the user's first
// chart.
async function testDatabentoConnection(
  config: DatabentoAdapterConfig,
  values: Readonly<Record<string, string>>,
): Promise<Result<string, Error>> {
  const apiKey = values['apiKey']
  if (apiKey === undefined || apiKey.length === 0) {
    return err(new Error('No Databento API key is stored.'))
  }
  const datasets = await config.client.listDatasets(apiKey)
  if (!datasets.ok) {
    return datasets
  }
  if (!datasets.value.includes(DATABENTO_DATASET)) {
    return err(
      new Error(
        'Databento accepted the key, but this account cannot see the CME Globex dataset (GLBX.MDP3), so no futures data would load.',
      ),
    )
  }
  return ok(
    'Connected: Databento accepted the API key and the CME Globex dataset is available. Historical data is billed per record on your own Databento account.',
  )
}
