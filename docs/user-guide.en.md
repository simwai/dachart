# DaChart User Guide

What DaChart does, how it executes scripts, and where its Pine support
ends. For the project's own terms (pane, study, share snapshot), see the
glossary in `GLOSSARY.md` at the repository root.

## Getting started

- Open the app and start working. No account is needed: the guest
  workspace keeps your layouts, drawings, scripts and watchlist in your
  browser's local storage.
- When you register, the guest workspace moves into your account on
  first sign-in. With an account, layouts, scripts and the watchlist are
  stored on the server and restored on any device.
- Alerts, share links and API tokens need an account. Everything else
  works as a guest.
- Every layout edit saves automatically. There is no save button to
  forget.

## Finding a symbol

- Each pane has its own symbol, data source and timeframe. Search ranks
  matches across all sources, so the same ticker on two exchanges is
  two different series.
- Crypto comes from Bybit and from the exchanges in the CCXT registry,
  selectable per pane. Stocks come from Yahoo.
- Crypto timeframes: 1m, 15m, 1h, 4h, 1d. Stock timeframes: 1m, 15m,
  1h, 1d (Yahoo provides no 4h series, so 4h is not offered for stocks).
- Scrolling left backfills history; the series stops at the symbol's
  listing start.

## Charts

- A layout holds 1 to 4 panes. Chart types are candles and Heikin Ashi.
- Indicators are Pine scripts. Apply one from the Pine editor or the
  script library; whether it overlays the price chart or takes its own
  panel comes from the script's own declaration. A study's inputs can
  be changed in its settings, and the same script can be applied
  several times to the same pane.
- Drawing tools: trend line, ray, Fibonacci retracement, long and short
  position, and a freehand brush. Drawings are stored per layout.
- Bar replay steps through history one bar at a time, so you can watch
  a setup form without seeing bars that had not closed yet.
- A pane's chart can be saved as a PNG image.
- Share links publish a layout as a public, read-only page. Visitors
  see the results your client computed (series, trades, tables,
  drawings). Script source is never part of a share: the share format
  has no field that could hold it.
- The watchlist stores symbol references. It shows no live prices, by
  design.

## The Pine editor

- Write or paste a script, run it on the active pane, save it to your
  library. Built-in sample scripts show the expected shape.
- The editor includes a debugger that steps through a run bar by bar.
- Scripts run in a web worker in your browser, not on the server. The
  one exception is script alerts, which the server evaluates itself
  (see Alerts).

## Strategy tester

- Run a strategy and the tester panel shows the equity curve, the
  metric set (among others net profit, profit factor, max drawdown,
  Calmar and STERN), the full list of trades and any open position.
- The time range selector (presets or a custom range) limits which
  trades are counted, by entry time. The strategy still calculates
  over the full history before the range, so indicators keep their
  warm-up; a position opened before the range is not counted.
- The tester's properties (gear button in the tester header) set the
  run's basis: initial capital, order size (contracts, a cash amount,
  or a percent of equity), pyramiding, commission (percent of order
  value, money per contract, or money per order), slippage in ticks,
  and the risk-free rate. The values a run used are printed in the
  tester's disclosure line and in every export.
- Results export as CSV or PDF. The export carries the same disclosure
  as the panel, including the cost basis.
- The tester is a simulation. DaChart has no broker connection and
  never places a real order.

### The STERN score

