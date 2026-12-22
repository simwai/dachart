// Phase 3 acceptance: corpus sample scripts render IDENTICALLY through
// the app's Pine path as through the Phase 0 baseline path.
//
// Three baselines, all Phase 0 artifacts:
//  (a) the recorded full-run counts in engine-test/full_results.json
//      (series / drawings / trades per file, 2,000 BTCUSDT 1h bars);
//  (b) a reference run through the engine's Session API exactly as the
//      Phase 0 harness did it (engine-test/run_one.mjs: fresh Session,
//      setChart BTCUSDT/60, libraries resolved transitively from the
//      corpus, compile, runHistory) -- full plot values, compared point
//      by point against the app path;
//  (c) the hand-computed values at bar 500 recorded in CORPUS_TEST.md,
//      which any app-path series must reproduce within 1e-3.
// The app path is `runPineScript` from src/web/pine/pine-runner.ts -- the
// exact module the Web Worker bundles. Tolerance for (b): values are the
// same engine's floats through the same data, so the bound is 1e-9 and
// the observed max diff is logged per script.
//
// Fixtures live outside this repo (the corpus and the Phase 0 engine-test
// directory); paths are overridable via DACHART_CORPUS_ROOT /
// DACHART_ENGINE_TEST_DIR and the suite fails loudly when they are absent.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { Session, requiredLibraries } from "openpinescript";
import type { RenderSeries, SimResult } from "openpinescript";
import { beforeAll, describe, expect, it } from "vitest";

import { PINE_PROTOCOL_VERSION, type PinePoint, type PineRunResult } from "../src/shared/pine.js";
import { runPineScript } from "../src/web/pine/pine-runner.js";

const CORPUS_ROOT =
  process.env["DACHART_CORPUS_ROOT"] ??
  join(homedir(), "workspace/backtests/killzone-orb-sweep/corpus/pynecore");
const ENGINE_TEST_DIR =
  process.env["DACHART_ENGINE_TEST_DIR"] ?? join(homedir(), "workspace/tv-clone/engine-test");

interface SampleScript {
  readonly file: string;
  /** Hand-computed bar-500 values from CORPUS_TEST.md, when recorded. */
  readonly anchors?: readonly number[];
}

const SAMPLE: readonly SampleScript[] = [
  {
    file: "assets/indicator/bit-exact/20_50_ema_pullback_tap_indicator_e6Z3CyAj.pine",
    anchors: [82618.0355, 82327.7681],
  },
  {
    file: "assets/indicator/bit-exact/cm_macd_custom_indicator_multiple_time_frame_v2_XFr7xHqZ.pine",
    anchors: [191.2585],
  },
  { file: "assets/indicator/bit-exact/adaptive_macd_luxalgo_kBHEpriQ.pine" },
  {
    file: "assets/strategy/bit-exact/triple_ema_rsi_atr_HERuuRt5.pine",
    anchors: [82759.4352, 82604.152, 82297.937],
  },
  {
    file: "assets/strategy/bit-exact/chande_momentum_oscillator_cmo_buy_sell_strategy_tradedots_MNBZqC72.pine",
  },
  { file: "assets/strategy/bit-exact/master_supertrend_strategy_trendoscope_YexkkFy8.pine" },
  { file: "assets/strategy/verified/wolfe_strategy_trendoscope_EGvQ2nLb.pine" },
  { file: "assets/strategy/bit-exact/ai_supertrend_strategy_presenttrading_eaTIyEty.pine" },
  { file: "assets/strategy/bit-exact/ichimoku_cloud_back_test_sE2bIlCG.pine" },
  { file: "assets/strategy/bit-exact/3x_supertrend_strategy_mel0ntek_v1_FUnOi1Nx.pine" },
  { file: "assets/strategy/bit-exact/simple_rsi_strategy_CqjfRFhX.pine" },
  { file: "assets/strategy/bit-exact/divergence_for_many_indicators_v4_st_4CIWtqoT.pine" },
];

interface FullRunEntry {
  readonly file: string;
  readonly class: string;
  readonly series: number | null;
  readonly drawings: number | null;
  readonly trades: number | null;
}

interface EngineCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

let candles: EngineCandle[] = [];
let fullRun = new Map<string, FullRunEntry>();

