// Host-data plumbing for Pine runs: everything that turns the
// engine's "the host never supplied this" signals into fetches, and
// fetched candles into supply the engine accepts. The pure half lives
// here (parsing, mapping, filtering, static guards) so the web store,
// the paper evaluator and the alert evaluator all read the same
// signals the same way; the fetching halves live with each surface's
// data layer.
import type { PineCandle, PineErrorView } from "./pine.js"

/** One unsupplied security request, read back out of a run's warnings. */
export interface MissingSecurityRequest {
  readonly symbol: string
  readonly timeframe: string
}

// The engine's own wording for an unsupplied security (Session
// .runHistoryOnce assembles it); the two-pass hosts parse exactly
// this line, and a wording change upstream turns the parse empty —
// the run then keeps its warnings and simply stays unsupplied, which
// the parity harness pins against the installed engine.
const MISSING_SECURITY_PATTERN =
  /^no data was supplied for (.+) at timeframe (.+?): what the script requested/

export function parseMissingSecurities(
  warnings: readonly string[],
): readonly MissingSecurityRequest[] {
  const seen = new Set<string>()
  const requests: MissingSecurityRequest[] = []
  for (const warning of warnings) {
    const match = MISSING_SECURITY_PATTERN.exec(warning)
    if (match === null) {
      continue
    }
    const symbol = match[1] ?? ""
    const timeframe = match[2] ?? ""
    const key = `${symbol}@${timeframe}`
    if (symbol === "" || timeframe === "" || seen.has(key)) {
      continue
    }
    seen.add(key)
    requests.push({ symbol, timeframe })
  }
  return requests
}

/**
 * The app symbol id behind a script's symbol spelling: TradingView
 * spellings carry an exchange prefix ("NASDAQ:AAPL",
 * "BINANCE:BTCUSDT") that the app's data layer does not use.
 */
export function appSymbolForRequest(symbol: string): string {
  const colon = symbol.indexOf(":")
  return colon >= 0 ? symbol.slice(colon + 1) : symbol
}

/**
 * The app timeframe behind a Pine timeframe spelling — the inverse
 * of `toPineTimeframe`, extended to the spellings scripts actually
 * write ("1D", "1W"). Spellings outside the app ladder (seconds,
 * "45", yearly) return undefined: the data layer cannot serve them
 * and the request stays unsupplied, warning intact.
 */
export function appTimeframeForPine(pineTimeframe: string): string | undefined {
  switch (pineTimeframe) {
    case "D":
    case "1D":
      return "1d"
    case "W":
    case "1W":
      return "1w"
    case "M":
    case "1M":
      return "1M"
    default:
      break
  }
  if (!/^\d+$/.test(pineTimeframe)) {
    return undefined
  }
  const minutes = Number(pineTimeframe)
  if (minutes < 60) {
    return [1, 3, 5, 15, 30].includes(minutes) ? `${minutes}m` : undefined
  }
  if (minutes % 60 !== 0) {
    return undefined
  }
  const hours = minutes / 60
  return [1, 2, 3, 4, 6, 12].includes(hours) ? `${hours}h` : undefined
}

/**
 * The closed-candle rule for supplied series, stated against the
 * run's own horizon: a supplied bar counts only once its period has
 * ended by the end of the chart's last bar. The engine additionally
 * gates every supplied bar behind its period end relative to each
 * chart bar, so this filter is the volume bound and the explicit
 * contract, not the only thing standing between a script and a
 * forming bar.
 */
export function completedBarsOnly(
  candles: readonly PineCandle[],
  stepMs: number,
  horizonEndMs: number,
): readonly PineCandle[] {
  return candles.filter((candle) => candle.time + stepMs <= horizonEndMs)
}

/** Bars of lookback a supplied series carries beyond the chart's own span. */
export const HOST_SERIES_LOOKBACK_BARS = 250
export const HOST_SERIES_MIN_BARS = 100
export const HOST_SERIES_MAX_BARS = 2000

/** How many bars of a requested timeframe a host fetches for one run. */
export function hostSeriesLimit(chartSpanMs: number, stepMs: number): number {
  const covering = Math.ceil(Math.max(chartSpanMs, 0) / stepMs) + HOST_SERIES_LOOKBACK_BARS
  return Math.min(HOST_SERIES_MAX_BARS, Math.max(HOST_SERIES_MIN_BARS, covering))
}

// ---------------------------------------------------------------------
// The request-data limitation. `request.financial` and its siblings
// (dividends, splits, earnings, economic, seed, quandl) resolve only
// from samples a host pushes into the engine's Context, and the
// Session API DaChart runs on exposes no channel for them — its
// contexts are created privately, and the call already throws inside
// compile()'s dry run, before any host hook could run. The engine's
// raw message tells the user to call an API the app cannot call, so
// the runner rewrites it into the named limitation below instead of
// presenting an instruction nobody can follow.
// ---------------------------------------------------------------------