STERN is DaChart's own score: it was developed for DaChart, exists
nowhere else, and rates a run from 0 to 100, higher is better.
Because no outside source defines it, here is its exact definition.
Each closed trade contributes its return against the risk capital
(the run's starting capital in DaChart):

```latex
r_i = \frac{\mathrm{PnL}_i}{K}
\sigma_{\mathrm{down}} = \sqrt{\frac{1}{n}\sum_{i=1}^{n} \min(r_i - \mathrm{MAR},\, 0)^2} \cdot \sqrt{365}
\mathrm{CAGR} = \left( \prod_{i=1}^{n} (1 + r_i) \right)^{365/n} - 1
E_t = \prod_{i=1}^{t} (1 + r_i), \qquad \mathrm{DD}_t = \frac{E_t}{\max_{s \le t} E_s} - 1
\mathrm{MDD} = -\min_{t} \mathrm{DD}_t, \qquad \mathrm{UI} = \sqrt{\frac{1}{n} \sum_{t=1}^{n} \mathrm{DD}_t^{2}}
P = 1 + \frac{\mathrm{MDD}}{0.10} + \lambda \cdot \frac{\mathrm{UI}}{0.04}
C = \frac{1}{1 + e^{-0.1\,(n - 20)}}
\mathrm{raw} = \frac{\mathrm{CAGR}}{\sigma_{\mathrm{down}}} \cdot \frac{1}{P} \cdot C
F = \min\left(1,\; \sqrt{\frac{n}{20}}\right)
\mathrm{STERN} = \operatorname{clamp}\left( 20 \cdot \log_{10}(\mathrm{raw} + 1),\; 0,\; 100 \right) \cdot F
```

In words: the raw score is the annualised growth (CAGR) divided by
the downside deviation, divided again by the survival penalty P and
scaled by the confidence C. STERN then maps raw onto 0 to 100 with a
base-10 logarithm, and the trade-count factor F scales the result:
full value from 20 trades up, √(n/20) of it below that, so a thin
run keeps a shrunk version of its verdict instead of a flat 0.

The symbols and the reference parameters:

- `n`: the number of closed trades in the run.
- `PnL_i`: the profit or loss of trade i, in money.
- `r_i`: the return of trade i, measured against the risk capital.
- `K`: the risk capital. In DaChart this is the run's starting
  capital.
- `MAR = 0`: minimum acceptable return. Every return below 0 counts
  in full, nothing is forgiven.
- `σ_down`: downside deviation, the root-mean-square of the negative
  returns only, annualised with the square root of 365.
- `CAGR`: compound annual growth rate of the compounded trade
  returns.
- `E_t`: the equity after trade t, starting at 1 and compounding
  every trade return.
- `DD_t`: the drawdown after trade t: how far the equity sits below
  its highest point so far, as a negative fraction.
- `MDD`: maximum drawdown, the deepest drawdown of the run, as a
  positive fraction.
- `UI`: ulcer index, the root-mean-square of all drawdowns, so depth
  and duration count together.
- `P`: survival penalty. It grows with MDD and UI and divides the raw
  score.
- `lambda = 1.0`: the weight of the ulcer index inside the survival
  penalty.
- `mdd_ref = 0.10`: reference drawdown (10%). A maximum drawdown of
  10% adds exactly 1 to the penalty.
- `ui_ref = 0.04`: reference ulcer index (4%). An ulcer index of 4%
  adds exactly lambda to the penalty.
- `C`: confidence, a sigmoid in the trade count: exactly 0.5 at 20
  trades, approaching 1 as the count grows.
- `raw`: the unscaled score, before the log transform.
- `365`: periods per year. Each trade counts as one period, so the
  annualisation runs over trades, not over calendar time in bars.
- `F`: trade-count factor, min(1, √(n/20)). The score counts in full
  from 20 closed trades up; below that it shrinks toward 0 with the
  square root of the count (5 trades: half, 10 trades: about 0.71).

STERN is 0, meaning the run cannot be scored, as soon as one of these
holds:

- The compounded growth is not positive (CAGR is 0 or negative).
- The downside deviation is practically zero (below 0.00000001): no
  losing trade moved the result, so there is no risk to relate the
  growth to.
- One single trade loses the whole risk capital or more (1 + r_i is
  0 or negative for some trade): ruin.
- A trade return is not a finite number, or the raw score does not
  come out finite and positive.

## Execution model

These rules hold for every script run in DaChart: indicators,
strategies, the debugger and the server-side script alerts.

- **Closed candles only.** A run is fed completed bars; the currently
  forming bar is excluded. Without this, a signal could appear and
  disappear while its bar is still moving, and a result would depend
  on when you happened to look.
- **A signal fills at the next bar's open, at the earliest.** A signal
  computed from bar t can only act on information that exists once
  bar t has closed, so its order fills at bar t+1's open. Filling on
  the signal bar itself would spend information from the bar's own
  close before that close existed.
- **Higher timeframes come from completed candles only.** A
  higher-timeframe value in a run is built from higher-timeframe bars
  that have closed; the still-forming higher-timeframe bar is never
  read. Reading it would leak the future of the current bar into the
  past.
- **Exit levels are checked on closed candles (close-cross).** A stop,
  take-profit or trailing level counts as hit when a candle closes
  through it, not when a wick touches it inside a forming bar. A wick
  is not a price anyone could have traded at in this model, and
  counting it would punish strategies for moves that reversed before
  the close.
- **Nothing repaints.** A value or signal shown for a bar never changes
  afterwards, because the bar it was computed from never changes.
- **Funding is real, and never silently zero.** For symbols with a
  funding history, the tester computes funding from the exchange's
  actual funding-rate history. Where the history does not cover a
  trade, the funding figure is shown as not available, never as zero.
- **The disclosure line is the contract.** Every tester result states
  the execution model and the cost basis the run used. A result that
  ran with 0% commission and 0 slippage says so, in the panel and in
  the export.

## Pine Script support and limitations

DaChart runs Pine through the OpenPineScript engine in your browser.
Most indicators and strategies written for TradingView run as-is, but
the execution model above is stricter than TradingView's defaults, and
some TradingView behaviour is not reproduced.

- **The `strategy()` declaration is the default basis.** Initial
  capital, order size, pyramiding, commission, slippage and the
  risk-free rate come from the script's `strategy()` call unless you
  override them in the tester properties. Overrides apply to that
  layout instance only and never edit the script.
- **Undeclared commission is 0, and undeclared slippage is 0.** If a
  script declares neither, its result contains no trading costs at
  all. The tester properties are where you set realistic values; the
  disclosure line shows what was used either way.
- **Version fallbacks differ.** A script that declares no initial
  capital starts from 100,000 under Pine v6 and v1 to v4, and from
  1,000,000 under v5, unless the tester properties set a capital.
- **Funding is not part of the Pine engine.** DaChart computes it
  after the run, from real exchange funding history, priced off bar
  closes (the tester has no mark-price series). Funding appears as a
  per-trade column, a funding total, and a separate "net profit incl.
  funding" figure. It does not enter the equity curve or the headline
  net profit, so the two figures can differ, and both are labelled.
- **Margin is recorded, not enforced.** `margin_long` and
  `margin_short` in a script are read, but the engine never issues a
  margin call, so the tester properties do not offer them as settings.
- **`calc_on_every_tick` has no effect.** DaChart never runs a script
  on the forming bar, so there are no intra-bar recalculations to opt
  into.
- **What is supported:** indicators and strategies with inputs, plots,
  fills, labels and tables; `alertcondition` declarations (used by
  script alerts); the debugger; and, in the tester, the full metric
  set and CSV/PDF export. If a script uses a construct the engine does
  not implement, the run reports an error instead of guessing.

## Alerts

- **Price alerts** are one-shot: an alert fires once when its price
  condition is met, then switches itself off. They are evaluated on
  the server, so they work while the app is closed.
- **Script alerts** watch one `alertcondition` declared in a saved
  script. The server re-evaluates them every minute, on closed bars
  only, under the same execution model as every other run. At most 50
  script alerts can be active per account; you can pause or delete an
  alert at any time.
- Delivery is in-app only: DaChart shows triggers in the app and keeps
  a trigger history there. There is no email or push delivery.

## A note on results

DaChart is charting and testing software. A backtest describes what a
strategy would have done under the execution model and cost basis
stated in its disclosure; it is not a promise about future trading
results, and nothing in DaChart is a recommendation to trade.