function loadCandles(): EngineCandle[] {
  const text = readFileSync(join(ENGINE_TEST_DIR, "candles_btcusdt_1h.csv"), "utf8")
    .trim()
    .split("\n");
  return text.slice(1).map((line) => {
    const [time, open, high, low, close, volume] = line.split(",");
    return {
      time: Date.parse(time ?? ""),
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    };
  });
}

/** The Phase 0 harness's library resolution (run_one.mjs), verbatim logic. */
function resolveLibraries(source: string): Record<string, string> {
  const libraries: Record<string, string> = {};
  for (let round = 0; round < 10; round += 1) {
    let needed: string[];
    try {
      needed = requiredLibraries(source, libraries);
    } catch {
      break;
    }
    if (needed.length === 0) {
      break;
    }
    let progressed = false;
    for (const imp of needed) {
      const parts = imp.split("/");
      if (parts.length !== 3) {
        continue;
      }
      const path = join(
        CORPUS_ROOT,
        "assets/lib",
        parts[0] ?? "",
        parts[1] ?? "",
        `v${parts[2]}.pine`,
      );
      if (existsSync(path)) {
        libraries[imp] = readFileSync(path, "utf8");
        progressed = true;
      }
    }
    if (!progressed) {
      break;
    }
  }
  return libraries;
}

/** The Phase 0 baseline path: the Session API used the way run_one.mjs used it. */
function runReference(source: string, libraries: Record<string, string>): SimResult {
  const session = new Session();
  session.setChart({ symbol: "BTCUSDT", timeframe: "60" });
  const compiled = session.compile(source, { libraries });
  if (compiled.errors.some((error) => error.severity === "error")) {
    throw new Error(`reference compile failed: ${compiled.errors[0]?.message ?? "unknown"}`);
  }
  return session.runHistory(candles);
}

type ReferencePoint = RenderSeries["data"][number];

function isNullish(point: ReferencePoint | PinePoint): boolean {
  if (point === null) {
    return true;
  }
  if ("value" in point) {
    return !Number.isFinite(point.value);
  }
  return false;
}

/** Compare one point pair; returns the max numeric difference seen. */
function pointDiff(a: ReferencePoint, b: PinePoint): number {
  if (isNullish(a) || isNullish(b)) {
    expect(isNullish(a)).toBe(isNullish(b));
    return 0;
  }
  if ("value" in a && "value" in b) {
    expect(a.color ?? undefined).toBe(b.color ?? undefined);
    return Math.abs(a.value - b.value);
  }
  if ("open" in a && "open" in b) {
    return Math.max(
      Math.abs(a.open - b.open),
      Math.abs(a.high - b.high),
      Math.abs(a.low - b.low),
      Math.abs(a.close - b.close),
    );
  }
  if (!("value" in a) && !("open" in a) && !("value" in b) && !("open" in b)) {
    expect(a.color).toBe(b.color);
    return 0;
  }
  throw new Error("point shapes differ between reference and app result");
}

function compareRun(reference: SimResult, app: PineRunResult): number {
  expect(app.errors.filter((error) => error.severity === "error")).toHaveLength(0);
  expect(app.series.length).toBe(reference.series.length);
  let maxDiff = 0;
  for (let s = 0; s < reference.series.length; s += 1) {
    const refSeries = reference.series[s];
    const appSeries = app.series[s];
    if (!refSeries || !appSeries) {
      throw new Error("series index out of range");
    }
    expect(appSeries.title).toBe(refSeries.title);
    expect(appSeries.type).toBe(refSeries.type);
    expect(appSeries.pane).toBe(refSeries.pane);
    expect(appSeries.data.length).toBe(refSeries.data.length);
    for (let i = 0; i < refSeries.data.length; i += 1) {
      const diff = pointDiff(refSeries.data[i] ?? null, appSeries.data[i] ?? null);
      if (diff > maxDiff) {
        maxDiff = diff;
      }
    }
  }
  expect(app.drawingsTotal).toBe(reference.drawings.length);
  expect(app.trades.length).toBe(reference.trades.length);
  const refPnl = (reference.trades as { pnl: number }[]).reduce((sum, t) => sum + t.pnl, 0);
  const appPnl = app.trades.reduce((sum, t) => sum + t.pnl, 0);
  expect(Math.abs(appPnl - refPnl)).toBeLessThanOrEqual(1e-6);
  if (reference.summary) {
    expect(app.summary?.closedTrades).toBe(reference.summary.closedTrades);
    expect(
      Math.abs((app.summary?.netProfit ?? 0) - reference.summary.netProfit),
    ).toBeLessThanOrEqual(1e-6);
  }
  return maxDiff;
}