export const REQUEST_DATA_LIMITATION =
  "DaChart does not serve fundamental request data yet (pine parity Gap 1, non-price data)"

const REQUEST_DATA_PATTERN =
  /^request\.([a-z_]+): no data was supplied for '([^']+)'/

export function requestDataLimitation(error: PineErrorView): PineErrorView | undefined {
  const match = REQUEST_DATA_PATTERN.exec(error.message)
  if (match === null) {
    return undefined
  }
  return {
    ...error,
    message:
      `${REQUEST_DATA_LIMITATION}: request.${match[1]}('${match[2]}') cannot be answered. ` +
      "Scripts using request.financial, request.dividends, request.splits, request.earnings, " +
      "request.economic, request.seed or request.quandl fail here until the engine offers a " +
      "host supply channel for them; request.security and request.currency_rate are served.",
  }
}

/** Rewrite every request-data engine error in a list into the named limitation. */
export function withRequestDataLimitations(
  errors: readonly PineErrorView[],
): readonly PineErrorView[] {
  return errors.map((error) => requestDataLimitation(error) ?? error)
}

// ---------------------------------------------------------------------
// The max_bars_back floor (pine parity Gap 3). The engine's
// max_bars_back() is an empty stub and its series buffers never trim,
// so a read past a declared buffer returns values TradingView refuses
// with RE10143. Full enforcement needs engine surgery (decision D2,
// staged); the floor this guard provides is the static, no-false-
// positive subset: a CONSTANT offset read past a buffer the script
// itself declared — via max_bars_back(series, N) or the declaration
// parameter — is refused before the run, in RE10143's name. Dynamic
// offsets and undeclared buffers stay the engine's (documented) gap.
// ---------------------------------------------------------------------

const MAX_BARS_BACK_CALL = /max_bars_back\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*,\s*(\d+)\s*\)/g
const MAX_BARS_BACK_PARAM = /max_bars_back\s*=\s*(\d+)/
const CONSTANT_OFFSET_READ = /([A-Za-z_][A-Za-z0-9_.]*)\[\s*(\d+)\s*\]/g

/**
 * Blank out comments and string literals, preserving offsets and line
 * breaks, so the guard's patterns cannot fire on text that is not
 * code. Pine strings never span lines, so a per-line scan is exact.
 */
function codeOnly(source: string): string {
  return source
    .split("\n")
    .map((line) => {
      let out = ""
      let quote: string | undefined
      for (let i = 0; i < line.length; i += 1) {
        const char = line[i] ?? ""
        if (quote !== undefined) {
          if (char === "\\") {
            out += "  "
            i += 1
            continue
          }
          if (char === quote) {
            quote = undefined
          }
          out += " "
          continue
        }
        if (char === '"' || char === "'") {
          quote = char
          out += " "
          continue
        }
        if (char === "/" && line[i + 1] === "/") {
          break
        }
        out += char
      }
      return out
    })
    .join("\n")
}

export interface MaxBarsBackViolation {
  readonly series: string
  readonly offset: number
  readonly buffer: number
  /** 1-based source line of the offending read. */
  readonly line: number
}

/** The first constant-offset read past a declared buffer, if any. */
export function maxBarsBackViolation(source: string): MaxBarsBackViolation | undefined {
  const code = codeOnly(source)
  const declared = new Map<string, number>()
  for (const match of code.matchAll(MAX_BARS_BACK_CALL)) {
    const series = match[1] ?? ""
    const size = Number(match[2])
    const previous = declared.get(series)
    if (previous === undefined || size < previous) {
      declared.set(series, size)
    }
  }
  const paramMatch = MAX_BARS_BACK_PARAM.exec(code)
  const defaultBuffer = paramMatch === null ? undefined : Number(paramMatch[1])
  if (declared.size === 0 && defaultBuffer === undefined) {
    return undefined
  }
  const lines = code.split("\n")
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ""
    for (const match of line.matchAll(CONSTANT_OFFSET_READ)) {
      const series = match[1] ?? ""
      const offset = Number(match[2])
      const buffer = declared.get(series) ?? defaultBuffer
      if (buffer !== undefined && offset > buffer) {
        return { series, offset, buffer, line: index + 1 }
      }
    }
  }
  return undefined
}

/** The RE10143-shaped error view the runner refuses a violating run with. */
export function maxBarsBackError(violation: MaxBarsBackViolation): PineErrorView {
  return {
    phase: "runtime",
    severity: "error",
    line: violation.line,
    message:
      `RE10143: the series '${violation.series}' is read ${violation.offset} bars back, ` +
      `past the buffer of ${violation.buffer} bars the script declares for it — ` +
      "TradingView refuses this read; DaChart's engine would silently return values " +
      "from an untrimmed buffer (pine parity Gap 3, static floor).",
  }
}
