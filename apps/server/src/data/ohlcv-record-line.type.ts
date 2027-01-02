import { type DatabentoOhlcvBar } from './databento-ohlcv-bar.interface.js'

// The three readings of one JSON line of a get_range answer: a bar;
// 'undefined-price', a record carrying Databento's no-price sentinel,
// which is a legitimate marker and simply not a bar; or 'invalid', a
// line that does not decode at all. The distinction matters because
// the response parser below skips the sentinel but fails on the
// invalid: a silently skipped undecodable record would be a hole in
// the chart that looks like a market gap, while failing keeps a
// decoding problem visible as a decoding problem.
export type OhlcvRecordLine =
  | { readonly kind: 'bar'; readonly bar: DatabentoOhlcvBar }
  | { readonly kind: 'undefined-price' }
  | { readonly kind: 'invalid' }