beforeAll(() => {
  const csvPath = join(ENGINE_TEST_DIR, "candles_btcusdt_1h.csv");
  if (!existsSync(csvPath) || !existsSync(CORPUS_ROOT)) {
    throw new Error(
      `Phase 0 fixtures missing (corpus: ${CORPUS_ROOT}, candles: ${csvPath}); ` +
        "set DACHART_CORPUS_ROOT / DACHART_ENGINE_TEST_DIR to run the baseline suite.",
    );
  }
  candles = loadCandles();
  expect(candles.length).toBe(2000);
  const entries = JSON.parse(
    readFileSync(join(ENGINE_TEST_DIR, "full_results.json"), "utf8"),
  ) as FullRunEntry[];
  fullRun = new Map(entries.map((entry) => [entry.file, entry]));
});

describe("corpus baseline (Phase 0) vs app Pine path", () => {
  for (const sample of SAMPLE) {
    it(`renders identically: ${sample.file.split("/").pop() ?? sample.file}`, () => {
      const source = readFileSync(join(CORPUS_ROOT, sample.file), "utf8");
      const libraries = resolveLibraries(source);
      const recorded = fullRun.get(sample.file);
      expect(recorded?.class).toBe("clean");

      const reference = runReference(source, libraries);
      const app = runPineScript({
        protocolVersion: PINE_PROTOCOL_VERSION,
        source,
        symbol: "BTCUSDT",
        timeframe: "60",
        candles,
        inputs: {},
        libraries,
      });

      // (a) recorded Phase 0 counts
      expect(app.series.length).toBe(recorded?.series);
      expect(app.drawingsTotal).toBe(recorded?.drawings);
      expect(app.trades.length).toBe(recorded?.trades);

      // (b) full-value comparison against the reference path
      const maxDiff = compareRun(reference, app);
      expect(maxDiff).toBeLessThanOrEqual(1e-9);
      console.log(
        `${sample.file.split("/").pop()}: series=${app.series.length} drawings=${app.drawingsTotal} trades=${app.trades.length} maxDiff=${maxDiff}`,
      );

      // (c) hand-computed anchors from CORPUS_TEST.md
      for (const anchor of sample.anchors ?? []) {
        const found = app.series.some((series) => {
          const point = series.data[500];
          return point !== null && point !== undefined && "value" in point
            ? Math.abs(point.value - anchor) <= 1e-3
            : false;
        });
        expect(found, `anchor ${anchor} at bar 500`).toBe(true);
      }
    }, 180_000);
  }

  it("reports a deliberate syntax error at the planted line", () => {
    const source = `//@version=5
indicator("bad")
x = ta.ema(close, 14)
plot(x + )
`;
    const app = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: "BTCUSDT",
      timeframe: "60",
      candles: candles.slice(0, 50),
      inputs: {},
    });
    expect(app.series).toHaveLength(0);
    expect(app.errors.length).toBeGreaterThan(0);
    expect(app.errors[0]?.line).toBe(4);
    expect(app.errors[0]?.phase).toBe("parse");
  });

  it("applies input overrides by engine input id", () => {
    const source = `//@version=5
indicator("override probe", overlay=true)
len = input.int(14, "Length", minval=2, maxval=50)
plot(ta.ema(close, len), "EMA")
`;
    const base = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: "BTCUSDT",
      timeframe: "60",
      candles,
      inputs: {},
    });
    const lenInput = base.inputs.find((input) => input.title === "Length");
    expect(lenInput).toBeDefined();
    const overridden = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: "BTCUSDT",
      timeframe: "60",
      candles,
      inputs: lenInput ? { [lenInput.id]: 30 } : {},
    });
    const basePoint = base.series[0]?.data[500];
    const overPoint = overridden.series[0]?.data[500];
    if (!basePoint || !overPoint || !("value" in basePoint) || !("value" in overPoint)) {
      throw new Error("EMA points missing");
    }
    // Hand-computed EMA(30) of close at bar 500 (Phase 0 probe value).
    expect(Math.abs(overPoint.value - 82494.32970067392)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(basePoint.value - overPoint.value)).toBeGreaterThan(100);
  });
});
