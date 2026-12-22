// Frozen candle format (PLAN.md, "Decisions frozen before Phase 1"):
// one internal type -- epoch ms, OHLCV, symbol id, timeframe, source.
// Every adapter targets this shape; nothing downstream knows a source's shape.

export type CandleSource = "bybit" | "yahoo";

export interface Candle {
  /** Bar open time, epoch milliseconds. */
  readonly timeMs: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
  /** Internal symbol id, e.g. "BTCUSDT", "AAPL", "SAP.DE". */
  readonly symbolId: string;
  /** Timeframe label, e.g. "1m", "1h", "1d". */
  readonly timeframe: string;
  readonly source: CandleSource;
}

export interface SanityReport {
  readonly count: number;
  readonly firstTimeMs: number;
  readonly lastTimeMs: number;
  readonly lastClose: number;
  /** Age of the newest bar relative to now, in minutes. */
  readonly newestAgeMinutes: number;
  readonly allSane: boolean;
  readonly problems: readonly string[];
}

/** Verify a candle series is real data: non-empty, ordered, sane OHLCV, fresh. */
export function checkSanity(candles: readonly Candle[], nowMs: number): SanityReport {
  const problems: string[] = [];
  if (candles.length === 0) {
    return {
      count: 0,
      firstTimeMs: 0,
      lastTimeMs: 0,
      lastClose: 0,
      newestAgeMinutes: Number.POSITIVE_INFINITY,
      allSane: false,
      problems: ["empty series"],
    };
  }
  let prevTime = -1;
  for (const candle of candles) {
    if (!(
      candle.high >= candle.low &&
      candle.high >= candle.open &&
      candle.high >= candle.close &&
      candle.low <= candle.open &&
      candle.low <= candle.close
    )) {
      problems.push(`OHLC inconsistent at ${new Date(candle.timeMs).toISOString()}`);
    }
    if (!(candle.open > 0 && candle.high > 0 && candle.low > 0 && candle.close > 0)) {
      problems.push(`non-positive price at ${new Date(candle.timeMs).toISOString()}`);
    }
    if (!(candle.volume >= 0)) {
      problems.push(`negative volume at ${new Date(candle.timeMs).toISOString()}`);
    }
    if (candle.timeMs <= prevTime) {
      problems.push(
        `timestamps not strictly increasing at ${new Date(candle.timeMs).toISOString()}`,
      );
    }
    prevTime = candle.timeMs;
  }
  const first = candles[0];
  const last = candles[candles.length - 1];
  if (!first || !last) {
    return {
      count: candles.length,
      firstTimeMs: 0,
      lastTimeMs: 0,
      lastClose: 0,
      newestAgeMinutes: Number.POSITIVE_INFINITY,
      allSane: false,
      problems: ["series vanished during check"],
    };
  }
  return {
    count: candles.length,
    firstTimeMs: first.timeMs,
    lastTimeMs: last.timeMs,
    lastClose: last.close,
    newestAgeMinutes: (nowMs - last.timeMs) / 60_000,
    allSane: problems.length === 0,
    problems,
  };
}

/** Duration of one bar in milliseconds for the timeframes Phase 1 supports. */
export function timeframeMs(timeframe: string): number | undefined {
  switch (timeframe) {
    case "1m":
      return 60_000;
    case "1h":
      return 3_600_000;
    case "1d":
      return 86_400_000;
    default:
      return undefined;
  }
}
