import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import type { DataSourcePlugin } from './data-source-plugin.interface.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'

// The registry is the single enumeration of the datasource plugins:
// consumers ask it what exists instead of carrying their own adapter
// lists, which is what makes a new source one registration instead of
// a wiring change in the candle store, the search service and the
// settings surface at once. Registration order is preserved for
// display; search order comes from each plugin's own declaration.
export class DataSourceRegistry {
  private readonly _plugins: DataSourcePlugin[] = []
  private readonly _bySource = new Map<CandleSource, DataSourcePlugin>()

  register(plugin: DataSourcePlugin): void {
    if (this._bySource.has(plugin.source)) {
      return
    }
    this._plugins.push(plugin)
    this._bySource.set(plugin.source, plugin)
  }

  plugins(): readonly DataSourcePlugin[] {
    return this._plugins
  }

  pluginFor(source: CandleSource): DataSourcePlugin | undefined {
    return this._bySource.get(source)
  }

  adapterFor(source: CandleSource): MarketDataAdapter | undefined {
    return this._bySource.get(source)?.adapter
  }

  // The plugins that can actually serve data today, in search order.
  // Credential-gated plugins without an adapter stay out: a source
  // that cannot answer must not degrade the merged search.
  searchablePlugins(): readonly DataSourcePlugin[] {
    return this._plugins
      .filter((plugin) => plugin.adapter !== undefined)
      .sort((a, b) => a.searchOrder - b.searchOrder)
  }
}
