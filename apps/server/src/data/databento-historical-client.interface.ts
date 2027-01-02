import type { Result } from 'super-result'

import type { DatabentoOhlcvBar } from './databento-ohlcv-bar.interface.js'
import type { DatabentoRangeRequest } from './databento-range-request.interface.js'

// The Databento Historical client port: the whole surface the adapter
// needs from Databento, and nothing else. It exists as a port because
// of the library survey of 2026-12-31: Databento publishes official
// clients for Python, C++ and Rust only -- there is no official
// TypeScript client. The one typed community client (databento-lite,
// MIT) was five weeks old with a single release when surveyed, which
// does not pass the house adoption rules for a maintained wrapper, so
// the wire transport lives behind this port in exactly one file
// (databento-http-client.ts). When an official client ships or the
// community one matures, adopting it is replacing that one file; the
// adapter, the plugin and every test here stay untouched.
export interface DatabentoHistoricalClient {
  // The metadata probe the connection test runs on: free of charge on
  // Databento's side, and the cheapest call that proves a key
  // authenticates. Answers the dataset ids the key can see.
  listDatasets(apiKey: string): Promise<Result<readonly string[], Error>>
  fetchOhlcv(
    apiKey: string,
    request: DatabentoRangeRequest,
  ): Promise<Result<readonly DatabentoOhlcvBar[], Error>>
}
