// Phase 4 acceptance: the run-to-point debugger (pine-debugger.ts)
// against the Phase 3 baseline path (runPineScript, the module the
// worker bundles for normal runs).
//
// Verification method: the debugger and the normal runner are two paths
// over the same engine and the same bars. Every inspected variable of
// the acceptance script is also plotted, so each halted value must equal
// the normal run's series value at the halted bar -- bit-identically
// (tolerance 1e-9; both paths are the same engine's floats).
//
// The stateful acceptance script is the Phase 0 spike's
// (spikes/debugger/stateful.pine): a hand-maintained `var` EMA, a `var`
// counter and a loop -- persistent state across bars, which is what a
// debugger exists for. Its Pine lines used below:
//   5  var float emaState = na          (var_def anchor)
//   8  emaState := ...                  (call anchor via na@L8)
//  16  bool crossed = ta.crossover(...) (call anchor, named-variable line)
//  20  barsSinceCross += 1              (no anchor -> assignment event)
//
// Fixtures live outside this repo (Phase 0 artifacts); paths are
// overridable via DACHART_ENGINE_TEST_DIR / DACHART_SPIKE_DIR /
// DACHART_CORPUS_ROOT and the suite fails loudly when they are absent.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { requiredLibraries } from "openpinescript";
import { beforeAll, describe, expect, it } from "vitest";

import {
  PINE_PROTOCOL_VERSION,
  type PineCandle,
  type PineDebugRequest,
  type PineRunRequest,
} from "../src/shared/pine.js";
import { breakpointLineKinds, debugPineScript } from "../src/web/pine/pine-debugger.js";
import { runPineScript } from "../src/web/pine/pine-runner.js";

const ENGINE_TEST_DIR =
  process.env["DACHART_ENGINE_TEST_DIR"] ?? join(homedir(), "workspace/tv-clone/engine-test");
const SPIKE_DIR =
  process.env["DACHART_SPIKE_DIR"] ?? join(homedir(), "workspace/tv-clone/spikes/debugger");
const CORPUS_ROOT =
  process.env["DACHART_CORPUS_ROOT"] ??
  join(homedir(), "workspace/backtests/killzone-orb-sweep/corpus/pynecore");
const TRIPLE_EMA_FILE = "assets/strategy/bit-exact/triple_ema_rsi_atr_HERuuRt5.pine";
/** The `strategy.entry("Long", ...)` line inside `if (longCondition)`. */
const ENTRY_LONG_LINE = 50;

let allCandles: PineCandle[] = [];
let statefulSource = "";

function loadCandles(): PineCandle[] {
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

/** The Phase 0 harness's library resolution, as in pine-baseline.test.ts. */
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

function runRequest(
  source: string,
  candles: readonly PineCandle[],
  libraries?: Record<string, string>,
): PineRunRequest {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: "BTCUSDT",
    timeframe: "60",
    candles,
    inputs: {},
    ...(libraries ? { libraries } : {}),
  };
}

function debugRequest(run: PineRunRequest, extra: Omit<PineDebugRequest, "run">): PineDebugRequest {
  return { run, ...extra };
}

/** A plotted value of the baseline run at a bar; throws when absent. */
function baselineValue(title: string, bar: number): number {
  const result = runPineScript(runRequest(statefulSource, allCandles.slice(0, 100)));
  const series = result.series.find((entry) => entry.title === title);
  const point = series?.data[bar];
  if (!point || !("value" in point)) {
    throw new Error(`baseline series ${title} missing at bar ${bar}`);
  }
  return point.value;
}

function haltVar(
  variables: readonly { readonly name: string; readonly value: unknown }[],
  name: string,
): unknown {
  return variables.find((variable) => variable.name === name)?.value;
}

beforeAll(() => {
  const csvPath = join(ENGINE_TEST_DIR, "candles_btcusdt_1h.csv");
  const spikePath = join(SPIKE_DIR, "stateful.pine");
  if (!existsSync(csvPath) || !existsSync(spikePath)) {
    throw new Error(
      `Phase 0 fixtures missing (candles: ${csvPath}, spike script: ${spikePath}); ` +
        "set DACHART_ENGINE_TEST_DIR / DACHART_SPIKE_DIR to run the debugger suite.",
    );
  }
  allCandles = loadCandles();
  expect(allCandles.length).toBe(2000);
  statefulSource = readFileSync(spikePath, "utf8");
});

