# 03-closed-candle-implementation

The closed-candle rule as implemented: which surface enforces which
part, and where the evidence sits in the code. The user-facing
statement of the model is the user guide's Execution model section;
this document is the map for changing any of it.

## 1. The rule

Every script run is fed completed bars only. A signal fills at the
next bar's open at the earliest. Higher-timeframe values come from
completed higher-timeframe bars. Exit levels (stop, take-profit,
trailing) are evaluated on candle closes (close-cross), never on
intra-bar touches. Nothing repaints.

## 2. The browser engine (indicators, strategies, debugger)

- Runs execute in the Pine worker (`apps/web/src/pine/pine-worker.ts`)
  on the series the host hands the engine. The host data contract
  (`packages/shared/src/pine-host-data.ts`) is written around
  completed bars: the currently forming bar is not part of a run's
  input, so no code path in a script can read it.
- Higher-timeframe requests are served by the host's security
  implementation (`packages/shared/src/pine-host-security.interface.ts`) from
  completed higher-timeframe candles only.
- The tester counts trades over the selected range by entry time but
  calculates over the full history before it, so warm-up never
  consumes forming data either.

## 3. Walk-forward runs

- Fold construction is calendar-based (UTC) and lives in the shared
  methodology core (`packages/shared/src/wfo.ts`). Train scores are
  computed on the series sliced at the fold boundary, never by
  filtering a full run: an out-of-sample exit therefore cannot leak
  into a train score, and the fold's OOS run starts from the
  boundary, not from a state the train run left behind.
- The run identity pins the engine version
  (`WFO_ENGINE_VERSION = "openpinescript@0.2.2"`) and the tie-break
  version, so a stored run names the exact machinery that produced
  it.

## 4. The server evaluators

- **Price alerts** (`apps/server/src/data/alert-evaluator.ts`) poll
  every 60 seconds and evaluate the shared crossing logic
  (`crossedLevel`, `lastClosedPair` in `packages/shared/src/alert.ts`)
  on the last two closed candles. A level touched only inside a
  forming bar does not exist for this check. Firing switches the
  alert off (one-shot) in `apps/server/src/workspace/alert-service.ts`.
- **Script alerts** (`apps/server/src/data/script-alert-evaluator.ts`)
  re-run the saved script on the server every 60 seconds, on closed
  bars, under the same host rules as the browser engine.
- **Paper trading** (`apps/server/src/paper/`) books from live prices
  as bars close: the execution adapter's contract is next-bar-open
  entries and close-cross exits, and an instance's record starts
  with the first candle that closes after its start. After an
  interruption the engine replays the missed bars and logs the
  replay in the instance's event log, so a data hole never silently
  rewrites the record.

## 5. Results carry the model with them

A result that does not state its model is not a DaChart result.
Tester and WFO results print the disclosure line (basis and costs)
in the panel and in every export; stored result packages carry a
mandatory `fillModel` string and a fidelity label
(`packages/shared/src/results.ts`), and the share snapshot format
(`packages/shared/src/share.ts`) has no field for script source, so
a share can never leak what it must not carry.

## 6. Changing the model

The model is a product invariant, not a setting. A change to any
part of it is a methodology change: it belongs in the shared core
or the host contract (never in one surface), it updates this
document and the user guide in the same commit, and it is verified
against the suite's Pine baseline and tester tests before it lands.
