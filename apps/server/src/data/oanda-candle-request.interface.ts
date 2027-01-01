// One candle read against the v20 port, in house terms: the upstream
// instrument spelling, the v20 granularity, and either a count of the
// most recent bars or an explicit from/to window in epoch
// milliseconds. The wire file translates this into the endpoint's
// query parameters; nothing above the port names a v20 parameter.
export interface OandaCandleRequest {
  readonly instrument: string
  readonly granularity: string
  readonly count?: number
  readonly fromMs?: number
  readonly toMs?: number
}