describe("run-to-point debugger vs the Phase 3 baseline path", () => {
  it("classifies breakpoint lines by how they can be observed", () => {
    const kinds = breakpointLineKinds(statefulSource, "x@L16:C15 y@L5:C0 z@L22:C0", [16, 20, 13]);
    expect(kinds.get(16)).toBe("call");
    expect(kinds.get(20)).toBe("assign");
    expect(kinds.get(13)).toBe("none");
  });

  it("halts at the end of a chosen bar with baseline-identical values", () => {
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    const result = debugPineScript(
      debugRequest(run, { mode: "bar", targetBar: 17, breakpoints: [] }),
    );
    expect(result.errors).toHaveLength(0);
    expect(result.halt?.bar).toBe(17);
    expect(result.halt?.line).toBeNull();
    expect(result.halt?.midBar).toBe(false);
    const vars = result.halt?.variables ?? [];
    expect(haltVar(vars, "emaState")).toBeCloseTo(baselineValue("Manual EMA", 17), 9);
    expect(haltVar(vars, "aboveCount")).toBe(baselineValue("Above count (last 10)", 17));
    expect(haltVar(vars, "barsSinceCross")).toBe(baselineValue("Bars since cross", 17));
    expect(result.halt?.candle.close).toBe(allCandles[17]?.close);
  });

  it("halts mid-bar on a named-variable line, values as of the last statement", () => {
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    const result = debugPineScript(
      debugRequest(run, { mode: "bar", targetBar: 17, breakpoints: [16] }),
    );
    expect(result.errors).toHaveLength(0);
    expect(result.halt?.bar).toBe(17);
    expect(result.halt?.line).toBe(16);
    expect(result.halt?.midBar).toBe(true);
    const vars = result.halt?.variables ?? [];
    // Assigned before line 16 on bar 17: final values for the bar.
    expect(haltVar(vars, "emaState")).toBeCloseTo(baselineValue("Manual EMA", 17), 9);
    expect(haltVar(vars, "aboveCount")).toBe(baselineValue("Above count (last 10)", 17));
    // Assigned after line 16: still the value bar 16 ended with.
    expect(haltVar(vars, "barsSinceCross")).toBe(baselineValue("Bars since cross", 16));
    // The line's own variable has not been assigned yet on this bar.
    expect(haltVar(vars, "crossed")).toBeNull();
  });

  it("steps bar by bar with values tracking the baseline series", () => {
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    for (const bar of [17, 18, 19]) {
      const result = debugPineScript(
        debugRequest(run, { mode: "bar", targetBar: bar, breakpoints: [] }),
      );
      const vars = result.halt?.variables ?? [];
      expect(result.halt?.bar).toBe(bar);
      expect(haltVar(vars, "emaState")).toBeCloseTo(baselineValue("Manual EMA", bar), 9);
      expect(haltVar(vars, "aboveCount")).toBe(baselineValue("Above count (last 10)", bar));
      expect(haltVar(vars, "barsSinceCross")).toBe(baselineValue("Bars since cross", bar));
    }
  });

  it("continue re-runs past earlier hits to the next breakpoint hit", () => {
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    const first = debugPineScript(debugRequest(run, { mode: "breakpoint", breakpoints: [16] }));
    expect(first.halt?.bar).toBe(0);
    expect(first.halt?.hitsOnBar).toBe(1);
    // Line 16 executes on every bar, so the 18th hit is bar 17's.
    const continued = debugPineScript(
      debugRequest(run, { mode: "breakpoint", breakpoints: [16], skipHits: 17 }),
    );
    expect(continued.halt?.bar).toBe(17);
    expect(continued.halt?.line).toBe(16);
    expect(continued.halt?.hitsOnBar).toBe(1);
  });

  it("continue from a run-to-bar halt finds the next hit after that bar", () => {
    // Regression: the halt's cursor is (bar, hits on that bar), not a
    // global hit count -- a run-to-bar halt consumed exactly one hit
    // under its own arming, and continue must not land on an early bar.
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    const atBar = debugPineScript(
      debugRequest(run, { mode: "bar", targetBar: 17, breakpoints: [16] }),
    );
    expect(atBar.halt?.bar).toBe(17);
    expect(atBar.halt?.hitsOnBar).toBe(1);
    const continued = debugPineScript(
      debugRequest(run, {
        mode: "breakpoint",
        breakpoints: [16],
        fromBar: atBar.halt?.bar,
        skipHits: atBar.halt?.hitsOnBar,
      }),
    );
    expect(continued.halt?.bar).toBe(18);
    expect(continued.halt?.line).toBe(16);
  });

  it("resolves a non-anchored line to its variable's assignment event", () => {
    const run = runRequest(statefulSource, allCandles.slice(0, 100));
    const result = debugPineScript(debugRequest(run, { mode: "breakpoint", breakpoints: [20] }));
    expect(result.errors).toHaveLength(0);
    expect(result.halt?.line).toBe(20);
    expect(result.halt?.midBar).toBe(true);
    const bar = result.halt?.bar ?? -1;
    // The assignment was this bar's last write to the variable, so the
    // inspected value equals the baseline's value for that bar.
    expect(haltVar(result.halt?.variables ?? [], "barsSinceCross")).toBe(
      baselineValue("Bars since cross", bar),
    );
  });

  it("halts at the first bar a conditional call line executes (corpus strategy)", () => {
    const source = readFileSync(join(CORPUS_ROOT, TRIPLE_EMA_FILE), "utf8");
    const libraries = resolveLibraries(source);
    const run = runRequest(source, allCandles, libraries);
    const baseline = runPineScript(run);
    const firstLong = baseline.trades.find((trade) => trade.direction === "long");
    expect(firstLong?.entryBarIndex).toBeDefined();

    const result = debugPineScript(
      debugRequest(run, { mode: "breakpoint", breakpoints: [ENTRY_LONG_LINE] }),
    );
    expect(result.errors.filter((error) => error.severity === "error")).toHaveLength(0);
    expect(result.halt?.line).toBe(ENTRY_LONG_LINE);
    // The entry call executes on the signal bar; the engine fills the
    // order at the next bar's open, so the first long trade's entry bar
    // is the halt bar + 1 (verified against the engine directly).
    expect(result.halt?.bar).toBe((firstLong?.entryBarIndex ?? 0) - 1);
    expect(result.halt?.variables.length).toBeGreaterThan(0);
  }, 180_000);

  it("applies input overrides in a debug run exactly as in a normal run", () => {
    const source = `//@version=5
indicator("debug override probe", overlay=true)
len = input.int(14, "Length", minval=2, maxval=50)
emaVal = ta.ema(close, len)
plot(emaVal, "EMA")
`;
    const base = runPineScript(runRequest(source, allCandles));
    const lenInput = base.inputs.find((input) => input.title === "Length");
    expect(lenInput).toBeDefined();
    const overriddenRun: PineRunRequest = {
      ...runRequest(source, allCandles),
      inputs: lenInput ? { [lenInput.id]: 30 } : {},
    };
    const result = debugPineScript(
      debugRequest(overriddenRun, { mode: "bar", targetBar: 500, breakpoints: [] }),
    );
    expect(result.errors).toHaveLength(0);
    // Hand-computed EMA(30) of close at bar 500 (Phase 0 probe value,
    // the same anchor the Phase 3 baseline suite checks).
    expect(haltVar(result.halt?.variables ?? [], "emaVal")).toBeCloseTo(82494.32970067392, 6);
    expect(haltVar(result.halt?.variables ?? [], "len")).toBe(30);
  }, 180_000);

  it("reports a deliberate syntax error without halting", () => {
    const source = `//@version=5
indicator("bad")
x = ta.ema(close, 14)
plot(x + )
`;
    const result = debugPineScript(
      debugRequest(runRequest(source, allCandles.slice(0, 50)), {
        mode: "bar",
        targetBar: 10,
        breakpoints: [],
      }),
    );
    expect(result.halt).toBeNull();
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]?.line).toBe(4);
  });
});
